import { NextRequest } from "next/server";
import { z } from "zod";
import { invalidateActorCache, requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { invalidateCacheByPrefix } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

const UpdateUserSchema = z.object({
  fullName: z.string().transform((s) => s.trim()).optional(),
  email: z.string().email("Format email tidak valid.").transform((s) => s.trim().toLowerCase()).optional(),
  password: z.string().min(8, "Kata sandi baru minimal 8 karakter.").optional(),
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

  const db = getSupabaseAdmin();

  if (parsed.data.email !== undefined) {
    const { data: dupEmail } = await db
      .from("profiles")
      .select("id")
      .eq("email", parsed.data.email)
      .neq("id", targetId)
      .maybeSingle();
    if (dupEmail) {
      return apiError(409, "EMAIL_ALREADY_EXISTS", "Email sudah dipakai akun lain.");
    }
  }

  if (parsed.data.email !== undefined || parsed.data.password !== undefined) {
    const authPayload: { email?: string; password?: string; email_confirm?: boolean } = {};
    if (parsed.data.email !== undefined) {
      authPayload.email = parsed.data.email;
      authPayload.email_confirm = true;
    }
    if (parsed.data.password !== undefined) {
      authPayload.password = parsed.data.password;
    }
    const { error: authErr } = await db.auth.admin.updateUserById(targetId, authPayload);
    if (authErr) {
      return apiError(422, "AUTH_UPDATE_FAILED", authErr.message);
    }
  }

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.fullName !== undefined) {
    updates.full_name = parsed.data.fullName;
  }
  if (parsed.data.email !== undefined) {
    updates.email = parsed.data.email;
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

  const { data: updated, error } = await db
    .from("profiles")
    .update(updates)
    .eq("id", targetId)
    .select("*")
    .maybeSingle();

  if (error || !updated) {
    const status = error?.code === "23505" ? 409 : error ? 422 : 404;
    return apiError(status, "USER_UPDATE_FAILED", error?.message ?? "Pengguna tidak ditemukan.");
  }

  invalidateActorCache(targetId);
  invalidateCacheByPrefix("admin:users:");
  invalidateCacheByPrefix("admin:internships:");

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_user_updated",
    targetType: "profile",
    targetId,
    metadataSafe: {
      isActive: updated.is_active,
      passwordChanged: parsed.data.password !== undefined
    }
  });

  return apiSuccess({ user: updated });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { id: targetId } = await context.params;
  if (targetId === auth.actor.id) {
    return apiError(409, "CANNOT_DELETE_SELF", "Tidak dapat menghapus akun yang sedang digunakan.");
  }

  const db = getSupabaseAdmin();
  const { data: target } = await db
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", targetId)
    .maybeSingle();

  if (!target) {
    return apiError(404, "USER_NOT_FOUND", "Pengguna tidak ditemukan.");
  }

  if (target.role === "mentor") {
    const { count } = await db
      .from("internships")
      .select("id", { count: "exact", head: true })
      .eq("mentor_id", targetId);
    if ((count ?? 0) > 0) {
      return apiError(
        409,
        "MENTOR_HAS_MENTEES",
        `Mentor masih membimbing ${count} peserta. Pindahkan peserta lewat menu Ganti mentor terlebih dahulu.`
      );
    }
  }

  const { error: delAuthErr } = await db.auth.admin.deleteUser(targetId);
  if (delAuthErr) {
    return apiError(422, "USER_DELETE_FAILED", delAuthErr.message);
  }

  invalidateActorCache(targetId);
  invalidateCacheByPrefix("admin:users:");
  invalidateCacheByPrefix("admin:internships:");

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_user_deleted",
    targetType: "profile",
    targetId,
    metadataSafe: { role: target.role, name: target.full_name }
  });

  return apiSuccess({ deletedId: targetId });
}
