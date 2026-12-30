import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { invalidateCacheByPrefix } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

const PatchLocationSchema = z.object({
  name: z.string().transform((s) => s.trim()).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  radiusMeters: z.number().int().positive("Radius harus > 0 meter.").optional(),
  maxGpsAccuracyMeters: z.number().int().positive().optional(),
  isActive: z.boolean().optional()
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { id: locationId } = await context.params;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(422, "INVALID_JSON", "Body permintaan harus berupa JSON valid.");
  }

  const parsed = PatchLocationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data pembaruan lokasi tidak valid.");
  }

  const db = getSupabaseAdmin();
  const { data: existing } = await db
    .from("locations")
    .select("*")
    .eq("id", locationId)
    .maybeSingle();

  if (!existing) {
    return apiError(404, "LOCATION_NOT_FOUND", "Lokasi tidak ditemukan.");
  }

  const updates: Record<string, unknown> = {
    version: (existing.version ?? 1) + 1,
    updated_at: new Date().toISOString()
  };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.latitude !== undefined) updates.latitude = parsed.data.latitude;
  if (parsed.data.longitude !== undefined) updates.longitude = parsed.data.longitude;
  if (parsed.data.radiusMeters !== undefined) updates.radius_meters = parsed.data.radiusMeters;
  if (parsed.data.maxGpsAccuracyMeters !== undefined) updates.max_gps_accuracy_meters = parsed.data.maxGpsAccuracyMeters;
  if (parsed.data.isActive !== undefined) updates.is_active = parsed.data.isActive;

  const { data: updated, error } = await db
    .from("locations")
    .update(updates)
    .eq("id", locationId)
    .select("*")
    .single();

  if (error || !updated) {
    return apiError(422, "LOCATION_UPDATE_FAILED", error?.message ?? "Gagal memperbarui lokasi.");
  }

  invalidateCacheByPrefix("admin:locations:");

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_location_updated",
    targetType: "location",
    targetId: locationId,
    metadataSafe: { version: updated.version, isActive: updated.is_active }
  });

  return apiSuccess({ location: updated });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { id: locationId } = await context.params;
  const db = getSupabaseAdmin();

  const { data: existing } = await db
    .from("locations")
    .select("id, name")
    .eq("id", locationId)
    .maybeSingle();
  if (!existing) {
    return apiError(404, "LOCATION_NOT_FOUND", "Lokasi tidak ditemukan.");
  }

  const [{ count: ipCount }, { count: assignCount }] = await Promise.all([
    db.from("internships").select("id", { count: "exact", head: true }).eq("base_location_id", locationId),
    db.from("location_assignments").select("id", { count: "exact", head: true }).eq("location_id", locationId)
  ]);

  if ((ipCount ?? 0) > 0 || (assignCount ?? 0) > 0) {
    return apiError(
      409,
      "LOCATION_IN_USE",
      "Lokasi masih digunakan oleh penempatan peserta atau tugas lapangan. Pindahkan penempatan terlebih dahulu."
    );
  }

  const { error } = await db.from("locations").delete().eq("id", locationId);
  if (error) {
    const status = error.code === "23503" ? 409 : 422;
    return apiError(status, "LOCATION_DELETE_FAILED", error.message);
  }

  invalidateCacheByPrefix("admin:locations:");

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_location_deleted",
    targetType: "location",
    targetId: locationId,
    metadataSafe: { name: existing.name }
  });

  return apiSuccess({ deletedId: locationId });
}
