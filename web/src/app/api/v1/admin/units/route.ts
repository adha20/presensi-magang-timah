import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

/** GET /api/v1/admin/units — Daftar unit organisasi untuk filter & form Admin/Mentor. */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin", "mentor"] });
  if ("response" in auth) {
    return auth.response;
  }

  const db = getSupabaseAdmin();
  let query = db
    .from("units")
    .select("id, code, name, count_approved_leave_in_denominator")
    .order("name", { ascending: true });

  if (auth.actor.role === "mentor" && auth.actor.unitId) {
    query = query.eq("id", auth.actor.unitId);
  }

  const { data, error } = await query;
  if (error) {
    return apiError(500, "UNITS_FETCH_FAILED", error.message);
  }
  return apiSuccess({ items: data ?? [] });
}
