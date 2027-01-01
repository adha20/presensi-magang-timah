import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import {
  getFirstWorkDayAfter,
  getReadOnlyStartDate,
} from "@/lib/attendance-rules";
import { getTodayWibIso } from "@/lib/config";
import { formatTanggalPanjang, formatTanggalPendek } from "@/lib/utils";
import type {
  AccountAccessStatus,
  AttendanceDay,
  AttendanceTrendPoint,
  AuditLog,
  DailyLog,
  DailyStatus,
  DatabaseState,
  FieldAssignment,
  HolidayItem,
  Internship,
  JournalComment,
  LeaveRequest,
  LocationItem,
  NotificationItem,
  ReviewRequest,
  ReviewRequestType,
  Unit,
  UserProfile,
  WorkSchedule,
} from "@/types/domain";

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseApiResponse<T>(res: Response): Promise<T> {
  const text = await res.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      parsed?.error?.code ?? "HTTP_ERROR",
      parsed?.error?.message ?? `Permintaan gagal (kode ${res.status}).`
    );
  }
  return parsed as T;
}

function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const configured = (process.env.NEXT_PUBLIC_API_BASE_URL || "").trim().replace(/\/$/, "");
  if (!configured) {
    return path;
  }
  if (typeof window !== "undefined") {
    try {
      const parsed = new URL(configured);
      const isLocalConfig = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
      const browserHost = window.location.hostname;
      if (isLocalConfig && browserHost && browserHost !== "localhost" && browserHost !== "127.0.0.1") {
        parsed.hostname = browserHost;
        return `${parsed.origin}${path}`;
      }
    } catch {
      // Gunakan string konfigurasi apa adanya jika bukan URL standar
    }
  }
  return `${configured}${path}`;
}

let inFlightTokenPromise: Promise<string | null> | null = null;
let cachedBrowserToken: { value: string | null; expiresAtMs: number } | null = null;

export function clearBrowserTokenCache(): void {
  cachedBrowserToken = null;
  inFlightTokenPromise = null;
}

async function resolveBrowserAccessToken(): Promise<string | null> {
  const now = Date.now();
  if (cachedBrowserToken && cachedBrowserToken.expiresAtMs > now) {
    return cachedBrowserToken.value;
  }
  if (inFlightTokenPromise) {
    return inFlightTokenPromise;
  }
  inFlightTokenPromise = (async () => {
    try {
      const supabase = getSupabaseBrowserClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? null;
      cachedBrowserToken = { value: token, expiresAtMs: Date.now() + 2_000 };
      return token;
    } catch {
      return null;
    } finally {
      inFlightTokenPromise = null;
    }
  })();
  return inFlightTokenPromise;
}

async function buildApiHeaders(
  extra?: Record<string, string>,
  explicitAccessToken?: string
): Promise<Record<string, string>> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = explicitAccessToken ?? (await resolveBrowserAccessToken());
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function apiRequest<T>(
  path: string,
  init: { method?: "GET" | "POST" | "PATCH" | "DELETE"; body?: unknown; accessToken?: string } = {}
): Promise<T> {
  const extra: Record<string, string> = {};
  let body: string | undefined;
  if (init.body !== undefined) {
    extra["Content-Type"] = "application/json";
    body = JSON.stringify(init.body);
  }
  const headers = await buildApiHeaders(extra, init.accessToken);
  const res = await fetch(resolveApiUrl(path), {
    method: init.method ?? "GET",
    headers,
    body,
    credentials: "include",
  });
  return parseApiResponse<T>(res);
}

export async function apiFormRequest<T>(
  path: string,
  formData: FormData,
  method: "POST" | "PATCH" = "POST"
): Promise<T> {
  const headers = await buildApiHeaders();
  const res = await fetch(resolveApiUrl(path), {
    method,
    headers,
    body: formData,
    credentials: "include",
  });
  return parseApiResponse<T>(res);
}

export async function apiDownloadResponse(path: string): Promise<Response> {
  const headers = await buildApiHeaders();
  return fetch(resolveApiUrl(path), {
    method: "GET",
    headers,
    credentials: "include",
  });
}

export interface ServerMePayload {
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
  unit: { id: string; code: string; name: string } | null;
}

