import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { writeAuditLog } from "@/lib/server/audit";
import { toWibTimeString } from "@/lib/domain/time-wib";

/**
 * GET /api/v1/reports/map (L-04)
 * Mengembalikan titik lokasi acuan presensi & metrik jarak/akurasi untuk pemeriksa berwenang (Mentor/Admin)
 * tanpa menyertakan bukti foto ataupun isi jurnal.
 */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request, {
    allowedRoles: ["mentor", "admin"],
    rateLimit: { scope: "reports:map", maxRequests: 30 }
  });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const db = getSupabaseAdmin();
  const url = new URL(request.url);
  const dateFrom = url.searchParams.get("dateFrom");
  const dateTo = url.searchParams.get("dateTo");
  const unitIdFilter = url.searchParams.get("unitId");
  const internIdFilter = url.searchParams.get("internId");

  let ipQuery = db
    .from("internships")
    .select("id, intern_id, mentor_id, unit_id, intern:profiles!internships_intern_id_fkey(id, full_name, intern_code)");

  if (actor.role === "mentor") {
    ipQuery = ipQuery.eq("mentor_id", actor.id);
  } else if (unitIdFilter && unitIdFilter !== "all") {
    ipQuery = ipQuery.eq("unit_id", unitIdFilter);
  }
  if (internIdFilter) {
    ipQuery = ipQuery.eq("intern_id", internIdFilter);
  }

  const { data: placements, error: pErr } = await ipQuery;
  if (pErr) {
    return apiError(500, "MAP_QUERY_FAILED", pErr.message);
  }

  const placementIds = (placements ?? []).map((p) => p.id);
  if (placementIds.length === 0) {
    return apiSuccess({ points: [] });
  }

  let dayQuery = db
    .from("attendance_days")
    .select(
      "id, internship_id, work_date_wib, daily_status, location_snapshot_id, location_snapshot_name, location_snapshot_lat, location_snapshot_lng, location_snapshot_radius, attendance_events!attendance_events_attendance_day_id_fkey(id, event_type, server_time_utc, source, accuracy_m, distance_m, is_mock_gps, validation_status)"
    )
    .in("internship_id", placementIds)
    .order("work_date_wib", { ascending: false })
    .limit(200);

  if (dateFrom) dayQuery = dayQuery.gte("work_date_wib", dateFrom);
  if (dateTo) dayQuery = dayQuery.lte("work_date_wib", dateTo);

  const { data: dayRows, error: dErr } = await dayQuery;
  if (dErr) {
    return apiError(500, "MAP_DAYS_FAILED", dErr.message);
  }

  const placementMap = new Map((placements ?? []).map((p) => [p.id, p]));
  const points = (dayRows ?? []).flatMap((day) => {
    const p = placementMap.get(day.internship_id) as unknown as {
      intern?: { id?: string; full_name?: string; intern_code?: string | null };
    } | undefined;
    const events = (day.attendance_events ?? []) as Array<{
      id: string;
      event_type: "in" | "out";
      server_time_utc: string;
      source: string;
      accuracy_m: number | null;
      distance_m: number | null;
      is_mock_gps: boolean;
      validation_status: string;
    }>;

    return events.map((ev) => ({
      eventId: ev.id,
      attendanceDayId: day.id,
      workDateWib: day.work_date_wib,
      timeWib: toWibTimeString(new Date(ev.server_time_utc)),
      eventType: ev.event_type,
      validationStatus: ev.validation_status,
      dailyStatus: day.daily_status,
      internId: p?.intern?.id ?? null,
      internName: p?.intern?.full_name ?? "-",
      internCode: p?.intern?.intern_code ?? "-",
      targetLocationName: day.location_snapshot_name ?? "-",
      targetLat: day.location_snapshot_lat,
      targetLng: day.location_snapshot_lng,
      targetRadiusMeters: day.location_snapshot_radius,
      distanceMeters: ev.distance_m,
      accuracyMeters: ev.accuracy_m,
      isMockGps: ev.is_mock_gps
    }));
  });

  await writeAuditLog({
    actorId: actor.id,
    action: "map_points_accessed",
    targetType: "attendance_map",
    targetId: `${dateFrom ?? "all"}_${dateTo ?? "all"}`,
    metadataSafe: { pointCount: points.length, role: actor.role }
  });

  return apiSuccess({ points });
}
