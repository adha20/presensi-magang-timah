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

  // Cek catatan historis pembimbing/pembuat tugas agar memberi pesan jelas sebelum hapus
  const [{ count: commentCount }, { count: taskCount }, { count: evalCount }] = await Promise.all([
    db.from("log_comments").select("id", { count: "exact", head: true }).eq("mentor_id", targetId),
    db.from("tasks").select("id", { count: "exact", head: true }).eq("created_by", targetId),
    db.from("final_evaluations").select("id", { count: "exact", head: true }).eq("mentor_id", targetId)
  ]);
  if ((commentCount ?? 0) > 0 || (taskCount ?? 0) > 0 || (evalCount ?? 0) > 0) {
    return apiError(
      409,
      "USER_HAS_HISTORICAL_RECORDS",
      "Akun ini memiliki riwayat komentar jurnal, tugas, atau evaluasi peserta. Gunakan tombol Edit untuk menonaktifkan akun."
    );
  }

  // Bersihkan relasi anak & file bukti Storage milik akun target sebelum hapus dari auth.users
  const [{ data: ownedEvidence }, { data: targetInternships }] = await Promise.all([
    db.from("evidence").select("id, storage_bucket, storage_key").eq("owner_id", targetId),
    db.from("internships").select("id").eq("intern_id", targetId)
  ]);

  const internshipIds = (targetInternships ?? []).map((row) => row.id as string);
  if (internshipIds.length > 0) {
    await db
      .from("review_requests")
      .update({ parent_request_id: null })
      .in("internship_id", internshipIds);
    await db.from("internships").delete().in("id", internshipIds);
  }

  await Promise.all([
    db.from("review_requests").update({ reviewer_id: null }).eq("reviewer_id", targetId),
    db.from("leave_requests").update({ reviewer_id: null }).eq("reviewer_id", targetId),
    db.from("face_verification_logs").delete().eq("intern_id", targetId),
    db.from("face_enrollments").delete().eq("intern_id", targetId),
    db.from("face_enrollments").update({ enrolled_by: null }).eq("enrolled_by", targetId)
  ]);

  const evidenceRows = (ownedEvidence ?? []) as Array<{
    id: string;
    storage_bucket: string;
    storage_key: string;
  }>;
  if (evidenceRows.length > 0) {
    const { error: delEvErr } = await db
      .from("evidence")
      .delete()
      .in(
        "id",
        evidenceRows.map((e) => e.id)
      );
    if (delEvErr) {
      return apiError(422, "USER_DELETE_FAILED", `Gagal menghapus bukti milik pengguna: ${delEvErr.message}`);
    }

    const byBucket = new Map<string, string[]>();
    for (const row of evidenceRows) {
      const list = byBucket.get(row.storage_bucket) ?? [];
      list.push(row.storage_key);
      byBucket.set(row.storage_bucket, list);
    }
    await Promise.all(
      Array.from(byBucket.entries()).map(([bucket, keys]) =>
        db.storage.from(bucket).remove(keys).catch(() => null)
      )
    );
  }

  const { error: delAuthErr } = await db.auth.admin.deleteUser(targetId);
  if (delAuthErr) {
    const hint = delAuthErr.message.toLowerCase().includes("database error")
      ? " (Pastikan migrasi 006_user_delete_constraints.sql sudah dijalankan di Supabase SQL Editor agar audit_logs tidak memblokir penghapusan akun.)"
      : "";
    return apiError(422, "USER_DELETE_FAILED", `${delAuthErr.message}${hint}`);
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
