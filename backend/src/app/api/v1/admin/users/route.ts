import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getOrLoadWithCache, invalidateCacheByPrefix } from "@/lib/server/server-cache";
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

function sanitizeSearchTerm(raw: string): string {
  return raw.replace(/[,()*%_\\]/g, " ").trim();
}

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const params = new URL(request.url).searchParams;
  const roleFilter = params.get("role");
  const pageParam = params.get("page");
  const pageSizeParam = params.get("pageSize");
  const searchRaw = params.get("search") ?? "";
  const unitIdFilter = params.get("unitId") ?? "";
  const mentorIdFilter = params.get("mentorId") ?? "";
  const statusFilter = params.get("status") ?? "";
  const isPaginated = pageParam !== null || pageSizeParam !== null;

  // Mode lama (tanpa pagination) tetap didukung + singleflight cache remote
  if (!isPaginated) {
    const cacheKey = `admin:users:${roleFilter || "all"}`;
    const result = await getOrLoadWithCache({
      key: cacheKey,
      ttlMs: 15_000,
      shouldCache: (val) => val.error === null,
      loader: async () => {
        const db = getSupabaseAdmin();
        let query = db
          .from("profiles")
          .select("id, full_name, email, role, unit_id, intern_code, is_active, created_at")
          .order("created_at", { ascending: false });

        if (roleFilter) {
          query = query.eq("role", roleFilter);
        }

        const { data, error } = await query;
        return { items: data ?? [], error: error?.message ?? null };
      }
    });

    if (result.error) {
      return apiError(500, "USERS_FETCH_FAILED", result.error);
    }
    return apiSuccess({ items: result.items });
  }

  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(pageSizeParam ?? "10", 10) || 10));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const cleanSearch = sanitizeSearchTerm(searchRaw);
  const cacheKey = `admin:users:paged:${roleFilter || "all"}:${page}:${pageSize}:${unitIdFilter || "all"}:${mentorIdFilter || "all"}:${statusFilter || "all"}:${cleanSearch.toLowerCase()}`;

  const result = await getOrLoadWithCache({
    key: cacheKey,
    ttlMs: 10_000,
    shouldCache: (val) => val.error === null,
    loader: async () => {
      const db = getSupabaseAdmin();
      let listQuery = db
        .from("profiles")
        .select("id, full_name, email, role, unit_id, intern_code, is_active, created_at", {
          count: "exact"
        });

      if (roleFilter === "intern" || roleFilter === "mentor" || roleFilter === "admin") {
        listQuery = listQuery.eq("role", roleFilter);
      }
      if (unitIdFilter && unitIdFilter !== "all") {
        listQuery = listQuery.eq("unit_id", unitIdFilter);
      }
      if (statusFilter === "active") {
        listQuery = listQuery.eq("is_active", true);
      } else if (statusFilter === "inactive") {
        listQuery = listQuery.eq("is_active", false);
      }
      if (roleFilter === "intern" && mentorIdFilter && mentorIdFilter !== "all") {
        const { data: mentorIps } = await db
          .from("internships")
          .select("intern_id")
          .eq("mentor_id", mentorIdFilter);
        const matchingInternIds = Array.from(
          new Set((mentorIps ?? []).map((i) => i.intern_id))
        );
        if (matchingInternIds.length === 0) {
          const [{ count: internTotal }, { count: mentorTotal }] = await Promise.all([
            db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "intern"),
            db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "mentor")
          ]);
          return {
            error: null as string | null,
            payload: {
              items: [],
              pagination: { page, pageSize, total: 0, totalPages: 1 },
              counts: { intern: internTotal ?? 0, mentor: mentorTotal ?? 0 }
            }
          };
        }
        listQuery = listQuery.in("id", matchingInternIds);
      }
      if (cleanSearch) {
        listQuery = listQuery.or(
          `full_name.ilike.%${cleanSearch}%,intern_code.ilike.%${cleanSearch}%,email.ilike.%${cleanSearch}%`
        );
      }

      if (roleFilter === "intern") {
        listQuery = listQuery
          .order("intern_code", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false });
      } else {
        listQuery = listQuery.order("full_name", { ascending: true });
      }

      const [
        { data: rows, count: totalCount, error: listErr },
        { count: internTotal },
        { count: mentorTotal }
      ] = await Promise.all([
        listQuery.range(from, to),
        db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "intern"),
        db.from("profiles").select("id", { count: "exact", head: true }).eq("role", "mentor")
      ]);

      if (listErr) {
        return { error: listErr.message, payload: null };
      }

      const pageRows = rows ?? [];
      const ids = pageRows.map((r) => r.id);
      const unitIds = Array.from(
        new Set(pageRows.map((r) => r.unit_id).filter((u): u is string => Boolean(u)))
      );

      // Perkaya hanya baris pada halaman aktif
      const unitMap = new Map<string, { id: string; code: string; name: string }>();
      if (unitIds.length > 0) {
        const { data: unitRows } = await db
          .from("units")
          .select("id, code, name")
          .in("id", unitIds);
        for (const u of unitRows ?? []) {
          unitMap.set(u.id, u);
        }
      }

      const internshipByIntern = new Map<
        string,
        {
          id: string;
          intern_id: string;
          mentor_id: string;
          unit_id: string;
          base_location_id: string;
          start_date: string;
          end_date: string;
          mentor: { id: string; full_name: string } | null;
          unit: { id: string; code: string; name: string } | null;
          base_location: { id: string; name: string } | null;
        }
      >();
      const menteeCountByMentor = new Map<string, number>();

      if (ids.length > 0 && roleFilter === "intern") {
        const { data: ipRows } = await db
          .from("internships")
          .select(
            "id, intern_id, mentor_id, unit_id, base_location_id, start_date, end_date, mentor:profiles!internships_mentor_id_fkey(id, full_name), unit:units(id, code, name), base_location:locations(id, name)"
          )
          .in("intern_id", ids)
          .order("end_date", { ascending: false });

        for (const ip of ipRows ?? []) {
          if (!internshipByIntern.has(ip.intern_id)) {
            const mentorRel = Array.isArray(ip.mentor) ? ip.mentor[0] ?? null : ip.mentor ?? null;
            const unitRel = Array.isArray(ip.unit) ? ip.unit[0] ?? null : ip.unit ?? null;
            const locRel = Array.isArray(ip.base_location)
              ? ip.base_location[0] ?? null
              : ip.base_location ?? null;
            internshipByIntern.set(ip.intern_id, {
              id: ip.id,
              intern_id: ip.intern_id,
              mentor_id: ip.mentor_id,
              unit_id: ip.unit_id,
              base_location_id: ip.base_location_id,
              start_date: ip.start_date,
              end_date: ip.end_date,
              mentor: mentorRel,
              unit: unitRel,
              base_location: locRel
            });
          }
        }
      } else if (ids.length > 0 && roleFilter === "mentor") {
        const { data: ipRows } = await db
          .from("internships")
          .select("mentor_id")
          .in("mentor_id", ids);

        for (const ip of ipRows ?? []) {
          menteeCountByMentor.set(ip.mentor_id, (menteeCountByMentor.get(ip.mentor_id) ?? 0) + 1);
        }
      }

      const enrichedItems = pageRows.map((row) => ({
        ...row,
        unit: row.unit_id ? unitMap.get(row.unit_id) ?? null : null,
        internship: internshipByIntern.get(row.id) ?? null,
        mentee_count: menteeCountByMentor.get(row.id) ?? 0
      }));

      const total = totalCount ?? 0;
      return {
        error: null as string | null,
        payload: {
          items: enrichedItems,
          pagination: {
            page,
            pageSize,
            total,
            totalPages: Math.max(1, Math.ceil(total / pageSize))
          },
          counts: {
            intern: internTotal ?? 0,
            mentor: mentorTotal ?? 0
          }
        }
      };
    }
  });

  if (result.error || !result.payload) {
    return apiError(500, "USERS_FETCH_FAILED", result.error ?? "Gagal memuat daftar pengguna.");
  }
  return apiSuccess(result.payload);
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

  invalidateCacheByPrefix("admin:users:");
  invalidateCacheByPrefix("admin:internships:");

  await writeAuditLog({
    actorId: actor.id,
    action: "admin_user_created",
    targetType: "profile",
    targetId: profile.id,
    metadataSafe: { role: input.role, unitId: input.unitId }
  });

  return apiSuccess({ user: profile }, 201);
}
