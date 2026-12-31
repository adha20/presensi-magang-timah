import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { invalidateCacheByPrefix } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { invalidateUnitScopeReferenceCaches } from "@/lib/server/unit-scope";

const PatchInternshipSchema = z.object({
  unitId: z.string().uuid().optional(),
  mentorId: z.string().uuid().optional(),
  baseLocationId: z.string().uuid().optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reason: z.string().optional()
});

/** PATCH /api/v1/admin/internships/{id} — Termasuk pemindahan Mentor & audit FR-07. */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { id: internshipId } = await context.params;
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = PatchInternshipSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data pembaruan tidak valid.");
  }

  const db = getSupabaseAdmin();
  const { data: existing } = await db
    .from("internships")
    .select("*")
    .eq("id", internshipId)
    .maybeSingle();

  if (!existing) {
    return apiError(404, "INTERNSHIP_NOT_FOUND", "Penempatan magang tidak ditemukan.");
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.unitId) updates.unit_id = parsed.data.unitId;
  if (parsed.data.mentorId) updates.mentor_id = parsed.data.mentorId;
  if (parsed.data.baseLocationId) updates.base_location_id = parsed.data.baseLocationId;
  if (parsed.data.startDate) updates.start_date = parsed.data.startDate;
  if (parsed.data.endDate) updates.end_date = parsed.data.endDate;

  const newStart = (updates.start_date as string | undefined) ?? existing.start_date;
  const newEnd = (updates.end_date as string | undefined) ?? existing.end_date;
  if (newEnd < newStart) {
    return apiError(422, "INVALID_DATE_RANGE", "Tanggal selesai tidak boleh sebelum tanggal mulai.");
  }

  const { data: updated, error } = await db
    .from("internships")
    .update(updates)
    .eq("id", internshipId)
    .select("*")
    .single();

  if (error || !updated) {
    const status = error?.code === "23505" ? 409 : 422;
    return apiError(status, "INTERNSHIP_UPDATE_FAILED", error?.message ?? "Gagal memperbarui penempatan.");
  }

  const mentorChanged =
    Boolean(parsed.data.mentorId && parsed.data.mentorId !== existing.mentor_id);

  let movedCases = 0;
  if (mentorChanged) {
    const [{ count: revCount }, { count: leaveCount }] = await Promise.all([
      db
        .from("review_requests")
        .select("id", { count: "exact", head: true })
        .eq("internship_id", internshipId)
        .eq("status", "pending"),
      db
        .from("leave_requests")
        .select("id", { count: "exact", head: true })
        .eq("internship_id", internshipId)
        .eq("status", "pending")
    ]);
    movedCases = (revCount ?? 0) + (leaveCount ?? 0);
  }

  invalidateCacheByPrefix("admin:internships:");
  invalidateUnitScopeReferenceCaches();

  await writeAuditLog({
    actorId: auth.actor.id,
    action: mentorChanged ? "admin_mentor_reassigned" : "admin_internship_updated",
    targetType: "internship",
    targetId: internshipId,
    metadataSafe: {
      previousMentorId: existing.mentor_id,
      newMentorId: updated.mentor_id,
      startDate: updated.start_date,
      endDate: updated.end_date,
      movedCases,
      ...(parsed.data.reason ? { reason: parsed.data.reason.trim() } : {})
    }
  });

  return apiSuccess({ internship: updated, mentorReassigned: mentorChanged, movedCases });
}
