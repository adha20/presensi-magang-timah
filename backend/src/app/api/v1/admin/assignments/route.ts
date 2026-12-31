import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getOrLoadWithCache, invalidateCacheByPrefix } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

const AssignmentSchema = z.object({
  internshipId: z.string().uuid(),
  locationId: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
});

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin", "mentor"] });
  if ("response" in auth) {
    return auth.response;
  }
  const result = await getOrLoadWithCache({
    key: "admin:assignments:all",
    ttlMs: 15_000,
    shouldCache: (val) => val.error === null,
    loader: async () => {
      const db = getSupabaseAdmin();
      const { data, error } = await db
        .from("location_assignments")
        .select(
          "*, location:locations(id, name, radius_meters), internship:internships(id, intern:profiles!internships_intern_id_fkey(full_name))"
        )
        .order("start_date", { ascending: false });
      return { items: data ?? [], error: error?.message ?? null };
    }
  });

  if (result.error) {
    return apiError(500, "ASSIGNMENTS_FETCH_FAILED", result.error);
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

  const parsed = AssignmentSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data penugasan tidak valid.");
  }
  const input = parsed.data;
  if (input.endDate < input.startDate) {
    return apiError(422, "INVALID_DATE_RANGE", "Tanggal selesai penugasan tidak boleh sebelum tanggal mulai.");
  }

  const db = getSupabaseAdmin();
  const { data: created, error } = await db
    .from("location_assignments")
    .insert({
      internship_id: input.internshipId,
      location_id: input.locationId,
      start_date: input.startDate,
      end_date: input.endDate
    })
    .select("*")
    .single();

  if (error || !created) {
    const status = error?.code === "23505" ? 409 : 422;
    return apiError(status, "ASSIGNMENT_CREATE_FAILED", error?.message ?? "Gagal menyimpan penugasan lapangan.");
  }

  invalidateCacheByPrefix("admin:assignments:");

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_field_assignment_created",
    targetType: "location_assignment",
    targetId: created.id,
    metadataSafe: {
      internshipId: input.internshipId,
      locationId: input.locationId,
      startDate: input.startDate,
      endDate: input.endDate
    }
  });

  return apiSuccess({ assignment: created }, 201);
}
