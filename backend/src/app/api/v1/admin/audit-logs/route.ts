import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

interface AuditLogRow {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  metadata_safe: Record<string, unknown> | null;
  created_at: string;
}

async function attachActors(
  db: ReturnType<typeof getSupabaseAdmin>,
  rows: AuditLogRow[]
) {
  const actorIds = Array.from(
    new Set(rows.map((r) => r.actor_id).filter((id): id is string => Boolean(id)))
  );
  if (actorIds.length === 0) {
    return rows.map((r) => ({ ...r, actor: null }));
  }

  const { data: profiles } = await db
    .from("profiles")
    .select("id, full_name, role")
    .in("id", actorIds);

  const actorMap = new Map(
    (profiles ?? []).map((p: { id: string; full_name: string; role: string }) => [
      p.id,
      { full_name: p.full_name, role: p.role }
    ])
  );

  return rows.map((r) => ({
    ...r,
    actor: r.actor_id ? actorMap.get(r.actor_id) ?? null : null
  }));
}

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
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return apiError(500, "AUDIT_FETCH_FAILED", error.message);
    }
    const items = await attachActors(db, (data ?? []) as AuditLogRow[]);
    return apiSuccess({ items });
  }

  const page = Math.max(1, Number.parseInt(pageParam ?? "1", 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(pageSizeParam ?? "10", 10) || 10));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data, count, error } = await db
    .from("audit_logs")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    return apiError(500, "AUDIT_FETCH_FAILED", error.message);
  }

  const items = await attachActors(db, (data ?? []) as AuditLogRow[]);
  const total = count ?? 0;
  return apiSuccess({
    items,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize))
    }
  });
}
