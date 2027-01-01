import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getOrLoadWithCache, invalidateCacheByPrefix } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { buildActorUnitCacheKey, resolveActorUnitScope } from "@/lib/server/unit-scope";

const HolidaySchema = z.object({
  unitId: z.string().uuid().optional(),
  applyToAllUnits: z.boolean().optional(),
  holidayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format holidayDate harus YYYY-MM-DD."),
  description: z.string().transform((s) => s.trim()).refine((s) => s.length > 0, {
    message: "Keterangan hari libur wajib diisi."
  })
});

export async function GET(request: NextRequest) {
  const auth = await requireActor(request);
  if ("response" in auth) {
    return auth.response;
  }
  const cacheKey = buildActorUnitCacheKey("admin:holidays", auth.actor);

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
      let query = db.from("holidays").select("*").order("holiday_date", { ascending: true });
      if (scopedUnitIds) {
        query = query.in("unit_id", scopedUnitIds);
      }
      const { data, error } = await query;
      return { items: data ?? [], error: error?.message ?? null };
    }
  });
  if (result.error) {
    return apiError(500, "HOLIDAYS_FETCH_FAILED", result.error);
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

  const parsed = HolidaySchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(422, "VALIDATION_ERROR", parsed.error.issues[0]?.message ?? "Data hari libur tidak valid.");
  }
  const db = getSupabaseAdmin();
  let targetUnitIds: string[] = [];
  if (parsed.data.applyToAllUnits) {
    const { data: allUnits } = await db.from("units").select("id");
    targetUnitIds = (allUnits ?? []).map((u) => u.id);
  }
  if (targetUnitIds.length === 0) {
    const singleUnitId = parsed.data.unitId ?? auth.actor.unitId;
    if (singleUnitId) targetUnitIds = [singleUnitId];
  }
  if (targetUnitIds.length === 0) {
    return apiError(422, "UNIT_REQUIRED", "unitId wajib ditentukan.");
  }

  const rowsToUpsert = targetUnitIds.map((uId) => ({
    unit_id: uId,
    holiday_date: parsed.data.holidayDate,
    description: parsed.data.description
  }));

  const { data: createdList, error } = await db
    .from("holidays")
    .upsert(rowsToUpsert, { onConflict: "unit_id,holiday_date" })
    .select("*");

  const created = createdList?.[0];
  if (error || !created) {
    const status = error?.code === "23505" ? 409 : 422;
    return apiError(status, "HOLIDAY_CREATE_FAILED", error?.message ?? "Gagal menambahkan hari libur.");
  }

  invalidateCacheByPrefix("admin:holidays:");
  invalidateCacheByPrefix("unit:ctx-meta:");

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_holiday_added",
    targetType: "holiday",
    targetId: created.id,
    metadataSafe: { holidayDate: created.holiday_date, unitCount: targetUnitIds.length }
  });

  return apiSuccess({ holiday: created }, 201);
}

export async function DELETE(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  const scope = url.searchParams.get("scope");
  if (!id) {
    return apiError(422, "HOLIDAY_ID_REQUIRED", "Parameter query id wajib disertakan.");
  }
  const db = getSupabaseAdmin();
  if (scope === "all") {
    const { data: existing } = await db
      .from("holidays")
      .select("holiday_date")
      .eq("id", id)
      .maybeSingle();
    if (existing?.holiday_date) {
      const { error } = await db.from("holidays").delete().eq("holiday_date", existing.holiday_date);
      if (error) {
        return apiError(422, "HOLIDAY_DELETE_FAILED", error.message);
      }
    } else {
      const { error } = await db.from("holidays").delete().eq("id", id);
      if (error) {
        return apiError(422, "HOLIDAY_DELETE_FAILED", error.message);
      }
    }
  } else {
    const { error } = await db.from("holidays").delete().eq("id", id);
    if (error) {
      return apiError(422, "HOLIDAY_DELETE_FAILED", error.message);
    }
  }
  invalidateCacheByPrefix("admin:holidays:");
  invalidateCacheByPrefix("unit:ctx-meta:");

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_holiday_deleted",
    targetType: "holiday",
    targetId: id
  });
  return apiSuccess({ deletedId: id });
}
