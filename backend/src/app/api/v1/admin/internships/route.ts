import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getOrLoadWithCache, invalidateCacheByPrefix } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { invalidateUnitScopeReferenceCaches } from "@/lib/server/unit-scope";

const CreateInternshipSchema = z.object({
  internId: z.string().uuid(),
  mentorId: z.string().uuid(),
  unitId: z.string().uuid().optional(),
  baseLocationId: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin", "mentor"] });
  if ("response" in auth) {
    return auth.response;
  }
  const cacheKey =
    auth.actor.role === "mentor"
      ? `admin:internships:mentor:${auth.actor.id}`
      : "admin:internships:admin:all";

  const result = await getOrLoadWithCache({
    key: cacheKey,
    ttlMs: 15_000,
    shouldCache: (val) => val.error === null,
    loader: async () => {
      const db = getSupabaseAdmin();
      let query = db
        .from("internships")
        .select(
          "*, intern:profiles!internships_intern_id_fkey(id, full_name, intern_code, email, unit_id, is_active), mentor:profiles!internships_mentor_id_fkey(id, full_name, email, unit_id, is_active), unit:units(id, code, name), base_location:locations(id, name, radius_meters)"
        )
        .order("created_at", { ascending: false });

      if (auth.actor.role === "mentor") {
        query = query.eq("mentor_id", auth.actor.id);
      }
      const { data, error } = await query;
      return { items: data ?? [], error: error?.message ?? null };
    }
  });

  if (result.error) {
    return apiError(500, "INTERNSHIPS_FETCH_FAILED", result.error);
  }
  return apiSuccess({ items: result.items });
}

export async function POST(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = CreateInternshipSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data penempatan tidak valid.");
  }
  const input = parsed.data;
  if (input.endDate < input.startDate) {
    return apiError(422, "INVALID_DATE_RANGE", "Tanggal selesai tidak boleh sebelum tanggal mulai.");
  }
  const unitId = input.unitId ?? auth.actor.unitId;
  if (!unitId) {
    return apiError(422, "UNIT_REQUIRED", "unitId wajib ditentukan.");
  }

  const db = getSupabaseAdmin();
  const { data: created, error } = await db
    .from("internships")
    .insert({
      intern_id: input.internId,
      mentor_id: input.mentorId,
      unit_id: unitId,
      base_location_id: input.baseLocationId,
      start_date: input.startDate,
      end_date: input.endDate
    })
    .select("*")
    .single();

  if (error || !created) {
    const status = error?.code === "23505" ? 409 : 422;
    return apiError(status, "INTERNSHIP_CREATE_FAILED", error?.message ?? "Gagal menyimpan penempatan.");
  }

  invalidateCacheByPrefix("admin:internships:");
  invalidateUnitScopeReferenceCaches();

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_internship_created",
    targetType: "internship",
    targetId: created.id,
    metadataSafe: {
      internId: input.internId,
      mentorId: input.mentorId,
      startDate: input.startDate,
      endDate: input.endDate
    }
  });

  return apiSuccess({ internship: created }, 201);
}
