import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getOrLoadWithCache, invalidateCacheByPrefix } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { parseTimeToSeconds } from "@/lib/domain/time-wib";
import { buildActorUnitCacheKey, resolveActorUnitScope } from "@/lib/server/unit-scope";

const ScheduleItemSchema = z.object({
  dayOfWeek: z.number().int().min(1).max(7),
  isWorkingDay: z.boolean(),
  checkInTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  checkOutTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  lateToleranceMinutes: z.number().int().min(0)
});

const PatchSchedulesSchema = z.object({
  unitId: z.string().uuid().optional(),
  applyToAllUnits: z.boolean().optional(),
  items: z.array(ScheduleItemSchema).min(1)
});

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin", "mentor"] });
  if ("response" in auth) {
    return auth.response;
  }
  const cacheKey = buildActorUnitCacheKey("admin:schedules", auth.actor);

  const result = await getOrLoadWithCache({
    key: cacheKey,
    ttlMs: 45_000,
    shouldCache: (val) => val.error === null,
    loader: async () => {
      const scopedUnitIds = await resolveActorUnitScope(auth.actor);
      if (scopedUnitIds && scopedUnitIds.length === 0) {
        return { items: [], error: null };
      }
      const db = getSupabaseAdmin();
      let query = db.from("schedules").select("*").order("day_of_week", { ascending: true });
      if (scopedUnitIds) {
        query = query.in("unit_id", scopedUnitIds);
      }
      const { data, error } = await query;
      return { items: data ?? [], error: error?.message ?? null };
    }
  });
  if (result.error) {
    return apiError(500, "SCHEDULES_FETCH_FAILED", result.error);
  }
  return apiSuccess({ items: result.items });
}

export async function PATCH(request: NextRequest) {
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

  const parsed = PatchSchedulesSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Jadwal tidak valid.");
  }

  const db = getSupabaseAdmin();
  let targetUnitIds: string[] = [];

  if (parsed.data.applyToAllUnits) {
    const { data: allUnits } = await db.from("units").select("id");
    targetUnitIds = (allUnits ?? []).map((u) => u.id);
  }
  if (targetUnitIds.length === 0) {
    const fallbackUnitId = parsed.data.unitId ?? auth.actor.unitId;
    if (!fallbackUnitId) {
      const { data: firstUnit } = await db.from("units").select("id").limit(1).maybeSingle();
      if (firstUnit?.id) targetUnitIds = [firstUnit.id];
    } else {
      targetUnitIds = [fallbackUnitId];
    }
  }
  if (targetUnitIds.length === 0) {
    return apiError(422, "UNIT_REQUIRED", "unitId wajib ditentukan.");
  }

  for (const item of parsed.data.items) {
    if (parseTimeToSeconds(item.checkOutTime) <= parseTimeToSeconds(item.checkInTime)) {
      return apiError(
        422,
        "INVALID_SCHEDULE_RANGE",
        `Jam selesai harus sesudah jam mulai untuk hari ke-${item.dayOfWeek}.`
      );
    }
  }

  const nowIso = new Date().toISOString();
  const payload = targetUnitIds.flatMap((uId) =>
    parsed.data.items.map((item) => ({
      unit_id: uId,
      day_of_week: item.dayOfWeek,
      is_working_day: item.isWorkingDay,
      check_in_time: item.checkInTime.length === 5 ? `${item.checkInTime}:00` : item.checkInTime,
      check_out_time: item.checkOutTime.length === 5 ? `${item.checkOutTime}:00` : item.checkOutTime,
      late_tolerance_minutes: item.lateToleranceMinutes,
      updated_at: nowIso
    }))
  );

  const { data, error } = await db
    .from("schedules")
    .upsert(payload, { onConflict: "unit_id,day_of_week" })
    .select("*");

  if (error) {
    return apiError(422, "SCHEDULES_SAVE_FAILED", error.message);
  }

  invalidateCacheByPrefix("admin:schedules:");
  invalidateCacheByPrefix("unit:ctx-meta:");

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_schedules_updated",
    targetType: "unit",
    targetId: targetUnitIds[0],
    metadataSafe: { daysUpdated: payload.length, unitCount: targetUnitIds.length }
  });

  return apiSuccess({ items: data ?? [] });
}
