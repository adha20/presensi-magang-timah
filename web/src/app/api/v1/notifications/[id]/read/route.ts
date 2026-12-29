import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

/** PATCH /api/v1/notifications/{id}/read — Tandai 1 notifikasi sebagai terbaca. */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireActor(request, {
    rateLimit: { scope: "notifications:mark_read", maxRequests: 60 }
  });
  if ("response" in auth) {
    return auth.response;
  }

  const { id } = await context.params;
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", auth.actor.id)
    .select("*")
    .maybeSingle();

  if (error) {
    if (error.code === "42P01") {
      return apiSuccess({ updated: false, migrationPending: true });
    }
    return apiError(500, "NOTIFICATION_UPDATE_FAILED", error.message);
  }
  if (!data) {
    return apiError(404, "NOTIFICATION_NOT_FOUND", "Notifikasi tidak ditemukan.");
  }
  return apiSuccess({ notification: data });
}
