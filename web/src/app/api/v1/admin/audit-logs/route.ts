import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const db = getSupabaseAdmin();
  const limit = Math.min(200, Math.max(1, Number(new URL(request.url).searchParams.get("limit") || "50")));

  const { data, error } = await db
    .from("audit_logs")
    .select("*, actor:profiles(full_name, role)")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    return apiError(500, "AUDIT_FETCH_FAILED", error.message);
  }
  return apiSuccess({ items: data ?? [] });
}
