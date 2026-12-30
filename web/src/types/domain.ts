export type UserRole = "admin" | "mentor" | "intern";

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

export type AccountAccessStatus = "aktif" | "kelonggaran" | "hanya_baca";

export type RequestStatus = "pending" | "approved" | "rejected";

export type ReviewRequestType =
  | "gps_meragukan"
  | "koreksi_masuk"
  | "koreksi_pulang"
  | "mock_gps";

export type LeaveType = "sakit" | "izin";

export interface Unit {
  id: string;
  name: string;
  code: string;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  unitId: string;
  internCode?: string;
  isActive: boolean;
  accessStatus: AccountAccessStatus;
  /** Password simulasi untuk mock login */
  demoPassword?: string;
}

export interface LocationItem {
  id: string;
  name: string;
  region: string;
  lat: number;
  lng: number;
  radiusMeters: number;
  isActive: boolean;
  unitId: string;
}

export interface Internship {
  id: string;
  internId: string;
  mentorId: string;
  unitId: string;
  baseLocationId: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  isActive: boolean;
}

export interface FieldAssignment {
  id: string;
  internshipId: string;
  internId: string;
  locationId: string;
  startDate: string;
  endDate: string;
  note?: string;
}

export interface WorkSchedule {
  unitId: string;
  workDays: number[]; // 1 = Sen ... 7 = Min
  checkInTime: string; // HH:mm
  checkOutTime: string; // HH:mm
  toleranceMinutes: number;
}

export interface HolidayItem {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  unitId?: string;
}

export interface JournalComment {
  id: string;
  logId: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAtWib: string; // e.g. "23 Desember 2026 · 16.23 WIB"
}

export interface DailyLog {
  id: string;
  attendanceDayId: string;
  internId: string;
  date: string;
  title: string;
  progressSummary: string;
  progressPercent?: number;
  obstacles?: string;
  nextPlan?: string;
  submittedAtWib: string; // e.g. "15.21"
  comments: JournalComment[];
}

export interface AttendanceDay {
  id: string;
  internshipId: string;
  internId: string;
  date: string; // YYYY-MM-DD
  locationId: string;
  effectiveInTime: string | null; // HH:mm
  effectiveOutTime: string | null; // HH:mm
  originalInTime?: string | null;
  originalOutTime?: string | null;
  inStatus?: "sah" | "menunggu_tinjauan" | "ditolak" | null;
  outStatus?: "sah" | "menunggu_tinjauan" | "ditolak" | null;
  isCorrected: boolean;
  lateMinutes: number;
  dailyStatus: DailyStatus;
  hasJournal: boolean;
  journalId?: string;
  gpsAccuracyMeters?: number;
  gpsDistanceMeters?: number;
  isMockGps?: boolean;
  leaveStatus?: LeaveType | null;
  leaveRequestStatus?: RequestStatus | null;
}

export interface ReviewRequest {
  id: string;
  attendanceDayId: string;
  internId: string;
  mentorId: string;
  date: string;
  type: ReviewRequestType;
  typeLabel: string;
  locationName: string;
  radiusMeters: number;
  lat?: number;
  lng?: number;
  submittedAtWib: string; // "16.06"
  proposedTime?: string; // "07.55"
  originalTime?: string; // "08.20"
  gpsAccuracyMeters?: number;
  gpsDistanceMeters?: number;
  reasonCategory?: string;
  reasonNote: string;
  hasEvidencePhoto: boolean;
  evidenceId?: string | null;
  evidenceLabel?: string;
  status: RequestStatus;
  version: number;
  decisionByName?: string;
  decisionReason?: string;
  decisionAtWib?: string;
}

export interface LeaveRequest {
  id: string;
  internshipId: string;
  internId: string;
  mentorId: string;
  leaveType: LeaveType;
  leaveTypeLabel: string; // "Sakit" | "Izin"
  durationLabel: string; // "Sakit sehari penuh"
  startDate: string;
  endDate: string;
  submittedAtWib: string; // "07.36"
  reason: string;
  attachmentName: string;
  attachmentEvidenceId?: string | null;
  attachmentMimeType?: string | null;
  hasConflict: boolean;
  status: RequestStatus;
  version: number;
  decisionByName?: string;
  decisionReason?: string;
  decisionAtWib?: string;
}

export interface AuditLog {
  id: string;
  timeWib: string; // "16.11"
  date: string; // "2026-12-23"
  actorName: string;
  actorRole: UserRole;
  action: string;
  target: string;
  result: "berhasil" | "ditolak";
  metadata?: string;
}

export interface NotificationItem {
  id: string;
  role: "admin" | "mentor";
  title: string;
  description: string;
  href: string;
  isRead: boolean;
  createdAtLabel: string;
  tone: "warning" | "info" | "teal";
}

export interface AttendanceTrendPoint {
  dayLabel: string;
  date: string;
  present: number;
}

export interface AttendanceFilter {
  date: string;
  unitId?: string; // "all" | unitId
  mentorId?: string; // "all" | mentorId
  locationId?: string; // "all" | locationId
  status?: string; // "all" | DailyStatus | "hadir" | "izin_sakit" | "terlambat"
  search?: string;
}

export interface SessionState {
  user: UserProfile;
  loggedInAt: string;
}

export interface AttendanceRowDTO {
  day: AttendanceDay;
  intern: UserProfile;
  unit: Unit;
  mentor: UserProfile;
  location: LocationItem;
  internship: Internship;
  journal?: DailyLog;
  openReview?: ReviewRequest;
  openLeave?: LeaveRequest;
}

export interface DatabaseState {
  units: Unit[];
  users: UserProfile[];
  locations: LocationItem[];
  internships: Internship[];
  fieldAssignments: FieldAssignment[];
  schedules: WorkSchedule[];
  holidays: HolidayItem[];
  attendanceDays: AttendanceDay[];
  dailyLogs: DailyLog[];
  reviewRequests: ReviewRequest[];
  leaveRequests: LeaveRequest[];
  auditLogs: AuditLog[];
  notifications: NotificationItem[];
  trendPoints: AttendanceTrendPoint[];
  todayWib?: string;
}

