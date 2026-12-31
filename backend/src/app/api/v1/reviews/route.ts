import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiError, apiSuccess } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";

/** GET /api/v1/reviews — Antrean kasus koreksi/GPS & pengajuan izin/sakit untuk Mentor (FR-16). */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["mentor", "admin"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const db = getSupabaseAdmin();
  const url = new URL(request.url);
  const statusFilter = url.searchParams.get("status") || "pending";
  const internIdFilter = url.searchParams.get("internId");

  let placementQuery = db.from("internships").select("id, intern_id");
  if (actor.role === "mentor") {
    placementQuery = placementQuery.eq("mentor_id", actor.id);
  }
  if (internIdFilter) {
    placementQuery = placementQuery.eq("intern_id", internIdFilter);
  }

  const { data: placements, error: pErr } = await placementQuery;
  if (pErr) {
    return apiError(500, "REVIEWS_SCOPE_ERROR", pErr.message);
  }

  const internshipIds = (placements ?? []).map((p: { id: string }) => p.id);
  if (internshipIds.length === 0) {
    return apiSuccess({ reviewRequests: [], leaveRequests: [] });
  }

  let revQuery = db
    .from("review_requests")
    .select(
      `
      *,
      attendance_day:attendance_days(id, work_date_wib, daily_status, location_snapshot_id, location_snapshot_name, location_snapshot_lat, location_snapshot_lng, location_snapshot_radius),
      attendance_event:attendance_events(id, source, evidence_id, distance_m, accuracy_m, is_mock_gps, server_time_utc, claimed_time_utc),
      reviewer:profiles!reviewer_id(full_name),
      internship:internships(intern_id, mentor_id, base_location:locations(id, name, latitude, longitude, radius_meters), intern:profiles!internships_intern_id_fkey(id, full_name, intern_code))
    `
    )
    .in("internship_id", internshipIds)
    .order("created_at", { ascending: false });

  let leaveQuery = db
    .from("leave_requests")
    .select(
      `
      *,
      evidence:evidence(id, mime_type, storage_key),
      reviewer:profiles!reviewer_id(full_name),
      internship:internships(intern_id, mentor_id, base_location:locations(id, name, latitude, longitude, radius_meters), intern:profiles!internships_intern_id_fkey(id, full_name, intern_code))
    `
    )
    .in("internship_id", internshipIds)
    .order("created_at", { ascending: false });

  if (statusFilter !== "all") {
    revQuery = revQuery.eq("status", statusFilter);
    leaveQuery = leaveQuery.eq("status", statusFilter);
  }

  const [{ data: reviewRequests, error: rErr }, { data: leaveRequests, error: lErr }] =
    await Promise.all([revQuery, leaveQuery]);

  if (rErr || lErr) {
    return apiError(500, "REVIEWS_FETCH_FAILED", rErr?.message ?? lErr?.message ?? "Gagal memuat antrean.");
  }

  return apiSuccess({
    reviewRequests: reviewRequests ?? [],
    leaveRequests: leaveRequests ?? []
  });
}
