import { NextRequest } from "next/server";
import { getInternPlacementContext, requireActor } from "@/lib/server/auth-guard";
import { apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { toWibDateString, toWibTimeString } from "@/lib/domain/time-wib";

/**
 * GET /api/v1/me
 * Mengembalikan profil pengguna aktif (intern, mentor, atau admin), unitnya, dan jam server WIB.
 * Memudahkan Web Dashboard & Mobile mengecek role/unit langsung setelah login tanpa query tabel manual.
 */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request);
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const nowUtc = new Date();
  const db = getSupabaseAdmin();

  let unit: { id: string; code: string; name: string } | null = null;
  if (actor.unitId) {
    const { data: unitRow } = await db
      .from("units")
      .select("id, code, name")
      .eq("id", actor.unitId)
      .maybeSingle();
    if (unitRow) {
      unit = {
        id: unitRow.id,
        code: unitRow.code,
        name: unitRow.name
      };
    }
  }

  let internship: {
    id: string;
    startDate: string;
    endDate: string;
    accessMode: string;
    graceUntilWib: string;
  } | null = null;

  if (actor.role === "intern") {
    const { ctx } = await getInternPlacementContext(actor.id, nowUtc);
    if (ctx) {
      internship = {
        id: ctx.id,
        startDate: ctx.startDate,
        endDate: ctx.endDate,
        accessMode: ctx.accessMode,
        graceUntilWib: ctx.graceUntilWib
      };
    }
  }

  return apiSuccess({
    serverTimeUtc: nowUtc.toISOString(),
    todayWib: toWibDateString(nowUtc),
    currentTimeWib: toWibTimeString(nowUtc),
    actor,
    unit,
    internship
  });
}
