import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor, getInternPlacementContext } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { recalculateAttendanceDay } from "@/lib/server/attendance-service";
import { writeAuditLog } from "@/lib/server/audit";
import { createSafeNotification } from "@/lib/server/notifications";

const DecisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  version: z.number().int().positive(),
  reason: z.string().transform((s) => s.trim()).refine((s) => s.length > 0, {
    message: "Alasan keputusan wajib diisi."
  })
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, { allowedRoles: ["mentor"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const { id: reviewId } = await context.params;
  const nowUtc = new Date();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = DecisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data keputusan tidak valid.");
  }
  const input = parsed.data;

  const db = getSupabaseAdmin();
  const { data: reqRow } = await db
    .from("review_requests")
    .select("*, internship:internships(intern_id, mentor_id)")
    .eq("id", reviewId)
    .maybeSingle();

  if (!reqRow) {
    return apiError(404, "REVIEW_NOT_FOUND", "Kasus tinjauan tidak ditemukan.");
  }

  const placementInfo = reqRow.internship as unknown as { intern_id: string; mentor_id: string } | null;
  if (!placementInfo || placementInfo.mentor_id !== actor.id) {
    return apiError(403, "FORBIDDEN", "Anda bukan pembimbing yang berwenang memutus kasus ini.");
  }
  if (reqRow.status !== "pending") {
    return apiError(409, "REVIEW_ALREADY_DECIDED", "Kasus ini sudah memiliki keputusan final.");
  }
  if (reqRow.version !== input.version) {
    return apiError(409, "VERSION_CONFLICT", "Data kasus telah diperbarui sebelumnya. Muat ulang antrean.");
  }

  const { ctx } = await getInternPlacementContext(placementInfo.intern_id, nowUtc);
  if (!ctx) {
    return apiError(422, "PLACEMENT_NOT_FOUND", "Penempatan peserta tidak ditemukan.");
  }

  const { data: dayRow } = await db
    .from("attendance_days")
    .select("*")
    .eq("id", reqRow.attendance_day_id)
    .single();

  // Validasi urutan waktu saat approved: jam pulang efektif wajib > jam masuk efektif pada tanggal sama
  if (input.decision === "approved") {
    const candidateTime = new Date(reqRow.proposed_time_utc);
    if (reqRow.request_type === "in" && dayRow.effective_out_event_id) {
      const { data: outEv } = await db
        .from("attendance_events")
        .select("server_time_utc, claimed_time_utc, source")
        .eq("id", dayRow.effective_out_event_id)
        .maybeSingle();
      if (outEv) {
        const outTime = new Date(
          outEv.source === "correction" && outEv.claimed_time_utc
            ? outEv.claimed_time_utc
            : outEv.server_time_utc
        );
        if (candidateTime.getTime() >= outTime.getTime()) {
          return apiError(
            422,
            "INVALID_TIME_CHRONOLOGY",
            "Jam masuk efektif tidak boleh sama atau lebih lambat dari jam pulang efektif."
          );
        }
      }
    } else if (reqRow.request_type === "out" && dayRow.effective_in_event_id) {
      const { data: inEv } = await db
        .from("attendance_events")
        .select("server_time_utc, claimed_time_utc, source")
        .eq("id", dayRow.effective_in_event_id)
        .maybeSingle();
      if (inEv) {
        const inTime = new Date(
          inEv.source === "correction" && inEv.claimed_time_utc
            ? inEv.claimed_time_utc
            : inEv.server_time_utc
        );
        if (candidateTime.getTime() <= inTime.getTime()) {
          return apiError(
            422,
            "INVALID_TIME_CHRONOLOGY",
            "Jam pulang efektif harus lebih besar dari jam masuk efektif pada tanggal kerja yang sama."
          );
        }
      }
    }
  }

  // Optimistic locking update berdasarkan id + version + status=pending
  const { data: updatedReq, error: updErr } = await db
    .from("review_requests")
    .update({
      status: input.decision,
      version: reqRow.version + 1,
      reviewer_id: actor.id,
      decision_reason: input.reason,
      decided_at: nowUtc.toISOString()
    })
    .eq("id", reviewId)
    .eq("version", input.version)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();

  if (updErr || !updatedReq) {
    return apiError(409, "CONCURRENT_DECISION_CONFLICT", "Keputusan gagal disimpan karena pembaruan bersamaan.");
  }

  if (reqRow.attendance_event_id) {
    // Kasus berasal dari event presensi reguler berstatus pending_review (borderline GPS / mock)
    await db
      .from("attendance_events")
      .update({
        validation_status: input.decision,
        validation_reason: `${input.decision.toUpperCase()}: ${input.reason}`
      })
      .eq("id", reqRow.attendance_event_id);

    if (input.decision === "approved") {
      const field =
        reqRow.request_type === "in" ? "effective_in_event_id" : "effective_out_event_id";
      await db
        .from("attendance_days")
        .update({ [field]: reqRow.attendance_event_id })
        .eq("id", dayRow.id);
    }
  } else if (input.decision === "approved") {
    // Koreksi manual disetujui: tambahkan event sumber correction tanpa menghapus riwayat lama (FR-18)
    const { data: corrEvent } = await db
      .from("attendance_events")
      .insert({
        attendance_day_id: dayRow.id,
        event_type: reqRow.request_type,
        server_time_utc: nowUtc.toISOString(),
        claimed_time_utc: reqRow.proposed_time_utc,
        source: "correction",
        validation_status: "approved",
        validation_reason: input.reason
      })
      .select("id")
      .single();

    if (corrEvent) {
      const field =
        reqRow.request_type === "in" ? "effective_in_event_id" : "effective_out_event_id";
      await db
        .from("attendance_days")
        .update({ [field]: corrEvent.id, is_corrected: true })
        .eq("id", dayRow.id);
    }
  }

  const recalc = await recalculateAttendanceDay(dayRow.id, ctx, nowUtc);
  await Promise.all([
    writeAuditLog({
      actorId: actor.id,
      action: "review_request_decided",
      targetType: "review_request",
      targetId: reviewId,
      metadataSafe: {
        decision: input.decision,
        requestType: reqRow.request_type,
        dailyStatusAfter: recalc.dailyStatus
      }
    }),
    createSafeNotification({
      userId: placementInfo.intern_id,
      role: "intern",
      category: "review_decided",
      title:
        input.decision === "approved"
          ? "Koreksi / tinjauan presensi disetujui"
          : "Koreksi / tinjauan presensi ditolak",
      bodySafe: `Pengajuan ${reqRow.request_type === "in" ? "masuk" : "pulang"} tanggal ${dayRow.work_date_wib} telah diputus oleh Mentor.`,
      dedupKey: `review_decided:${reviewId}:${updatedReq.version}`
    })
  ]);

  return apiSuccess({
    reviewRequestId: reviewId,
    decision: input.decision,
    version: updatedReq.version,
    dailyStatus: recalc.dailyStatus,
    lateMinutes: recalc.lateMinutes
  });
}
