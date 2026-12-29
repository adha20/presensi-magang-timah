import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

const UpdateUserSchema = z.object({
  fullName: z.string().transform((s) => s.trim()).optional(),
  isActive: z.boolean().optional(),
  internCode: z.string().optional().nullable(),
  unitId: z.string().uuid().optional()
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { id: targetId } = await context.params;
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = UpdateUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data pembaruan tidak valid.");
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.fullName !== undefined) {
    updates.full_name = parsed.data.fullName;
  }
  if (parsed.data.isActive !== undefined) {
    updates.is_active = parsed.data.isActive;
  }
  if (parsed.data.internCode !== undefined) {
    updates.intern_code = parsed.data.internCode?.trim() || null;
  }
  if (parsed.data.unitId !== undefined) {
    updates.unit_id = parsed.data.unitId;
  }

  const db = getSupabaseAdmin();
  const { data: updated, error } = await db
    .from("profiles")
    .update(updates)
    .eq("id", targetId)
    .select("*")
    .maybeSingle();

  if (error || !updated) {
    return apiError(error ? 422 : 404, "USER_UPDATE_FAILED", error?.message ?? "Pengguna tidak ditemukan.");
  }

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_user_updated",
    targetType: "profile",
    targetId,
    metadataSafe: { isActive: updated.is_active }
  });

  return apiSuccess({ user: updated });
}
