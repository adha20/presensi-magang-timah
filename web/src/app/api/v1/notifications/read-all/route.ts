import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

/** POST /api/v1/notifications/read-all — Tandai seluruh notifikasi milik user aktif telah dibaca. */
export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    rateLimit: { scope: "notifications:read_all", maxRequests: 30 }
  });
  if ("response" in auth) {
    return auth.response;
  }

  const db = getSupabaseAdmin();
  const { error } = await db
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("user_id", auth.actor.id)
    .eq("is_read", false);

  if (error) {
    if (error.code === "42P01") {
      return apiSuccess({ updated: false, migrationPending: true });
    }
    return apiError(500, "NOTIFICATIONS_READ_ALL_FAILED", error.message);
  }

  return apiSuccess({ ok: true });
}
