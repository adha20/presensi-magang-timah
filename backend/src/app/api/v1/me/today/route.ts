import { NextRequest } from "next/server";
import { requireActor, getInternPlacementContext } from "@/lib/server/auth-guard";
import { apiSuccess, apiError } from "@/lib/server/http";
import { getSupabaseAdmin } from "@/lib/server/supabase-admin";
import { toWibDateString, toWibTimeString } from "@/lib/domain/time-wib";
import {
  fetchEventsGroupedByDay,
  resolveLocationForDate,
  resolveScheduleForDate
} from "@/lib/server/attendance-service";

export async function GET(request: NextRequest) {
  const auth = await requireActor(request, { allowedRoles: ["intern"] });
  if ("response" in auth) {
    return auth.response;
  }
  const { actor } = auth;
  const nowUtc = new Date();
  const todayWib = toWibDateString(nowUtc);

  const { ctx } = await getInternPlacementContext(actor.id, nowUtc);
  if (!ctx) {
    return apiError(
      422,
      "PLACEMENT_NOT_FOUND",
      "Anda belum memiliki penempatan magang aktif. Hubungi Admin."
    );
  }

  const db = getSupabaseAdmin();
  const sched = resolveScheduleForDate(ctx, todayWib);

  const [location, { data: mentor }, { data: dayRow, error: dayErr }, { data: openReviews }, { data: openLeaves }] =
    await Promise.all([
      resolveLocationForDate(ctx, todayWib),
      db.from("profiles").select("id, full_name, email").eq("id", ctx.mentorId).maybeSingle(),
      db
        .from("attendance_days")
        .select("*, daily_logs(*)")
        .eq("internship_id", ctx.id)
        .eq("work_date_wib", todayWib)
        .maybeSingle(),
      db
        .from("review_requests")
        .select("id, request_type, status, attendance_day_id")
        .eq("internship_id", ctx.id)
        .eq("status", "pending"),
      db
        .from("leave_requests")
        .select("id, leave_type, start_date, end_date, status")
        .eq("internship_id", ctx.id)
        .eq("status", "pending")
    ]);

  if (dayErr) {
    return apiError(500, "TODAY_QUERY_FAILED", dayErr.message);
  }

  const eventsMap = dayRow ? await fetchEventsGroupedByDay([dayRow.id]) : new Map();
  const events = (dayRow ? eventsMap.get(dayRow.id) ?? [] : []) as Array<{
    id: string;
    event_type: "in" | "out";
    validation_status: "approved" | "pending_review" | "rejected";
    server_time_utc: string;
    claimed_time_utc: string | null;
  }>;

  const hasIn = events.some(
    (e) => e.event_type === "in" && e.validation_status !== "rejected"
  );
  const hasOut = events.some(
    (e) => e.event_type === "out" && e.validation_status !== "rejected"
  );
  const hasJournal = Boolean(dayRow?.daily_logs);

  // Tentukan tombol utama Beranda secara urut: Presensi masuk -> Isi jurnal harian -> Presensi pulang
  let primaryAction:
    | "check_in"
    | "fill_journal"
    | "check_out"
    | "completed"
    | "unavailable" = "unavailable";
  let unavailableReason: string | null = null;

  if (ctx.accessMode === "frozen_view_only") {
    unavailableReason =
      "Akun dalam mode hanya baca (View-Only) karena masa kelonggaran magang telah berakhir.";
  } else if (ctx.accessMode === "not_started") {
    unavailableReason = `Periode magang Anda dimulai pada ${ctx.startDate}.`;
  } else if (ctx.accessMode === "grace_period") {
    unavailableReason = `Periode magang berakhir pada ${ctx.endDate}. Presensi masuk baru ditutup; masa kelonggaran terbuka hingga ${ctx.graceUntilWib}.`;
  } else if (!sched.isWorkingDay) {
    unavailableReason = sched.isHoliday
      ? "Hari ini adalah hari libur unit yang ditetapkan Admin."
      : "Hari ini bukan hari kerja terjadwal.";
  } else if (!hasIn) {
    primaryAction = "check_in";
  } else if (!hasJournal) {
    primaryAction = "fill_journal";
  } else if (!hasOut) {
    primaryAction = "check_out";
  } else {
    primaryAction = "completed";
  }

  return apiSuccess({
    serverTimeUtc: nowUtc.toISOString(),
    todayWib,
    currentTimeWib: toWibTimeString(nowUtc),
    actor,
    internship: {
      id: ctx.id,
      startDate: ctx.startDate,
      endDate: ctx.endDate,
      accessMode: ctx.accessMode,
      graceUntilWib: ctx.graceUntilWib,
      mentor
    },
    schedule: sched,
    location,
    today: dayRow
      ? {
          id: dayRow.id,
          dailyStatus: dayRow.daily_status,
          lateMinutes: dayRow.late_minutes,
          hasCheckedIn: hasIn,
          hasJournal,
          hasCheckedOut: hasOut,
          effectiveInEventId: dayRow.effective_in_event_id ?? null,
          effectiveOutEventId: dayRow.effective_out_event_id ?? null,
          events
        }
      : {
          id: null,
          dailyStatus: sched.isWorkingDay && ctx.accessMode === "active" ? "belum_tercatat" : "tidak_terjadwal",
          lateMinutes: 0,
          hasCheckedIn: false,
          hasJournal: false,
          hasCheckedOut: false,
          effectiveInEventId: null,
          effectiveOutEventId: null,
          events: []
        },
    primaryAction,
    unavailableReason,
    openRequestsCount: (openReviews?.length ?? 0) + (openLeaves?.length ?? 0)
  });
}
