import { NextRequest } from "next/server";
import { requireActor } from "@/lib/server/auth-guard";
import { apiSuccess, apiError } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { fetchEventsGroupedByDay } from "@/lib/server/attendance-service";
import { toWibDateString } from "@/lib/domain/time-wib";
import { computeAttendanceSummary, type DailyStatus } from "@/lib/domain/status-machine";

/** GET /api/v1/attendance — Riwayat & daftar monitoring sesuai cakupan peran (FR-14, FR-21, FR-22). */
export async function GET(request: NextRequest) {
  const auth = await requireActor(request);
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const db = getSupabaseAdmin();
  const url = new URL(request.url);

  const dateFrom = url.searchParams.get("dateFrom");
  const dateTo = url.searchParams.get("dateTo");
  const statusFilter = url.searchParams.get("status");
  const unitIdFilter = url.searchParams.get("unitId");
  const internIdFilter = url.searchParams.get("internId");
  const mentorIdFilter = url.searchParams.get("mentorId");
  const locationIdFilter = url.searchParams.get("locationId");
  const page = Math.max(1, Number(url.searchParams.get("page") || "1"));
  const pageSize = Math.min(500, Math.max(1, Number(url.searchParams.get("pageSize") || "30")));
  const mode = url.searchParams.get("mode");
  const includeJournalCount = url.searchParams.get("includeJournalCount") === "1";

  // Tentukan cakupan internship sesuai peran
  let internQuery = db
    .from("internships")
    .select(
      "id, intern_id, mentor_id, unit_id, base_location_id, start_date, end_date, intern:profiles!internships_intern_id_fkey(id, full_name, intern_code), mentor:profiles!internships_mentor_id_fkey(id, full_name), unit:units(id, name, count_approved_leave_in_denominator), base_location:locations(id, name, latitude, longitude, radius_meters)"
    );

  if (actor.role === "intern") {
    internQuery = internQuery.eq("intern_id", actor.id);
  } else if (actor.role === "mentor") {
    internQuery = internQuery.eq("mentor_id", actor.id);
  } else if (unitIdFilter && unitIdFilter !== "all") {
    internQuery = internQuery.eq("unit_id", unitIdFilter);
  }

  if (internIdFilter && actor.role !== "intern") {
    internQuery = internQuery.eq("intern_id", internIdFilter);
  }
  if (mentorIdFilter && actor.role === "admin") {
    internQuery = internQuery.eq("mentor_id", mentorIdFilter);
  }

  const { data: placements, error: pErr } = await internQuery;
  if (pErr) {
    return apiError(500, "ATTENDANCE_QUERY_FAILED", pErr.message);
  }

  const placementIds = (placements ?? []).map((p: { id: string }) => p.id);
  if (placementIds.length === 0) {
    if (mode === "paged") {
      return apiSuccess({
        items: [],
        journalSubmittedCount: 0,
        pagination: { page, pageSize, total: 0, totalPages: 1 }
      });
    }
    return apiSuccess({
      summary: computeAttendanceSummary([]),
      items: [],
      pagination: { page, pageSize, total: 0 }
    });
  }

  if (mode === "paged") {
    const safePageSize = Math.min(100, Math.max(1, pageSize));
    const from = (page - 1) * safePageSize;
    const to = from + safePageSize - 1;

    let pagedQuery = db
      .from("attendance_days")
      .select(
        `
        id, internship_id, work_date_wib, daily_status, late_minutes, is_corrected, location_snapshot_id, location_snapshot_name, location_snapshot_lat, location_snapshot_lng, location_snapshot_radius, effective_in_event_id, effective_out_event_id,
        daily_logs(*, log_comments(*, mentor:profiles(full_name)))
      `,
        { count: "exact" }
      )
      .in("internship_id", placementIds)
      .order("work_date_wib", { ascending: false })
      .order("id", { ascending: true });

    if (dateFrom) {
      pagedQuery = pagedQuery.gte("work_date_wib", dateFrom);
    }
    if (dateTo) {
      pagedQuery = pagedQuery.lte("work_date_wib", dateTo);
    }
    if (locationIdFilter && locationIdFilter !== "all") {
      pagedQuery = pagedQuery.eq("location_snapshot_id", locationIdFilter);
    }
    if (statusFilter && statusFilter !== "all") {
      if (statusFilter === "hadir") {
        pagedQuery = pagedQuery.not("effective_in_event_id", "is", null);
      } else if (statusFilter === "terlambat") {
        pagedQuery = pagedQuery.gt("late_minutes", 0);
      } else if (statusFilter === "izin_sakit") {
        pagedQuery = pagedQuery.in("daily_status", ["izin_disetujui", "sakit_disetujui"]);
      } else {
        pagedQuery = pagedQuery.eq("daily_status", statusFilter);
      }
    }

    const { data: pagedRows, count, error: pdErr } = await pagedQuery.range(from, to);
    if (pdErr) {
      return apiError(500, "ATTENDANCE_DAYS_QUERY_FAILED", pdErr.message);
    }

    const rows = pagedRows ?? [];
    const pagedDayIds = rows.map((r) => r.id);
    const pagedPlacementIds = Array.from(new Set(rows.map((r) => r.internship_id)));

    const [eventsByDay, openReviewsRes, openLeavesRes, journalCountRes] = await Promise.all([
      fetchEventsGroupedByDay(pagedDayIds),
      pagedDayIds.length > 0
        ? db
            .from("review_requests")
            .select("id, attendance_day_id, request_type")
            .in("attendance_day_id", pagedDayIds)
            .eq("status", "pending")
        : Promise.resolve({ data: [] }),
      pagedPlacementIds.length > 0 && dateFrom && dateTo
        ? db
            .from("leave_requests")
            .select("id, internship_id, leave_type, start_date, end_date, status")
            .in("internship_id", pagedPlacementIds)
            .neq("status", "rejected")
            .lte("start_date", dateTo)
            .gte("end_date", dateFrom)
        : Promise.resolve({ data: [] }),
      includeJournalCount
        ? (() => {
            let jQuery = db
              .from("attendance_days")
              .select("id, daily_logs!inner(id)", {
                count: "exact",
                head: true
              })
              .in("internship_id", placementIds);
            if (dateFrom) jQuery = jQuery.gte("work_date_wib", dateFrom);
            if (dateTo) jQuery = jQuery.lte("work_date_wib", dateTo);
            return jQuery;
          })()
        : Promise.resolve({ count: 0 })
    ]);

    const openReviewByDay = new Map<string, { id: string; request_type: string }>();
    for (const rv of openReviewsRes.data ?? []) {
      if (!openReviewByDay.has(rv.attendance_day_id)) {
        openReviewByDay.set(rv.attendance_day_id, rv);
      }
    }

    const leavesByPlacement = new Map<
      string,
      Array<{ id: string; leave_type: string; start_date: string; end_date: string; status: string }>
    >();
    for (const lv of openLeavesRes.data ?? []) {
      const list = leavesByPlacement.get(lv.internship_id) ?? [];
      list.push(lv);
      leavesByPlacement.set(lv.internship_id, list);
    }

    const placementMap = new Map(placements!.map((p: { id: string }) => [p.id, p]));
    const items = rows.map((row) => {
      const p = placementMap.get(row.internship_id) as Record<string, unknown> | undefined;
      const matchingLeaves = (leavesByPlacement.get(row.internship_id) ?? []).filter(
        (lv) => lv.start_date <= row.work_date_wib && lv.end_date >= row.work_date_wib
      );
      const pendingLeave = matchingLeaves.find((lv) => lv.status === "pending") ?? null;
      const anyLeave = pendingLeave ?? matchingLeaves[0] ?? null;
      return {
        ...row,
        attendance_events: eventsByDay.get(row.id) ?? [],
        placement: p ?? null,
        open_review: openReviewByDay.get(row.id) ?? null,
        matching_leave: anyLeave
      };
    });

    const total = count ?? 0;
    return apiSuccess({
      items,
      journalSubmittedCount: journalCountRes.count ?? 0,
      pagination: {
        page,
        pageSize: safePageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / safePageSize))
      }
    });
  }

  let dayQuery = db
    .from("attendance_days")
    .select(
      `
      id, internship_id, work_date_wib, daily_status, late_minutes, is_corrected, location_snapshot_id, location_snapshot_name, location_snapshot_lat, location_snapshot_lng, location_snapshot_radius, effective_in_event_id, effective_out_event_id,
      daily_logs(*, log_comments(*, mentor:profiles(full_name)))
    `
    )
    .in("internship_id", placementIds)
    .order("work_date_wib", { ascending: false });

  if (dateFrom) {
    dayQuery = dayQuery.gte("work_date_wib", dateFrom);
  }
  if (dateTo) {
    dayQuery = dayQuery.lte("work_date_wib", dateTo);
  }
  if (statusFilter) {
    dayQuery = dayQuery.eq("daily_status", statusFilter);
  }
  if (locationIdFilter) {
    dayQuery = dayQuery.eq("location_snapshot_id", locationIdFilter);
  }

  const { data: dayRows, error: dErr } = await dayQuery;
  if (dErr) {
    return apiError(500, "ATTENDANCE_DAYS_QUERY_FAILED", dErr.message);
  }

  const allRows = dayRows ?? [];
  const todayWib = toWibDateString(new Date());
  const firstUnit = (placements?.[0] as unknown as { unit?: { count_approved_leave_in_denominator?: boolean } })?.unit;
  const countLeaveInDenom = Boolean(firstUnit?.count_approved_leave_in_denominator);

  const summary = computeAttendanceSummary(
    allRows.map((r) => ({
      workDateWib: r.work_date_wib,
      todayWib,
      dailyStatus: r.daily_status as DailyStatus,
      lateMinutes: r.late_minutes ?? 0
    })),
    countLeaveInDenom
  );

  const startIdx = (page - 1) * pageSize;
  const pagedRows = allRows.slice(startIdx, startIdx + pageSize);
  const eventsByDay = await fetchEventsGroupedByDay(pagedRows.map((r) => r.id));
  const placementMap = new Map(placements!.map((p: { id: string }) => [p.id, p]));

  const items = pagedRows.map((row) => {
    const p = placementMap.get(row.internship_id) as Record<string, unknown> | undefined;
    return {
      ...row,
      attendance_events: eventsByDay.get(row.id) ?? [],
      placement: p ?? null
    };
  });

  return apiSuccess({
    summary,
    items,
    pagination: {
      page,
      pageSize,
      total: allRows.length
    }
  });
}
