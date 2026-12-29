import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

const CreateUserSchema = z.object({
  email: z.string().email("Format email tidak valid.").transform((s) => s.trim().toLowerCase()),
  password: z.string().min(8, "Password minimal 8 karakter."),
  fullName: z.string().transform((s) => s.trim()).refine((s) => s.length > 0, {
    message: "Nama lengkap wajib diisi."
  }),
  role: z.enum(["intern", "mentor", "admin"]),
  unitId: z.string().uuid("Unit wajib dipilih."),
  internCode: z.string().optional().nullable()
});

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const db = getSupabaseAdmin();
  const roleFilter = new URL(request.url).searchParams.get("role");

  let query = db
    .from("profiles")
    .select("id, full_name, email, role, unit_id, intern_code, is_active, created_at")
    .order("created_at", { ascending: false });

  if (actor.unitId) {
    query = query.eq("unit_id", actor.unitId);
  }
  if (roleFilter) {
    query = query.eq("role", roleFilter);
  }

  const { data, error } = await query;
  if (error) {
    return apiError(500, "USERS_FETCH_FAILED", error.message);
  }
  return apiSuccess({ items: data ?? [] });
}

export async function POST(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = CreateUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data pengguna tidak valid.");
  }
  const input = parsed.data;
  const db = getSupabaseAdmin();

  const { data: dupEmail } = await db
    .from("profiles")
    .select("id")
    .eq("email", input.email)
    .maybeSingle();

  if (dupEmail) {
    return apiError(409, "EMAIL_ALREADY_EXISTS", "Email sudah terdaftar pada sistem.");
  }

  const { data: authCreated, error: authErr } = await db.auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: true
  });

  if (authErr || !authCreated.user) {
    const status = authErr?.message?.toLowerCase().includes("already") ? 409 : 422;
    return apiError(status, "AUTH_CREATE_FAILED", authErr?.message ?? "Gagal membuat akun auth.");
  }

  const { data: profile, error: profErr } = await db
    .from("profiles")
    .insert({
      id: authCreated.user.id,
      full_name: input.fullName,
      email: input.email,
      role: input.role,
      unit_id: input.unitId,
      intern_code: input.internCode?.trim() || null,
      is_active: true
    })
    .select("*")
    .single();

  if (profErr || !profile) {
    await db.auth.admin.deleteUser(authCreated.user.id);
    const status = profErr?.code === "23505" ? 409 : 500;
    return apiError(status, "PROFILE_CREATE_FAILED", profErr?.message ?? "Gagal menyimpan profil.");
  }

  await writeAuditLog({
    actorId: actor.id,
    action: "admin_user_created",
    targetType: "profile",
    targetId: profile.id,
    metadataSafe: { role: input.role, unitId: input.unitId }
  });

  return apiSuccess({ user: profile }, 201);
}
