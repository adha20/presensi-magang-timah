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
  const params = new URL(request.url).searchParams;
  const pageParam = params.get("page");
  const pageSizeParam = params.get("pageSize");
  const isPaginated = pageParam !== null || pageSizeParam !== null;

  if (!isPaginated) {
    const limit = Math.min(200, Math.max(1, Number(params.get("limit") || "50")));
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

  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(pageSizeParam ?? "10", 10) || 10));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await db
    .from("audit_logs")
    .select("*, actor:profiles(full_name, role)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    return apiError(500, "AUDIT_FETCH_FAILED", error.message);
  }

  const total = count ?? 0;
  return apiSuccess({
    items: data ?? [],
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    }
  });
}
