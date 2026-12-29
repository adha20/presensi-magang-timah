import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { createSafeNotification } from "@/lib/server/notifications";
import { toWibDateString } from "@/lib/domain/time-wib";
import { writeAuditLog } from "@/lib/server/audit";

/**
 * POST /api/v1/admin/notifications/dispatch-reminders (L-03)
 * Mengirim pengingat pulang/jurnal aman (tanpa foto/alasan pribadi) satu kali per hari
 * kepada peserta aktif yang hari ini berstatus 'sudah_masuk'.
 */
export async function POST(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["admin", "mentor"],
    rateLimit: { scope: "notifications:dispatch", maxRequests: 15 }
  });
  if ("response" in auth) {
    return auth.response;
  }

  const todayWib = toWibDateString(new Date());
  const db = getSupabaseAdmin();

  let placementQuery = db
    .from("internships")
    .select("id, intern_id, mentor_id, unit_id")
    .lte("start_date", todayWib)
    .gte("end_date", todayWib);

  if (auth.actor.role === "mentor") {
    placementQuery = placementQuery.eq("mentor_id", auth.actor.id);
  }

  const { data: placements, error: pErr } = await placementQuery;
  if (pErr) {
    return apiError(500, "REMINDER_QUERY_FAILED", pErr.message);
  }
  const placementIds = (placements ?? []).map((p) => p.id);
  if (placementIds.length === 0) {
    return apiSuccess({ workDateWib: todayWib, dispatchedCount: 0 });
  }

  const { data: openDays, error: dErr } = await db
    .from("attendance_days")
    .select("id, internship_id, daily_status")
    .in("internship_id", placementIds)
    .eq("work_date_wib", todayWib)
    .eq("daily_status", "sudah_masuk");

  if (dErr) {
    return apiError(500, "REMINDER_DAYS_FAILED", dErr.message);
  }

  const internByPlacement = new Map((placements ?? []).map((p) => [p.id, p.intern_id]));
  let sent = 0;

  for (const day of openDays ?? []) {
    const internId = internByPlacement.get(day.internship_id);
    if (!internId) continue;
    await createSafeNotification({
      userId: internId,
      role: "intern",
      category: "checkout_reminder",
      title: "Pengingat jurnal & presensi pulang",
      bodySafe: `Jangan lupa lengkapi jurnal harian dan lakukan presensi pulang untuk ${todayWib}.`,
      href: "/(tabs)/home",
      dedupKey: `checkout_reminder:${day.id}:${todayWib}`
    });
    sent += 1;
  }

  await writeAuditLog({
    actorId: auth.actor.id,
    action: "checkout_reminders_dispatched",
    targetType: "notifications",
    targetId: todayWib,
    metadataSafe: { dispatchedCount: sent }
  });

  return apiSuccess({ workDateWib: todayWib, dispatchedCount: sent });
}
