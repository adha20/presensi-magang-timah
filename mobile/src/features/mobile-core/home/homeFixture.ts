import type { AttendanceListResponse, MeTodayResponse } from "@/types/api";

export const scenarios = {
  before: "Belum Masuk",
  checkedIn: "Sudah Masuk",
  review: "Masuk Sedang Ditinjau Mentor",
  overdue: "Jurnal Belum Diunggah",
  uploaded: "Jurnal Diunggah",
  uploadedSuccess: "Jurnal Diunggah dengan Notifikasi Berhasil",
  finished: "Lengkap Sore",
  holiday: "Hari Libur",
  upcoming: "Belum Mulai Magang",
  grace: "Masa Kelonggaran"
} as const;

export type Scenario = keyof typeof scenarios;

export function homeFixture(mode: Scenario): { data: MeTodayResponse; attendance: AttendanceListResponse } {
  if (!__DEV__) throw new Error("Home State Preview hanya untuk pengembangan.");
  const grace = mode === "grace";
  const closed = grace || mode === "holiday" || mode === "upcoming";
  const entered = !closed && mode !== "before";
  const pending = mode === "review";
  const finished = mode === "finished";
  const uploaded = finished || mode === "uploaded" || mode === "uploadedSuccess";
  const minute = finished ? 35 : uploaded ? 30 : 20;
  const hour = uploaded ? 16 : !entered ? 7 : mode === "overdue" ? 17 : 15;
  const date = "2026-12-22";
  const dayId = "preview-day";
  const location = "Kantor Pusat, Pangkalpinang";
  const dailyStatus = closed ? "tidak_terjadwal" : finished ? "lengkap" : !entered ? "belum_tercatat" : pending ? "menunggu_tinjauan" : "sudah_masuk";
  const data: MeTodayResponse = {
    serverTimeUtc: new Date(Date.UTC(2026, 11, 22, hour - 7, minute)).toISOString(),
    todayWib: date,
    currentTimeWib: String(hour).padStart(2, "0") + ":" + minute + ":00",
    actor: {
      id: "preview-intern", fullName: "Nara Putri", email: "intern@example.invalid",
      role: "intern", unitId: null, internCode: null, isActive: true
    },
    internship: {
      id: "preview-internship", startDate: mode === "upcoming" ? "2026-12-23" : "2026-12-01", endDate: grace ? "2026-12-21" : "2026-12-31",
      accessMode: grace ? "grace_period" : mode === "upcoming" ? "not_started" : "active",
      graceUntilWib: grace ? "2026-12-22 23:59 WIB" : "2027-01-04 23:59 WIB",
      mentor: { id: "preview-mentor", full_name: "Arif Pratama", email: "mentor@example.invalid" }
    },
    schedule: {
      isHoliday: mode === "holiday", isWorkingDay: mode !== "holiday", checkInTime: "07:30:00",
      checkOutTime: "16:30:00", lateToleranceMinutes: 0
    },
    location: {
      id: "preview-site", name: location, latitude: -2.13, longitude: 106.11,
      radiusMeters: 100, maxAccuracyMeters: 50, isActive: true, isFieldAssignment: false
    },
    today: {
      id: entered ? dayId : null, dailyStatus, lateMinutes: 0, hasCheckedIn: entered,
      hasJournal: uploaded, hasCheckedOut: finished
    },
    primaryAction: closed ? "unavailable" : finished ? "completed" : uploaded ? "check_out" : entered ? "fill_journal" : "check_in",
    unavailableReason: grace ? "Masa kelonggaran terbuka hingga 2026-12-22 23:59 WIB."
      : mode === "holiday" ? "Hari ini adalah hari libur unit yang ditetapkan Admin."
      : mode === "upcoming" ? "Periode magang Anda dimulai pada 2026-12-23." : null,
    openRequestsCount: pending ? 1 : 0
  };
  const attendance: AttendanceListResponse = {
    summary: { scheduledPastDays: 0, completeDays: 0, completenessPercent: null },
    items: entered ? [{
      id: dayId, work_date_wib: date, daily_status: dailyStatus, late_minutes: 0,
      is_corrected: false, location_snapshot_name: location, daily_logs: uploaded ? {
        id: "preview-log", progress_summary: "Jurnal simulasi", progress_percent: 100,
        obstacles: null, next_plan: null
      } : null,
      effective_in_event_id: pending ? null : "preview-entry", effective_out_event_id: finished ? "preview-exit" : null,
      attendance_events: [{
        id: "preview-entry", event_type: "in", server_time_utc: date + "T00:27:00.000Z",
        claimed_time_utc: null, source: "regular", accuracy_m: 10, distance_m: pending ? 98 : 12,
        is_mock_gps: false, validation_status: pending ? "pending_review" : "approved",
        validation_reason: null, evidence_id: null
      }]
    }] : []
  };
  if (finished) {
    const events = attendance.items[0].attendance_events;
    events.push({ ...events[0], id: "preview-exit", event_type: "out",
      server_time_utc: date + "T09:32:00.000Z" });
  }
  return { data, attendance };
}