function toWibHHMM(isoUtc?: string | null): string | null {
  if (!isoUtc) return null;
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(dt);
}

function toWibDateTimeDisplay(isoUtc?: string | null): { date: string; timeWib: string } {
  if (!isoUtc) return { date: getTodayWibIso(), timeWib: "-" };
  const dt = new Date(isoUtc);
  if (Number.isNaN(dt.getTime())) return { date: getTodayWibIso(), timeWib: "-" };
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(dt);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "12";
  const d = parts.find((p) => p.type === "day")?.value ?? "28";
  const timeWib = (toWibHHMM(isoUtc) ?? "00:00").replace(":", ".");
  return { date: `${y}-${m}-${d}`, timeWib };
}

function addDaysIso(baseIso: string, delta: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

function resolveAccessStatus(
  endDate: string,
  todayWib: string,
  schedule: WorkSchedule | undefined,
  holidays: HolidayItem[]
): AccountAccessStatus {
  if (todayWib <= endDate) return "aktif";
  if (!schedule) return "hanya_baca";
  const readOnlyStart = getReadOnlyStartDate(endDate, schedule, holidays);
  if (todayWib >= readOnlyStart) return "hanya_baca";
  const graceDay = getFirstWorkDayAfter(endDate, schedule, holidays);
  if (todayWib <= graceDay) return "kelonggaran";
  return "hanya_baca";
}

export function mapAuditActionLabel(action: string): string {
  const map: Record<string, string> = {
    admin_user_created: "Buat akun",
    admin_user_updated: "Ubah status akun",
    admin_location_created: "Tambah lokasi",
    admin_location_updated: "Ubah lokasi",
    admin_schedules_updated: "Kalender kerja",
    admin_holiday_added: "Tambah hari libur",
    admin_holiday_deleted: "Hapus hari libur",
    admin_internship_created: "Penempatan baru",
    admin_internship_updated: "Edit periode / penempatan",
    admin_mentor_reassigned: "Ganti mentor",
    admin_field_assignment_created: "Tugas lapangan",
    attendance_in_recorded: "Presensi masuk",
    attendance_out_recorded: "Presensi pulang",
    daily_log_saved: "Simpan jurnal",
    daily_log_commented: "Komentar jurnal",
    review_request_submitted: "Ajukan koreksi",
    review_request_decided: "Putus tinjauan",
    leave_request_submitted: "Ajukan izin/sakit",
    leave_request_decided: "Putus izin/sakit",
    evidence_accessed: "Akses bukti",
    attendance_report_exported: "Unduh rekap",
  };
  return map[action] ?? action;
}

export const EMPTY_DB_STATE: DatabaseState = {
  units: [],
  users: [],
  locations: [],
  internships: [],
  fieldAssignments: [],
  schedules: [],
  holidays: [],
  attendanceDays: [],
  dailyLogs: [],
  reviewRequests: [],
  leaveRequests: [],
  auditLogs: [],
  notifications: [],
  trendPoints: [],
  todayWib: getTodayWibIso(),
};

export async function fetchFullDatabaseState(
  me: ServerMePayload,
  accessToken?: string
): Promise<DatabaseState> {
  const todayWib = me.todayWib;
  const thirtyDaysAgo = addDaysIso(todayWib, -30);

  const isAdmin = me.actor.role === "admin";
  const resolvedToken = accessToken ?? (await resolveBrowserAccessToken()) ?? undefined;
  const reqInit = resolvedToken ? { accessToken: resolvedToken } : undefined;

  const [
    unitsRes,
    locationsRes,
    internshipsRes,
    assignmentsRes,
    schedulesRes,
    holidaysRes,
    attendanceRes,
    reviewsRes,
    usersRes,
    auditRes,
    notificationsRes,
  ] = await Promise.all([
    apiRequest<{ items: Array<{ id: string; code: string; name: string }> }>("/api/v1/admin/units", reqInit),
    apiRequest<{
      items: Array<{
        id: string;
        unit_id: string;
        name: string;
        latitude: number;
        longitude: number;
        radius_meters: number;
        is_active: boolean;
      }>;
    }>("/api/v1/admin/locations", reqInit),
    apiRequest<{
      items: Array<{
        id: string;
        intern_id: string;
        mentor_id: string;
        unit_id: string;
        base_location_id: string;
        start_date: string;
        end_date: string;
        intern?: {
          id: string;
          full_name: string;
          intern_code?: string | null;
          email?: string;
          unit_id?: string | null;
          is_active?: boolean;
        } | null;
        mentor?: {
          id: string;
          full_name: string;
          email?: string;
          unit_id?: string | null;
          is_active?: boolean;
        } | null;
      }>;
    }>("/api/v1/admin/internships", reqInit),
    apiRequest<{
      items: Array<{
        id: string;
        internship_id: string;
        location_id: string;
        start_date: string;
        end_date: string;
      }>;
    }>("/api/v1/admin/assignments", reqInit),
    apiRequest<{
      items: Array<{
        unit_id: string;
        day_of_week: number;
        is_working_day: boolean;
        check_in_time: string;
        check_out_time: string;
        late_tolerance_minutes: number;
      }>;
    }>("/api/v1/admin/schedules", reqInit),
    apiRequest<{
      items: Array<{ id: string; unit_id: string; holiday_date: string; description: string }>;
    }>("/api/v1/admin/holidays", reqInit),
    apiRequest<{
      items: Array<{
        id: string;
        internship_id: string;
        work_date_wib: string;
        daily_status: DailyStatus;
        late_minutes: number;
        is_corrected: boolean;
        location_snapshot_id: string | null;
        effective_in_event_id: string | null;
        effective_out_event_id: string | null;
        attendance_events: Array<{
          id: string;
          event_type: "in" | "out";
          server_time_utc: string;
          claimed_time_utc: string | null;
          source: "regular" | "correction";
          accuracy_m: number | null;
          distance_m: number | null;
          is_mock_gps: boolean;
          validation_status: "approved" | "pending_review" | "rejected";
        }>;
        daily_logs: {
          id: string;
          progress_summary: string;
          progress_percent?: number | null;
          obstacles: string | null;
          next_plan: string | null;
          created_at?: string;
          updated_at?: string;
          log_comments?: Array<{
            id: string;
            mentor_id?: string;
            comment_text: string;
            created_at: string;
            mentor?: { full_name?: string } | null;
          }>;
        } | null;
        placement?: {
          intern_id: string;
          base_location_id?: string;
        } | null;
      }>;
    }>(`/api/v1/attendance?dateFrom=${thirtyDaysAgo}&dateTo=${todayWib}&pageSize=500`, reqInit),
    apiRequest<{
      reviewRequests: Array<{
        id: string;
        attendance_day_id: string;
        internship_id: string;
        attendance_event_id: string | null;
        request_type: "in" | "out";
        original_time_utc: string | null;
        proposed_time_utc: string;
        reason_category: string;
        reason_note: string;
        status: "pending" | "approved" | "rejected";
        version: number;
        decision_reason: string | null;
        decided_at: string | null;
        created_at: string;
        attendance_day?: {
          work_date_wib: string;
          location_snapshot_id?: string | null;
          location_snapshot_name: string | null;
          location_snapshot_lat?: number | null;
          location_snapshot_lng?: number | null;
          location_snapshot_radius: number | null;
        } | null;
        attendance_event?: {
          id: string;
          source: "regular" | "correction";
          evidence_id: string | null;
          distance_m: number | null;
          accuracy_m: number | null;
          is_mock_gps: boolean;
          server_time_utc: string;
          claimed_time_utc: string | null;
        } | null;
        reviewer?: { full_name?: string } | null;
        internship?: {
          intern_id?: string;
          mentor_id?: string;
          base_location?: {
            id?: string;
            name?: string;
            latitude?: number | null;
            longitude?: number | null;
            radius_meters?: number | null;
          } | null;
        } | null;
      }>;
      leaveRequests: Array<{
        id: string;
        internship_id: string;
        leave_type: "izin" | "sakit";
        start_date: string;
        end_date: string;
        reason: string;
        attachment_evidence_id: string;
        status: "pending" | "approved" | "rejected";
        version: number;
        decision_reason: string | null;
        decided_at: string | null;
        created_at: string;
        evidence?: { id: string; mime_type: string } | null;
        reviewer?: { full_name?: string } | null;
        internship?: {
          intern_id?: string;
          mentor_id?: string;
          base_location?: { name?: string } | null;
        } | null;
      }>;
    }>("/api/v1/reviews?status=all", reqInit),
    isAdmin
      ? apiRequest<{
          items: Array<{
            id: string;
            full_name: string;
            email: string;
            role: "intern" | "mentor" | "admin";
            unit_id: string | null;
            intern_code: string | null;
            is_active: boolean;
          }>;
        }>("/api/v1/admin/users", reqInit)
      : Promise.resolve({ items: [] }),
    isAdmin
      ? apiRequest<{
          items: Array<{
            id: string;
            actor_id: string | null;
            action: string;
            target_type: string;
            target_id: string;
            created_at: string;
            actor?: { full_name?: string; role?: "intern" | "mentor" | "admin" } | null;
          }>;
        }>("/api/v1/admin/audit-logs?limit=100", reqInit)
      : Promise.resolve({ items: [] }),
    apiRequest<{
      items: Array<{
        id: string;
        role: "intern" | "mentor" | "admin";
        category: string;
        title: string;
        body_safe: string;
        href: string | null;
        is_read: boolean;
        created_at: string;
      }>;
    }>("/api/v1/notifications?limit=40", reqInit).catch(() => ({ items: [] })),
  ]);

  const units: Unit[] = unitsRes.items.map((u) => ({
    id: u.id,
    code: u.code,
    name: u.name,
  }));
  const unitNameMap = new Map(units.map((u) => [u.id, u.name]));

  const holidaySeen = new Set<string>();
  const holidays: HolidayItem[] = [];
  for (const h of holidaysRes.items) {
    const dedupKey = `${h.holiday_date}::${h.description}`;
    if (me.actor.role === "admin" && holidaySeen.has(dedupKey)) {
      continue;
    }
    holidaySeen.add(dedupKey);
    holidays.push({
      id: h.id,
      date: h.holiday_date,
      name: h.description,
      unitId: h.unit_id,
    });
  }

  // Map 7 baris jadwal per unit ke bentuk WorkSchedule UI
  const scheduleByUnit = new Map<string, typeof schedulesRes.items>();
  for (const s of schedulesRes.items) {
    const arr = scheduleByUnit.get(s.unit_id) ?? [];
    arr.push(s);
    scheduleByUnit.set(s.unit_id, arr);
  }
  const schedules: WorkSchedule[] = units.map((u) => {
    const unitRows = scheduleByUnit.get(u.id) ?? [];
    const working = unitRows.filter((r) => r.is_working_day);
    const ref = working[0] ?? unitRows[0];
    return {
      unitId: u.id,
      workDays: working.length > 0 ? working.map((r) => r.day_of_week).sort((a, b) => a - b) : [1, 2, 3, 4, 5],
      checkInTime: (ref?.check_in_time ?? "08:00:00").slice(0, 5),
      checkOutTime: (ref?.check_out_time ?? "17:00:00").slice(0, 5),
      toleranceMinutes: ref?.late_tolerance_minutes ?? 10,
    };
  });

  const locations: LocationItem[] = locationsRes.items.map((l) => ({
    id: l.id,
    name: l.name,
    region: unitNameMap.get(l.unit_id) ?? "Pangkalpinang",
    lat: l.latitude,
    lng: l.longitude,
    radiusMeters: l.radius_meters,
    isActive: l.is_active,
    unitId: l.unit_id,
  }));

  const internships: Internship[] = internshipsRes.items.map((i) => ({
    id: i.id,
    internId: i.intern_id,
    mentorId: i.mentor_id,
    unitId: i.unit_id,
    baseLocationId: i.base_location_id,
    startDate: i.start_date,
    endDate: i.end_date,
    isActive: true,
  }));

  const internshipById = new Map(internships.map((i) => [i.id, i]));
  const internshipByIntern = new Map(internships.map((i) => [i.internId, i]));

  // Gabung users dari /admin/users + actor + join internships
  const userMap = new Map<string, UserProfile>();
  const upsertUser = (u: UserProfile) => {
    if (!userMap.has(u.id)) userMap.set(u.id, u);
  };
  upsertUser({
    id: me.actor.id,
    fullName: me.actor.fullName,
    email: me.actor.email,
    role: me.actor.role,
    unitId: me.actor.unitId ?? units[0]?.id ?? "",
    internCode: me.actor.internCode ?? undefined,
    isActive: me.actor.isActive,
    accessStatus: "aktif",
  });
  for (const row of usersRes.items) {
    const ip = internshipByIntern.get(row.id);
    const sched = schedules.find((s) => s.unitId === (row.unit_id ?? ""));
    const accessStatus: AccountAccessStatus =
      row.role === "intern" && ip
        ? resolveAccessStatus(
            ip.endDate,
            todayWib,
            sched,
            holidays.filter((h) => !h.unitId || h.unitId === ip.unitId)
          )
        : "aktif";
    upsertUser({
      id: row.id,
      fullName: row.full_name,
      email: row.email,
      role: row.role,
      unitId: row.unit_id ?? units[0]?.id ?? "",
      internCode: row.intern_code ?? undefined,
      isActive: row.is_active,
      accessStatus,
    });
  }
  for (const ipRow of internshipsRes.items) {
    const sched = schedules.find((s) => s.unitId === ipRow.unit_id);
    if (ipRow.intern) {
      upsertUser({
        id: ipRow.intern.id,
        fullName: ipRow.intern.full_name,
        email: ipRow.intern.email ?? "",
        role: "intern",
        unitId: ipRow.intern.unit_id ?? ipRow.unit_id,
        internCode: ipRow.intern.intern_code ?? undefined,
        isActive: ipRow.intern.is_active ?? true,
        accessStatus: resolveAccessStatus(
          ipRow.end_date,
          todayWib,
          sched,
          holidays.filter((h) => !h.unitId || h.unitId === ipRow.unit_id)
        ),
      });
    }
    if (ipRow.mentor) {
      upsertUser({
        id: ipRow.mentor.id,
        fullName: ipRow.mentor.full_name,
        email: ipRow.mentor.email ?? "",
        role: "mentor",
        unitId: ipRow.mentor.unit_id ?? ipRow.unit_id,
        isActive: ipRow.mentor.is_active ?? true,
        accessStatus: "aktif",
      });
    }
  }
  const users = Array.from(userMap.values());

  const fieldAssignments: FieldAssignment[] = assignmentsRes.items
    .map((a) => {
      const ip = internshipById.get(a.internship_id);
      if (!ip) return null;
      return {
        id: a.id,
        internshipId: a.internship_id,
        internId: ip.internId,
        locationId: a.location_id,
        startDate: a.start_date,
        endDate: a.end_date,
      };
    })
    .filter((x): x is FieldAssignment => Boolean(x));

  const reviewRequests: ReviewRequest[] = reviewsRes.reviewRequests.map((r) => {
    const ip = internshipById.get(r.internship_id);
    const ev = r.attendance_event;
    let type: ReviewRequestType = r.request_type === "in" ? "koreksi_masuk" : "koreksi_pulang";
    if (ev?.is_mock_gps) {
      type = "mock_gps";
    } else if (ev?.source === "regular") {
      type = "gps_meragukan";
    }
    const typeLabel =
      type === "mock_gps"
        ? "Deteksi mock GPS"
        : type === "gps_meragukan"
        ? `GPS ${r.request_type === "in" ? "masuk" : "pulang"} meragukan`
        : type === "koreksi_masuk"
        ? "Koreksi jam masuk"
        : "Koreksi jam pulang";

    const subDt = toWibDateTimeDisplay(r.created_at);
    const decDt = r.decided_at ? toWibDateTimeDisplay(r.decided_at) : null;

    return {
      id: r.id,
      attendanceDayId: r.attendance_day_id,
      internId: r.internship?.intern_id ?? ip?.internId ?? "",
      mentorId: r.internship?.mentor_id ?? ip?.mentorId ?? me.actor.id,
      date: r.attendance_day?.work_date_wib ?? subDt.date,
      type,
      typeLabel,
      locationName:
        r.attendance_day?.location_snapshot_name ??
        r.internship?.base_location?.name ??
        "Kantor Pusat",
      radiusMeters:
        r.attendance_day?.location_snapshot_radius ??
        r.internship?.base_location?.radius_meters ??
        100,
      lat:
        r.attendance_day?.location_snapshot_lat ??
        r.internship?.base_location?.latitude ??
        undefined,
      lng:
        r.attendance_day?.location_snapshot_lng ??
        r.internship?.base_location?.longitude ??
        undefined,
      submittedAtWib: subDt.timeWib,
      proposedTime: toWibHHMM(r.proposed_time_utc) ?? undefined,
      originalTime: toWibHHMM(r.original_time_utc) ?? undefined,
      gpsAccuracyMeters: ev?.accuracy_m ?? undefined,
      gpsDistanceMeters: ev?.distance_m ?? undefined,
      reasonCategory: r.reason_category,
      reasonNote: r.reason_note,
      hasEvidencePhoto: Boolean(ev?.evidence_id),
      evidenceId: ev?.evidence_id ?? null,
      evidenceLabel: ev?.evidence_id ? `Foto presensi ${r.request_type === "in" ? "masuk" : "pulang"}` : undefined,
      status: r.status,
      version: r.version,
      decisionByName: r.reviewer?.full_name ?? undefined,
      decisionReason: r.decision_reason ?? undefined,
      decisionAtWib: decDt ? `${formatTanggalPanjang(decDt.date)} · ${decDt.timeWib} WIB` : undefined,
    };
  });

  const leaveRequests: LeaveRequest[] = reviewsRes.leaveRequests.map((l) => {
    const ip = internshipById.get(l.internship_id);
    const subDt = toWibDateTimeDisplay(l.created_at);
    const decDt = l.decided_at ? toWibDateTimeDisplay(l.decided_at) : null;
    const isPdf = l.evidence?.mime_type === "application/pdf";
    return {
      id: l.id,
      internshipId: l.internship_id,
      internId: l.internship?.intern_id ?? ip?.internId ?? "",
      mentorId: l.internship?.mentor_id ?? ip?.mentorId ?? me.actor.id,
      leaveType: l.leave_type,
      leaveTypeLabel: l.leave_type === "sakit" ? "Sakit" : "Izin",
      durationLabel:
        l.start_date === l.end_date
          ? `${l.leave_type === "sakit" ? "Sakit" : "Izin"} sehari penuh`
          : `${l.leave_type === "sakit" ? "Sakit" : "Izin"} (${formatTanggalPendek(l.start_date)} – ${formatTanggalPendek(l.end_date)})`,
      startDate: l.start_date,
      endDate: l.end_date,
      submittedAtWib: subDt.timeWib,
      reason: l.reason,
      attachmentName: isPdf ? "Lampiran_surat.pdf" : "Lampiran_bukti.jpg",
      attachmentEvidenceId: l.attachment_evidence_id ?? l.evidence?.id ?? null,
      attachmentMimeType: l.evidence?.mime_type ?? null,
      hasConflict: false,
      status: l.status,
      version: l.version,
      decisionByName: l.reviewer?.full_name ?? undefined,
      decisionReason: l.decision_reason ?? undefined,
      decisionAtWib: decDt ? `${formatTanggalPanjang(decDt.date)} · ${decDt.timeWib} WIB` : undefined,
    };
  });

  const mapEvStatus = (st?: "approved" | "pending_review" | "rejected" | null) => {
    if (st === "approved") return "sah" as const;
    if (st === "pending_review") return "menunggu_tinjauan" as const;
    if (st === "rejected") return "ditolak" as const;
    return null;
  };

  const dailyLogs: DailyLog[] = [];
  const attendanceDays: AttendanceDay[] = attendanceRes.items.map((d) => {
    const ip = internshipById.get(d.internship_id);
    const inEv =
      d.attendance_events.find((e) => e.id === d.effective_in_event_id) ??
      d.attendance_events.filter((e) => e.event_type === "in").slice(-1)[0];
    const outEv =
      d.attendance_events.find((e) => e.id === d.effective_out_event_id) ??
      d.attendance_events.filter((e) => e.event_type === "out").slice(-1)[0];

    const effectiveInTime =
      inEv && inEv.validation_status !== "rejected"
        ? toWibHHMM(
            inEv.source === "correction" && inEv.claimed_time_utc
              ? inEv.claimed_time_utc
              : inEv.server_time_utc
          )
        : null;
    const effectiveOutTime =
      outEv && outEv.validation_status !== "rejected"
        ? toWibHHMM(
            outEv.source === "correction" && outEv.claimed_time_utc
              ? outEv.claimed_time_utc
              : outEv.server_time_utc
          )
        : null;

    if (d.daily_logs) {
      const logDt = toWibDateTimeDisplay(d.daily_logs.updated_at ?? d.daily_logs.created_at);
      const firstLine = d.daily_logs.progress_summary.split(/[.!\n]/)[0]?.trim() ?? "";
      const comments: JournalComment[] = (d.daily_logs.log_comments ?? []).map((c) => {
        const cDt = toWibDateTimeDisplay(c.created_at);
        return {
          id: c.id,
          logId: d.daily_logs!.id,
          authorId: c.mentor_id ?? "",
          authorName: c.mentor?.full_name ?? "Mentor",
          content: c.comment_text,
          createdAtWib: `${formatTanggalPanjang(cDt.date)} · ${cDt.timeWib} WIB`,
        };
      });
      dailyLogs.push({
        id: d.daily_logs.id,
        attendanceDayId: d.id,
        internId: ip?.internId ?? d.placement?.intern_id ?? "",
        date: d.work_date_wib,
        title:
          firstLine.length > 0
            ? firstLine.length > 56
              ? `${firstLine.slice(0, 56)}…`
              : firstLine
            : `Jurnal ${formatTanggalPendek(d.work_date_wib)}`,
        progressSummary: d.daily_logs.progress_summary,
        progressPercent:
          typeof d.daily_logs.progress_percent === "number"
            ? d.daily_logs.progress_percent
            : undefined,
        obstacles: d.daily_logs.obstacles ?? undefined,
        nextPlan: d.daily_logs.next_plan ?? undefined,
        submittedAtWib: logDt.timeWib,
        comments,
      });
    }

    const matchingLeave = leaveRequests.find(
      (lv) =>
        lv.internshipId === d.internship_id &&
        lv.startDate <= d.work_date_wib &&
        lv.endDate >= d.work_date_wib &&
        lv.status !== "rejected"
    );

    const primaryEv = outEv ?? inEv;

    return {
      id: d.id,
      internshipId: d.internship_id,
      internId: ip?.internId ?? d.placement?.intern_id ?? "",
      date: d.work_date_wib,
      locationId: d.location_snapshot_id ?? ip?.baseLocationId ?? "",
      effectiveInTime,
      effectiveOutTime,
      inStatus: mapEvStatus(inEv?.validation_status),
      outStatus: mapEvStatus(outEv?.validation_status),
      isCorrected: d.is_corrected,
      lateMinutes: d.late_minutes ?? 0,
      dailyStatus: d.daily_status,
      hasJournal: Boolean(d.daily_logs),
      journalId: d.daily_logs?.id,
      gpsAccuracyMeters: primaryEv?.accuracy_m ?? undefined,
      gpsDistanceMeters: primaryEv?.distance_m ?? undefined,
      isMockGps: primaryEv?.is_mock_gps ?? false,
      leaveStatus:
        d.daily_status === "izin_disetujui"
          ? "izin"
          : d.daily_status === "sakit_disetujui"
          ? "sakit"
          : matchingLeave?.leaveType ?? null,
      leaveRequestStatus:
        d.daily_status === "izin_disetujui" || d.daily_status === "sakit_disetujui"
          ? "approved"
          : matchingLeave?.status ?? null,
    };
  });

  const auditLogs: AuditLog[] = auditRes.items.map((a) => {
    const dt = toWibDateTimeDisplay(a.created_at);
    return {
      id: a.id,
      timeWib: dt.timeWib,
      date: dt.date,
      actorName: a.actor?.full_name ?? "Sistem",
      actorRole: a.actor?.role ?? "admin",
      action: mapAuditActionLabel(a.action),
      target: `${a.target_type} · ${a.target_id.slice(0, 8)}`,
      result: "berhasil",
    };
  });

  // Bangun 10 titik tren kehadiran hari kerja terakhir dari data riil (lewati akhir pekan & hari libur)
  const holidaySet = new Set(holidays.map((h) => h.date));
  const countByDate = new Map<string, number>();
  for (const d of attendanceDays) {
    if (d.effectiveInTime) {
      countByDate.set(d.date, (countByDate.get(d.date) ?? 0) + 1);
    }
  }
  const workingDates: string[] = [];
  for (let back = 0; back < 31 && workingDates.length < 10; back++) {
    const iso = addDaysIso(todayWib, -back);
    const [y, m, d] = iso.split("-").map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=Min, 6=Sab
    if (dow === 0 || dow === 6 || holidaySet.has(iso)) continue;
    workingDates.push(iso);
  }
  workingDates.reverse();
  const trendPoints: AttendanceTrendPoint[] = workingDates.map((iso) => {
    const [, , d] = iso.split("-").map(Number);
    return {
      dayLabel: String(d),
      date: iso,
      present: countByDate.get(iso) ?? 0,
    };
  });

  const notifications: NotificationItem[] = [];
  if (me.actor.role === "mentor") {
    for (const r of reviewRequests.filter((x) => x.status === "pending")) {
      const u = userMap.get(r.internId);
      notifications.push({
        id: `notif-rev-${r.id}`,
        role: "mentor",
        title: `${r.typeLabel} · ${u?.fullName ?? "Peserta"}`,
        description: `${formatTanggalPendek(r.date)} · ${r.locationName}`,
        href: `/mentor/reviews/${r.id}`,
        isRead: false,
        createdAtLabel: `${r.submittedAtWib} WIB`,
        tone: "warning",
      });
    }
    for (const l of leaveRequests.filter((x) => x.status === "pending")) {
      const u = userMap.get(l.internId);
      notifications.push({
        id: `notif-lv-${l.id}`,
        role: "mentor",
        title: `Pengajuan ${l.leaveType} · ${u?.fullName ?? "Peserta"}`,
        description: `${formatTanggalPendek(l.startDate)}`,
        href: `/mentor/leaves/${l.id}`,
        isRead: false,
        createdAtLabel: `${l.submittedAtWib} WIB`,
        tone: "teal",
      });
    }
  } else if (me.actor.role === "admin") {
    const pendingTotal =
      reviewRequests.filter((x) => x.status === "pending").length +
      leaveRequests.filter((x) => x.status === "pending").length;
    if (pendingTotal > 0) {
      notifications.push({
        id: "notif-admin-open",
        role: "admin",
        title: `${pendingTotal} pengajuan menunggu tinjauan mentor`,
        description: "Lihat antrean terbuka lintas mentor unit Anda.",
        href: "/admin/reports/requests",
        isRead: false,
        createdAtLabel: `${me.currentTimeWib.slice(0, 5).replace(":", ".")} WIB`,
        tone: "info",
      });
    }
  }

  const serverNotifications: NotificationItem[] = notificationsRes.items
    .filter((n) => n.role === "admin" || n.role === "mentor")
    .map((n) => {
      const notifRole: "admin" | "mentor" = n.role === "admin" ? "admin" : "mentor";
      const dt = toWibDateTimeDisplay(n.created_at);
      const tone: NotificationItem["tone"] = n.category.includes("leave")
        ? "teal"
        : n.category.includes("review") || n.category.includes("reminder")
        ? "warning"
        : "info";
      return {
        id: n.id,
        role: notifRole,
        title: n.title,
        description: n.body_safe,
        href: n.href ?? (notifRole === "admin" ? "/admin/reports/requests" : "/mentor/reviews"),
        isRead: Boolean(n.is_read),
        createdAtLabel: `${dt.timeWib} WIB`,
        tone,
      };
    });

  return {
    units,
    users,
    locations,
    internships,
    fieldAssignments,
    schedules,
    holidays,
    attendanceDays,
    dailyLogs,
    reviewRequests,
    leaveRequests,
    auditLogs,
    notifications: serverNotifications.length > 0 ? serverNotifications : notifications,
    trendPoints,
    todayWib,
  };
}
