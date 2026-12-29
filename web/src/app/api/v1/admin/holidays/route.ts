import { NextRequest } from "next/server";
import { z } from "zod";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";

const HolidaySchema = z.object({
  unitId: z.string().uuid().optional(),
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
  const db = getSupabaseAdmin();
  let query = db.from("holidays").select("*").order("holiday_date", { ascending: true });
  if (auth.actor.role !== "admin" && auth.actor.unitId) {
    query = query.eq("unit_id", auth.actor.unitId);
  }
  const { data, error } = await query;
  if (error) {
    return apiError(500, "HOLIDAYS_FETCH_FAILED", error.message);
  }
  return apiSuccess({ items: data ?? [] });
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
  const unitId = parsed.data.unitId ?? auth.actor.unitId;
  if (!unitId) {
    return apiError(422, "UNIT_REQUIRED", "unitId wajib ditentukan.");
  }

  const db = getSupabaseAdmin();
  const { data: created, error } = await db
    .from("holidays")
    .insert({
      unit_id: unitId,
      holiday_date: parsed.data.holidayDate,
      description: parsed.data.description
    })
    .select("*")
    .single();

  if (error || !created) {
    const status = error?.code === "23505" ? 409 : 422;
    return apiError(status, "HOLIDAY_CREATE_FAILED", error?.message ?? "Gagal menambahkan hari libur.");
  }

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_holiday_added",
    targetType: "holiday",
    targetId: created.id,
    metadataSafe: { holidayDate: created.holiday_date }
  });

  return apiSuccess({ holiday: created }, 201);
}

export async function DELETE(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return apiError(422, "HOLIDAY_ID_REQUIRED", "Parameter query id wajib disertakan.");
  }
  const db = getSupabaseAdmin();
  const { error } = await db.from("holidays").delete().eq("id", id);
  if (error) {
    return apiError(422, "HOLIDAY_DELETE_FAILED", error.message);
  }
  await writeAuditLog({
    actorId: auth.actor.id,
    action: "admin_holiday_deleted",
    targetType: "holiday",
    targetId: id
  });
  return apiSuccess({ deletedId: id });
}
