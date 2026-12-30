import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor, getInternPlacementContext } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import {
  ensureAttendanceDay,
  recalculateAttendanceDay
} from "@/lib/server/attendance-service";
import { writeAuditLog } from "@/lib/server/audit";
import { createSafeNotification } from "@/lib/server/notifications";
import {
  canSubmitCorrectionForDate,
  wibDateTimeToUtc
} from "@/lib/domain/time-wib";
import {
  checkIdempotencyKey,
  hashRequestPayload,
  saveIdempotencyResponse
} from "@/lib/server/idempotency";

const CorrectionRequestSchema = z.object({
  type: z.enum(["in", "out"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD."),
  proposedTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/, "Format jam usulan harus HH:MM atau HH:MM:SS WIB."),
  reasonCategory: z.string().transform((s) => s.trim()).refine((s) => s.length > 0, {
    message: "Kategori alasan wajib dipilih."
  }),
  reasonNote: z.string().transform((s) => s.trim()).refine((s) => s.length > 0, {
    message: "Uraian alasan wajib diisi."
  }),
  parentRequestId: z.string().uuid().optional().nullable(),
  journal: z
    .object({
      progressSummary: z.string().transform((s) => s.trim()),
      progressPercent: z.number().int().min(0).max(100).optional().default(100),
      obstacles: z.string().optional().nullable(),
      nextPlan: z.string().optional().nullable()
    })
    .optional()
});

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["intern"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const { ctx } = await getInternPlacementContext(actor.id, new Date());
  if (!ctx) {
    return apiSuccess({ items: [] });
  }

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("review_requests")
    .select(
      "*, attendance_day:attendance_days(work_date_wib, daily_status), reviewer:profiles!review_requests_reviewer_id_fkey(full_name)"
    )
    .eq("internship_id", ctx.id)
    .order("created_at", { ascending: false });

  if (error) {
    return apiError(500, "REQUESTS_QUERY_FAILED", error.message);
  }
  return apiSuccess({ items: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["intern"],
    rateLimit: { scope: "intern:requests", maxRequests: 25 }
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
  if (ctx.accessMode === "frozen_view_only") {
    return apiError(
      403,
      "ACCOUNT_FROZEN_VIEW_ONLY",
      "Akun telah membeku ke mode View-Only dan tidak dapat mengajukan koreksi baru."
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = CorrectionRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Isian koreksi tidak valid.");
  }
  const input = parsed.data;

  const rawKey = request.headers.get("Idempotency-Key");
  let idem: Awaited<ReturnType<typeof checkIdempotencyKey>> | null = null;
  if (rawKey) {
    const reqHash = hashRequestPayload({
      type: input.type,
      date: input.date,
      proposedTime: input.proposedTime,
      reasonCategory: input.reasonCategory,
      reasonNote: input.reasonNote,
      parentRequestId: input.parentRequestId ?? null
    });
    const checked = await checkIdempotencyKey({
      actorId: actor.id,
      operation: "requests:create",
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

  // Cek tenggat <= 3 hari kerja 23.59 WIB dan status periode/beku
  const deadlineCheck = canSubmitCorrectionForDate({
    nowUtc,
    workDate: input.date,
    internshipStartDate: ctx.startDate,
    internshipEndDate: ctx.endDate,
    schedules: ctx.schedules,
    holidayDates: ctx.holidayDates
  });
  if (!deadlineCheck.allowed) {
    return apiError(422, "CORRECTION_DEADLINE_EXCEEDED", deadlineCheck.reason ?? "Melewati batas pengajuan koreksi.");
  }

  const db = getSupabaseAdmin();
  const dayRow = await ensureAttendanceDay(ctx, input.date);

  // Cek kasus terbuka ganda pada tanggal & jenis peristiwa sama (FR-15)
  const { data: openExisting } = await db
    .from("review_requests")
    .select("id")
    .eq("attendance_day_id", dayRow.id)
    .eq("request_type", input.type)
    .eq("status", "pending")
    .maybeSingle();

  if (openExisting) {
    return apiError(
      409,
      "DUPLICATE_OPEN_REQUEST",
      "Masih ada pengajuan aktif (Menunggu tinjauan) untuk tanggal dan jenis presensi ini."
    );
  }

  // Untuk koreksi pulang, Jurnal Harian wajib tersedia (atau dikirim langsung bersama pengajuan)
  if (input.type === "out") {
    const { data: existingLog } = await db
      .from("daily_logs")
      .select("id")
      .eq("attendance_day_id", dayRow.id)
      .maybeSingle();

    if (!existingLog) {
      if (!input.journal || input.journal.progressSummary.length === 0) {
        return apiError(
          422,
          "DAILY_LOG_REQUIRED_FOR_OUT_CORRECTION",
          "Untuk koreksi presensi pulang, Jurnal Harian wajib diisi terlebih dahulu."
        );
      }
      const { error: logErr } = await db.from("daily_logs").insert({
        attendance_day_id: dayRow.id,
        progress_summary: input.journal.progressSummary,
        progress_percent: input.journal.progressPercent,
        obstacles: input.journal.obstacles?.trim() || null,
        next_plan: input.journal.nextPlan?.trim() || null
      });
      if (logErr && logErr.code === "42703") {
        await db.from("daily_logs").insert({
          attendance_day_id: dayRow.id,
          progress_summary: input.journal.progressSummary,
          obstacles: input.journal.obstacles?.trim() || null,
          next_plan: input.journal.nextPlan?.trim() || null
        });
      }
    }
  }

  const proposedTimeUtc = wibDateTimeToUtc(input.date, input.proposedTime);

  // Catat waktu asal bila sebelumnya sudah ada catatan efektif
  let originalTimeUtc: string | null = null;
  if (input.type === "in" && dayRow.effective_in_event_id) {
    const { data: origIn } = await db
      .from("attendance_events")
      .select("server_time_utc, claimed_time_utc, source")
      .eq("id", dayRow.effective_in_event_id)
      .maybeSingle();
    originalTimeUtc =
      origIn?.source === "correction" && origIn.claimed_time_utc
        ? origIn.claimed_time_utc
        : (origIn?.server_time_utc ?? null);
  } else if (input.type === "out" && dayRow.effective_out_event_id) {
    const { data: origOut } = await db
      .from("attendance_events")
      .select("server_time_utc, claimed_time_utc, source")
      .eq("id", dayRow.effective_out_event_id)
      .maybeSingle();
    originalTimeUtc =
      origOut?.source === "correction" && origOut.claimed_time_utc
        ? origOut.claimed_time_utc
        : (origOut?.server_time_utc ?? null);
  }

  const { data: reqRow, error: insErr } = await db
    .from("review_requests")
    .insert({
      attendance_day_id: dayRow.id,
      internship_id: ctx.id,
      request_type: input.type,
      original_time_utc: originalTimeUtc,
      proposed_time_utc: proposedTimeUtc.toISOString(),
      reason_category: input.reasonCategory,
      reason_note: input.reasonNote,
      parent_request_id: input.parentRequestId ?? null,
      status: "pending"
    })
    .select("*")
    .single();

  if (insErr || !reqRow) {
    const status = insErr?.code === "23505" ? 409 : 500;
    return apiError(status, "REQUEST_CREATE_FAILED", insErr?.message ?? "Gagal mengirim koreksi.");
  }

  const recalc = await recalculateAttendanceDay(dayRow.id, ctx, nowUtc);
  const responseBody = {
    requestId: reqRow.id,
    status: reqRow.status,
    dailyStatus: recalc.dailyStatus,
    deadlineWib: deadlineCheck.deadlineWib
  };

  await Promise.all([
    writeAuditLog({
      actorId: actor.id,
      action: "correction_requested",
      targetType: "review_request",
      targetId: reqRow.id,
      metadataSafe: {
        workDateWib: input.date,
        requestType: input.type,
        reasonCategory: input.reasonCategory
      }
    }),
    createSafeNotification({
      userId: ctx.mentorId,
      role: "mentor",
      category: "correction_requested",
      title: `Koreksi ${input.type === "in" ? "masuk" : "pulang"} baru`,
      bodySafe: `${actor.fullName} mengajukan koreksi untuk ${input.date}.`,
      href: `/mentor/reviews/${reqRow.id}`,
      dedupKey: `review_new:${reqRow.id}`
    }),
    idem
      ? saveIdempotencyResponse({
          actorId: actor.id,
          operation: "requests:create",
          key: idem.key,
          requestHash: idem.requestHash,
          statusCode: 201,
          responseBody
        })
      : Promise.resolve()
  ]);

  return apiSuccess(responseBody, 201);
}
