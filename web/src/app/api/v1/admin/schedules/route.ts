import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { parseTimeToSeconds } from "@/lib/domain/time-wib";

const ScheduleItemSchema = z.object({
  dayOfWeek: z.number().int().min(1).max(7),
  isWorkingDay: z.boolean(),
  checkInTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  checkOutTime: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/),
  lateToleranceMinutes: z.number().int().min(0)
});

const PatchSchedulesSchema = z.object({
  unitId: z.string().uuid().optional(),
  items: z.array(ScheduleItemSchema).min(1)
});

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin", "mentor"] });
  if ("response" in auth) {
    return auth.response;
  }
  const db = getSupabaseAdmin();
  let query = db.from("schedules").select("*").order("day_of_week", { ascending: true });
  if (auth.actor.role !== "admin" && auth.actor.unitId) {
    query = query.eq("unit_id", auth.actor.unitId);
  }
  const { data, error } = await query;
  if (error) {
    return apiError(500, "SCHEDULES_FETCH_FAILED", error.message);
  }
  return apiSuccess({ items: data ?? [] });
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

  const unitId = parsed.data.unitId ?? auth.actor.unitId;
  if (!unitId) {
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

  const db = getSupabaseAdmin();
  const payload = parsed.data.items.map((item) => ({
    unit_id: unitId,
    day_of_week: item.dayOfWeek,
    is_working_day: item.isWorkingDay,
    check_in_time: item.checkInTime.length === 5 ? `${item.checkInTime}:00` : item.checkInTime,
    check_out_time: item.checkOutTime.length === 5 ? `${item.checkOutTime}:00` : item.checkOutTime,
    late_tolerance_minutes: item.lateToleranceMinutes,
    updated_at: new Date().toISOString()
  }));

  const { data, error } = await db
    .from("schedules")
    .upsert(payload, { onConflict: "unit_id,day_of_week" })
    .select("*");

  if (error) {
    return apiError(422, "SCHEDULES_SAVE_FAILED", error.message);
  }

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_schedules_updated",
    targetType: "unit",
    targetId: unitId,
    metadataSafe: { daysUpdated: payload.length }
  });

  return apiSuccess({ items: data ?? [] });
}
