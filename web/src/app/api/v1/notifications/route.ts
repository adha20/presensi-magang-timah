import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

/** GET /api/v1/notifications — Mengambil daftar notifikasi milik pengguna aktif (L-03). */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request, {
    rateLimit: { scope: "notifications:read", maxRequests: 60 }
  });
  if ("response" in auth) {
    return auth.response;
  }

  const db = getSupabaseAdmin();
  const limit = Math.min(100, Math.max(1, Number(new URL(request.url).searchParams.get("limit") || "40")));

  const { data, error } = await db
    .from("notifications")
    .select("*")
    .eq("user_id", auth.actor.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (error.code === "42P01") {
      return apiSuccess({ items: [], unreadCount: 0, migrationPending: true });
    }
    return apiError(500, "NOTIFICATIONS_FETCH_FAILED", error.message);
  }

  const items = data ?? [];
  const unreadCount = items.filter((n) => !n.is_read).length;
  return apiSuccess({ items, unreadCount });
}
