import { NextRequest } from "next/server";
import { getInternPlacementContext, requireActor } from "@/lib/server/auth-guard";
import { apiSuccess } from "@/lib/server/http";
import { getOrLoadWithCache } from "@/lib/server/server-cache";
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

  const [unit, placementResult] = await Promise.all([
    actor.unitId
      ? getOrLoadWithCache<{ id: string; code: string; name: string } | null>({
          key: `admin:units:by-id:${actor.unitId}`,
          ttlMs: 60_000,
          shouldCache: (val) => val !== null,
          loader: async () => {
            const { data: unitRow } = await db
              .from("units")
              .select("id, code, name")
              .eq("id", actor.unitId as string)
              .maybeSingle();
            return unitRow
              ? {
                  id: unitRow.id,
                  code: unitRow.code,
                  name: unitRow.name
                }
              : null;
          }
        })
      : Promise.resolve(null),
    actor.role === "intern" ? getInternPlacementContext(actor.id, nowUtc) : Promise.resolve({ ctx: null })
  ]);

  const ctx = placementResult.ctx;
  const internship = ctx
    ? {
        id: ctx.id,
        startDate: ctx.startDate,
        endDate: ctx.endDate,
        accessMode: ctx.accessMode,
        graceUntilWib: ctx.graceUntilWib
      }
    : null;

  return apiSuccess({
    serverTimeUtc: nowUtc.toISOString(),
    todayWib: toWibDateString(nowUtc),
    currentTimeWib: toWibTimeString(nowUtc),
    actor,
    unit,
    internship
  });
}
