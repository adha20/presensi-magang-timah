import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor, getInternPlacementContext } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { ensureAttendanceDay, recalculateAttendanceDay } from "@/lib/server/attendance-service";
import { writeAuditLog } from "@/lib/server/audit";
import { createSafeNotification } from "@/lib/server/notifications";
import { addCalendarDays } from "@/lib/domain/time-wib";

const LeaveDecisionSchema = z.object({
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
  const { id: leaveId } = await context.params;
  const nowUtc = new Date();

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = LeaveDecisionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data keputusan izin tidak valid.");
  }
  const input = parsed.data;

  const db = getSupabaseAdmin();
  const { data: leaveRow } = await db
    .from("leave_requests")
    .select("*, internship:internships(intern_id, mentor_id)")
    .eq("id", leaveId)
    .maybeSingle();

  if (!leaveRow) {
    return apiError(404, "LEAVE_NOT_FOUND", "Pengajuan izin/sakit tidak ditemukan.");
  }

  const placementInfo = leaveRow.internship as unknown as { intern_id: string; mentor_id: string } | null;
  if (!placementInfo || placementInfo.mentor_id !== actor.id) {
    return apiError(403, "FORBIDDEN", "Anda bukan pembimbing yang berwenang memutus pengajuan izin ini.");
  }
  if (leaveRow.status !== "pending") {
    return apiError(409, "LEAVE_ALREADY_DECIDED", "Pengajuan izin/sakit ini sudah diputuskan.");
  }
  if (leaveRow.version !== input.version) {
    return apiError(409, "VERSION_CONFLICT", "Data pengajuan telah berubah. Muat ulang daftar.");
  }

  const { data: updatedLeave, error: updErr } = await db
    .from("leave_requests")
    .update({
      status: input.decision,
      version: leaveRow.version + 1,
      reviewer_id: actor.id,
      decision_reason: input.reason,
      decided_at: nowUtc.toISOString()
    })
    .eq("id", leaveId)
    .eq("version", input.version)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();

  if (updErr || !updatedLeave) {
    return apiError(409, "CONCURRENT_DECISION_CONFLICT", "Keputusan gagal disimpan karena pembaruan bersamaan.");
  }

  const { ctx } = await getInternPlacementContext(placementInfo.intern_id, nowUtc);
  let affectedStatuses: Array<{ dateWib: string; dailyStatus: string }> = [];

  if (ctx) {
    const leaveDates: string[] = [];
    let cursor = leaveRow.start_date as string;
    const endDate = leaveRow.end_date as string;
    for (let i = 0; i < 62 && cursor <= endDate; i += 1) {
      leaveDates.push(cursor);
      cursor = addCalendarDays(cursor, 1);
    }
    affectedStatuses = await Promise.all(
      leaveDates.map(async (d) => {
        const dayRow = await ensureAttendanceDay(ctx, d);
        const recalc = await recalculateAttendanceDay(dayRow.id, ctx, nowUtc);
        return { dateWib: d, dailyStatus: recalc.dailyStatus };
      })
    );
  }

  // L-03: Tanpa memuat alasan pribadi izin/sakit pada pesan notifikasi
  await Promise.all([
    writeAuditLog({
      actorId: actor.id,
      action: "leave_request_decided",
      targetType: "leave_request",
      targetId: leaveId,
      metadataSafe: {
        decision: input.decision,
        leaveType: leaveRow.leave_type,
        startDate: leaveRow.start_date,
        endDate: leaveRow.end_date
      }
    }),
    createSafeNotification({
      userId: placementInfo.intern_id,
      role: "intern",
      category: "leave_decided",
      title:
        input.decision === "approved"
          ? `Pengajuan ${leaveRow.leave_type} disetujui`
          : `Pengajuan ${leaveRow.leave_type} ditolak`,
      bodySafe: `Status pengajuan untuk ${leaveRow.start_date} s.d. ${leaveRow.end_date} sudah diperbarui Mentor.`,
      dedupKey: `leave_decided:${leaveId}:${updatedLeave.version}`
    })
  ]);

  return apiSuccess({
    leaveRequestId: leaveId,
    decision: input.decision,
    version: updatedLeave.version,
    affectedDays: affectedStatuses
  });
}
