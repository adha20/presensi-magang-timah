import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getOrLoadWithCache } from "@/lib/server/server-cache";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { buildActorUnitCacheKey, resolveActorUnitScope } from "@/lib/server/unit-scope";

/** GET /api/v1/admin/units — Daftar unit sesuai cakupan Admin/Mentor (termasuk unit peserta bimbingan). */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin", "mentor"] });
  if ("response" in auth) {
    return auth.response;
  }

  const scopeKey = buildActorUnitCacheKey("admin:units", auth.actor);

  const result = await getOrLoadWithCache({
    key: scopeKey,
    ttlMs: 60_000,
    shouldCache: (val) => val.error === null,
    loader: async () => {
      const scopedUnitIds = await resolveActorUnitScope(auth.actor);
      if (scopedUnitIds && scopedUnitIds.length === 0) {
        return { items: [], error: null };
      }

      const db = getSupabaseAdmin();
      let query = db
        .from("units")
        .select("id, code, name, count_approved_leave_in_denominator")
        .order("name", { ascending: true });

      if (scopedUnitIds) {
        query = query.in("id", scopedUnitIds);
      }

      const { data, error } = await query;
      return { items: data ?? [], error: error?.message ?? null };
    }
  });

  if (result.error) {
    return apiError(500, "UNITS_FETCH_FAILED", result.error);
  }
  return apiSuccess({ items: result.items });
}
