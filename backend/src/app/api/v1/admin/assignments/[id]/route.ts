import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { invalidateCacheByPrefix } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

/** DELETE /api/v1/admin/assignments/{id} — Hapus penugasan lokasi lapangan sementara. */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, {
    allowedRoles: ["admin"],
    rateLimit: { scope: "admin:assignment_delete", maxRequests: 30 }
  });
  if ("response" in auth) {
    return auth.response;
  }

  const { id } = await context.params;
  const db = getSupabaseAdmin();

  const { data: existing } = await db
    .from("location_assignments")
    .select("id, internship_id, location_id, start_date, end_date")
    .eq("id", id)
    .maybeSingle();

  if (!existing) {
    return apiError(404, "ASSIGNMENT_NOT_FOUND", "Penugasan lokasi lapangan tidak ditemukan.");
  }

  const { error } = await db.from("location_assignments").delete().eq("id", id);
  if (error) {
    return apiError(500, "ASSIGNMENT_DELETE_FAILED", error.message);
  }

  invalidateCacheByPrefix("admin:assignments:");

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_field_assignment_deleted",
    targetType: "location_assignment",
    targetId: id,
    metadataSafe: {
      internshipId: existing.internship_id,
      startDate: existing.start_date,
      endDate: existing.end_date
    }
  });

  return apiSuccess({ deletedId: id });
}
