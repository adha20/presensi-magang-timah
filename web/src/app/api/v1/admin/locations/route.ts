import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getOrLoadWithCache, invalidateCacheByPrefix } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

const LocationSchema = z.object({
  unitId: z.string().uuid().optional(),
  name: z.string().transform((s) => s.trim()).refine((s) => s.length > 0, {
    message: "Nama lokasi wajib diisi."
  }),
  latitude: z.number().min(-90, "Lintang minimal -90.").max(90, "Lintang maksimal 90."),
  longitude: z.number().min(-180, "Bujur minimal -180.").max(180, "Bujur maksimal 180."),
  radiusMeters: z.number().int().positive("Radius harus lebih besar dari 0 meter."),
  maxGpsAccuracyMeters: z.number().int().positive().optional(),
  isActive: z.boolean().optional()
});

export async function GET(request: NextRequest) {
  const auth = await requireActor(request);
  if ("response" in auth) {
    return auth.response;
  }
  const result = await getOrLoadWithCache({
    key: "admin:locations:all",
    ttlMs: 45_000,
    shouldCache: (val) => val.error === null,
    loader: async () => {
      const db = getSupabaseAdmin();
      const { data, error } = await db
        .from("locations")
        .select("*")
        .order("name", { ascending: true });
      return { items: data ?? [], error: error?.message ?? null };
    }
  });
  if (result.error) {
    return apiError(500, "LOCATIONS_FETCH_FAILED", result.error);
  }
  return apiSuccess({ items: result.items });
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

  const parsed = LocationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data lokasi tidak valid.");
  }
  const input = parsed.data;
  const db = getSupabaseAdmin();
  let targetUnitId = input.unitId ?? actor.unitId;
  if (!targetUnitId) {
    const { data: firstUnit } = await db.from("units").select("id").limit(1).maybeSingle();
    targetUnitId = firstUnit?.id ?? null;
  }
  if (!targetUnitId) {
    return apiError(422, "UNIT_REQUIRED", "unitId wajib ditentukan.");
  }

  const { data: created, error } = await db
    .from("locations")
    .insert({
      unit_id: targetUnitId,
      name: input.name,
      latitude: input.latitude,
      longitude: input.longitude,
      radius_meters: input.radiusMeters,
      max_gps_accuracy_meters: input.maxGpsAccuracyMeters ?? 50,
      is_active: input.isActive ?? true
    })
    .select("*")
    .single();

  if (error || !created) {
    return apiError(422, "LOCATION_CREATE_FAILED", error?.message ?? "Gagal menyimpan lokasi.");
  }

  invalidateCacheByPrefix("admin:locations:");

  await writeAuditLog({
    actorId: actor.id,
    action: "admin_location_created",
    targetType: "location",
    targetId: created.id,
    metadataSafe: { radiusMeters: created.radius_meters }
  });

  return apiSuccess({ location: created }, 201);
}
