import { NextRequest } from "next/server";
import { requireActor, getInternPlacementContext } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { validateLeaveAttachment } from "@/lib/domain/image-jpeg";
import {
  addCalendarDays,
  resolveAccountAccessMode,
  toWibDateString
} from "@/lib/domain/time-wib";
import {
  ensureAttendanceDay,
  recalculateAttendanceDay,
  rollbackEvidence,
  storeEvidenceFile
} from "@/lib/server/attendance-service";
import { writeAuditLog } from "@/lib/server/audit";
import { createSafeNotification } from "@/lib/server/notifications";
import {
  checkIdempotencyKey,
  hashRequestPayload,
  saveIdempotencyResponse
} from "@/lib/server/idempotency";

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["intern"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { ctx } = await getInternPlacementContext(auth.actor.id, new Date());
  if (!ctx) {
    return apiSuccess({ items: [] });
  }

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("leave_requests")
    .select("*, reviewer:profiles!leave_requests_reviewer_id_fkey(full_name)")
    .eq("internship_id", ctx.id)
    .order("created_at", { ascending: false });

  if (error) {
    return apiError(500, "LEAVES_QUERY_FAILED", error.message);
  }
  return apiSuccess({ items: data ?? [] });
}

/** POST /api/v1/leaves — Pengajuan Izin/Sakit bebas radius kantor dengan lampiran wajib (FR-27). */
export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["intern"],
    rateLimit: { scope: "intern:leaves", maxRequests: 20 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const nowUtc = new Date();
  const { ctx } = await getInternPlacementContext(actor.id, nowUtc);
  if (!ctx) {
    return apiError(422, "PLACEMENT_NOT_FOUND", "Penempatan magang tidak ditemukan.");
  }

  const access = resolveAccountAccessMode({
    nowUtc,
    startDate: ctx.startDate,
    endDate: ctx.endDate,
    schedules: ctx.schedules,
    holidayDates: ctx.holidayDates
  });
  if (access.mode === "frozen_view_only") {
    return apiError(
      403,
      "ACCOUNT_FROZEN_VIEW_ONLY",
      "Akun dalam mode hanya baca (View-Only) dan tidak dapat mengajukan izin/sakit."
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return apiError(422, "INVALID_FORM_DATA", "Permintaan harus menggunakan multipart/form-data.");
  }

  const leaveType = String(form.get("leave_type") ?? "").trim();
  const startDate = String(form.get("start_date") ?? "").trim();
  const endDate = String(form.get("end_date") ?? startDate).trim();
  const reason = String(form.get("reason") ?? "").trim();
  const attachment = form.get("attachment");

  if (leaveType !== "izin" && leaveType !== "sakit") {
    return apiError(422, "INVALID_LEAVE_TYPE", "Jenis pengajuan wajib dipilih ('izin' atau 'sakit').");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return apiError(422, "INVALID_DATE", "Format start_date dan end_date harus YYYY-MM-DD.");
  }
  if (endDate < startDate) {
    return apiError(422, "INVALID_DATE_RANGE", "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.");
  }
  if (startDate < ctx.startDate || endDate > ctx.endDate) {
    return apiError(422, "OUTSIDE_INTERNSHIP_PERIOD", "Tanggal izin/sakit di luar rentang periode magang.");
  }
  if (!reason) {
    return apiError(422, "REASON_REQUIRED", "Alasan izin atau sakit wajib diisi.");
  }
  if (!(attachment instanceof File)) {
    return apiError(422, "ATTACHMENT_REQUIRED", "Lampiran bukti (JPEG atau PDF <= 2 MB) wajib diunggah.");
  }

  const rawBuf = Buffer.from(await attachment.arrayBuffer());
  let cleanAttachment;
  try {
    cleanAttachment = validateLeaveAttachment(rawBuf);
  } catch (err) {
    return apiError(422, "INVALID_ATTACHMENT", (err as Error).message);
  }

  const rawKey = request.headers.get("Idempotency-Key");
  let idem: Awaited<ReturnType<typeof checkIdempotencyKey>> | null = null;
  if (rawKey) {
    const reqHash = hashRequestPayload({
      leaveType,
      startDate,
      endDate,
      reason,
      attachmentSha256: cleanAttachment.sha256
    });
    const checked = await checkIdempotencyKey({
      actorId: actor.id,
      operation: "leaves:create",
      rawKey,
      requestHash: reqHash
    });
    if ("errorResponse" in checked) {
      return checked.errorResponse;
    }
    if (checked.cachedResponse) {
      return checked.cachedResponse;
    }
    idem = checked;
  }

  const db = getSupabaseAdmin();
  // Cegah pengajuan izin/sakit bentrok tanggal yang sudah pending/approved
  const { data: overlapping } = await db
    .from("leave_requests")
    .select("id, status")
    .eq("internship_id", ctx.id)
    .in("status", ["pending", "approved"])
    .lte("start_date", endDate)
    .gte("end_date", startDate);

  if ((overlapping ?? []).length > 0) {
    return apiError(
      409,
      "OVERLAPPING_LEAVE_REQUEST",
      "Sudah terdapat pengajuan izin/sakit yang aktif atau disetujui pada rentang tanggal tersebut."
    );
  }

  const stored = await storeEvidenceFile({
    ownerId: actor.id,
    kind: "leave_attachment",
    buffer: cleanAttachment.buffer,
    mimeType: cleanAttachment.mimeType,
    widthPx: cleanAttachment.width,
    heightPx: cleanAttachment.height,
    sha256: cleanAttachment.sha256,
    workDateWib: toWibDateString(nowUtc)
  });

  try {
    const { data: leaveRow, error: insErr } = await db
      .from("leave_requests")
      .insert({
        internship_id: ctx.id,
        leave_type: leaveType,
        start_date: startDate,
        end_date: endDate,
        reason,
        attachment_evidence_id: stored.evidenceId,
        status: "pending"
      })
      .select("*")
      .single();

    if (insErr || !leaveRow) {
      throw new Error(insErr?.message ?? "Gagal menyimpan pengajuan izin/sakit.");
    }

    // Pastikan hari kerja dalam rentang izin ter-recalculate ke Menunggu tinjauan secara paralel
    const leaveDates: string[] = [];
    let cursor = startDate;
    for (let i = 0; i < 62 && cursor <= endDate; i += 1) {
      leaveDates.push(cursor);
      cursor = addCalendarDays(cursor, 1);
    }
    await Promise.all(
      leaveDates.map(async (d) => {
        const dayRow = await ensureAttendanceDay(ctx, d);
        await recalculateAttendanceDay(dayRow.id, ctx, nowUtc);
      })
    );

    const responseBody = {
      leaveRequestId: leaveRow.id,
      leaveType,
      status: leaveRow.status,
      startDate,
      endDate
    };

    await Promise.all([
      writeAuditLog({
        actorId: actor.id,
        action: "leave_requested",
        targetType: "leave_request",
        targetId: leaveRow.id,
        metadataSafe: {
          leaveType,
          startDate,
          endDate
        }
      }),
      createSafeNotification({
        userId: ctx.mentorId,
        role: "mentor",
        category: "leave_requested",
        title: `Pengajuan ${leaveType} baru`,
        bodySafe: `${actor.fullName} mengajukan ${leaveType} untuk ${startDate} s.d. ${endDate}.`,
        href: `/mentor/leaves/${leaveRow.id}`,
        dedupKey: `leave_new:${leaveRow.id}`
      }),
      idem
        ? saveIdempotencyResponse({
            actorId: actor.id,
            operation: "leaves:create",
            key: idem.key,
            requestHash: idem.requestHash,
            statusCode: 201,
            responseBody
          })
        : Promise.resolve()
    ]);

    return apiSuccess(responseBody, 201);
  } catch (err) {
    await rollbackEvidence(stored.evidenceId, stored.storageKey);
    return apiError(500, "LEAVE_SAVE_FAILED", (err as Error).message);
  }
}
