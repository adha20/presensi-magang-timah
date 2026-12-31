export type AccountAccessMode =
  | "not_started"
  | "active"
  | "grace_period"
  | "frozen_view_only";

export type DailyStatus =
  | "tidak_terjadwal"
  | "menunggu_tinjauan"
  | "izin_disetujui"
  | "sakit_disetujui"
  | "lengkap"
  | "perlu_perbaikan"
  | "sudah_masuk"
  | "belum_lengkap"
  | "belum_tercatat";

export type PrimaryAction =
  | "check_in"
  | "fill_journal"
  | "check_out"
  | "completed"
  | "unavailable";

export interface MeTodayResponse {
  serverTimeUtc: string;
  todayWib: string;
  currentTimeWib: string;
  actor: {
    id: string;
    email: string;
    fullName: string;
    role: "intern" | "mentor" | "admin";
    unitId: string | null;
    internCode: string | null;
    isActive: boolean;
  };
  internship: {
    id: string;
    startDate: string;
    endDate: string;
    accessMode: AccountAccessMode;
    graceUntilWib: string;
    mentor: {
      id: string;
      full_name: string;
      email: string;
    } | null;
  };
  schedule: {
    isHoliday: boolean;
    isWorkingDay: boolean;
    checkInTime: string;
    checkOutTime: string;
    lateToleranceMinutes: number;
  };
  location: {
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    maxAccuracyMeters: number;
    isActive: boolean;
    isFieldAssignment: boolean;
  } | null;
  today: {
    id: string | null;
    dailyStatus: DailyStatus;
    lateMinutes: number;
    hasCheckedIn: boolean;
    hasJournal: boolean;
    hasCheckedOut: boolean;
    effectiveInEventId?: string | null;
    effectiveOutEventId?: string | null;
    events?: AttendanceEventRow[];
  };
  primaryAction: PrimaryAction;
  unavailableReason: string | null;
  openRequestsCount: number;
}

export interface AttendanceSubmitResponse {
  attendanceDayId: string;
  eventId: string;
  eventType: "in" | "out";
  validationStatus: "approved" | "pending_review" | "rejected";
  reasonCode: string;
  message: string;
  serverTimeUtc: string;
  timeWib: string;
  distanceMeters: number;
  dailyStatus: DailyStatus;
  lateMinutes: number;
}

export interface AttendanceEventRow {
  id: string;
  event_type: "in" | "out";
  server_time_utc: string;
  claimed_time_utc: string | null;
  source: "regular" | "correction";
  accuracy_m: number | null;
  distance_m: number | null;
  is_mock_gps: boolean;
  validation_status: "approved" | "pending_review" | "rejected";
  validation_reason: string | null;
  evidence_id: string | null;
}

export interface LogCommentRow {
  id: string;
  comment_text: string;
  created_at: string;
  mentor?: { full_name?: string } | null;
}

export interface AttendanceDayItem {
  id: string;
  work_date_wib: string;
  daily_status: DailyStatus;
  late_minutes: number;
  is_corrected: boolean;
  location_snapshot_name: string | null;
  effective_in_event_id: string | null;
  effective_out_event_id: string | null;
  attendance_events: AttendanceEventRow[];
  daily_logs: {
    id: string;
    progress_summary: string;
    progress_percent?: number | null;
    obstacles: string | null;
    next_plan: string | null;
    log_comments?: LogCommentRow[];
  } | null;
}

export interface AttendanceListResponse {
  summary: {
    scheduledPastDays: number;
    completeDays: number;
    completenessPercent: number | null;
  };
  items: AttendanceDayItem[];
}

export interface CorrectionRequestItem {
  id: string;
  request_type: "in" | "out";
  original_time_utc: string | null;
  proposed_time_utc: string;
  reason_category: string;
  reason_note: string;
  status: "pending" | "approved" | "rejected";
  decision_reason: string | null;
  parent_request_id: string | null;
  created_at: string;
  attendance_day?: {
    work_date_wib: string;
    daily_status: DailyStatus;
  } | null;
  reviewer?: { full_name?: string } | null;
}

export interface LeaveRequestItem {
  id: string;
  leave_type: "izin" | "sakit";
  start_date: string;
  end_date: string;
  reason: string;
  attachment_evidence_id: string;
  status: "pending" | "approved" | "rejected";
  decision_reason: string | null;
  created_at: string;
  reviewer?: { full_name?: string } | null;
}
