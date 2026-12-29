/**
 * Utilitas zona waktu Asia/Jakarta (WIB, UTC+7), kalender hari kerja,
 * aturan masa kelonggaran & pembekuan (+1 hari kerja 23.59 WIB),
 * batas koreksi (<= 3 hari kerja 23.59 WIB), dan rumus keterlambatan.
 */

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface UnitScheduleDay {
  day_of_week: number; // 1 = Senin .. 7 = Minggu (ISO)
  is_working_day: boolean;
  check_in_time: string; // "HH:MM:SS"
  check_out_time: string; // "HH:MM:SS"
  late_tolerance_minutes: number;
}

export type AccountAccessMode =
  | "not_started"
  | "active"
  | "grace_period"
  | "frozen_view_only";

/** Mengubah Date UTC menjadi representasi YYYY-MM-DD pada zona WIB. */
export function toWibDateString(date: Date): string {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const d = String(shifted.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Mengubah Date UTC menjadi format jam WIB HH:MM:SS. */
export function toWibTimeString(date: Date): string {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  const ss = String(shifted.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

/** Mengambil jumlah detik sejak 00:00:00 WIB dari timestamp UTC. */
export function getWibSecondsOfDay(date: Date): number {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return (
    shifted.getUTCHours() * 3600 +
    shifted.getUTCMinutes() * 60 +
    shifted.getUTCSeconds()
  );
}

/** Mengubah string "HH:MM" atau "HH:MM:SS" ke detik sejak tengah malam. */
export function parseTimeToSeconds(timeStr: string): number {
  const parts = timeStr.trim().split(":").map(Number);
  const hh = parts[0] ?? 0;
  const mm = parts[1] ?? 0;
  const ss = parts[2] ?? 0;
  return hh * 3600 + mm * 60 + ss;
}

/** Mengubah YYYY-MM-DD + HH:MM[:SS] WIB ke objek Date UTC. */
export function wibDateTimeToUtc(dateStr: string, timeStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm = 0, ss = 0] = timeStr.split(":").map(Number);
  const utcMs = Date.UTC(y, m - 1, d, hh, mm, ss) - WIB_OFFSET_MS;
  return new Date(utcMs);
}

/** Menggeser tanggal YYYY-MM-DD sebanyak N hari kalender. */
export function addCalendarDays(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/** Mengembalikan ISO day of week (1 = Senin .. 7 = Minggu) untuk tanggal YYYY-MM-DD. */
export function getIsoDayOfWeek(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const raw = dt.getUTCDay(); // 0 = Minggu .. 6 = Sabtu
  return raw === 0 ? 7 : raw;
}

/** Mengecek apakah suatu tanggal YYYY-MM-DD termasuk hari kerja unit (bukan libur). */
export function isUnitWorkingDay(
  dateStr: string,
  schedules: UnitScheduleDay[],
  holidayDates: Set<string>
): boolean {
  if (holidayDates.has(dateStr)) {
    return false;
  }
  const dow = getIsoDayOfWeek(dateStr);
  const match = schedules.find((s) => s.day_of_week === dow);
  if (!match) {
    // Default Senin-Jumat aktif bila unit belum punya baris minggu lengkap
    return dow >= 1 && dow <= 5;
  }
  return match.is_working_day;
}

/** Mengambil tanggal kerja ke-N sesudah anchorDate (melewati akhir pekan & hari libur unit). */
export function addWorkingDays(
  anchorDate: string,
  workingDaysCount: number,
  schedules: UnitScheduleDay[],
  holidayDates: Set<string>
): string {
  let cursor = anchorDate;
  let remaining = workingDaysCount;
  // Guard loop agar tidak pernah tak berujung jika seluruh hari dimatikan
  for (let steps = 0; steps < 365 && remaining > 0; steps += 1) {
    cursor = addCalendarDays(cursor, 1);
    if (isUnitWorkingDay(cursor, schedules, holidayDates)) {
      remaining -= 1;
    }
  }
  return cursor;
}

/**
 * Menentukan mode akses peserta terhadap penempatan:
 * - not_started: sekarang WIB < start_date
 * - active: start_date <= todayWib <= end_date
 * - grace_period: melewati end_date namun <= (end_date + 1 hari kerja) pukul 23:59:59 WIB
 * - frozen_view_only: melewati +1 hari kerja 23:59:59 WIB -> hanya baca
 */
export function resolveAccountAccessMode(params: {
  nowUtc: Date;
  startDate: string;
  endDate: string;
  schedules: UnitScheduleDay[];
  holidayDates: Set<string>;
}): { mode: AccountAccessMode; graceUntilWib: string; freezesAtUtc: Date } {
  const { nowUtc, startDate, endDate, schedules, holidayDates } = params;
  const todayWib = toWibDateString(nowUtc);
  const graceDateWib = addWorkingDays(endDate, 1, schedules, holidayDates);
  const freezesAtUtc = wibDateTimeToUtc(graceDateWib, "23:59:59");

  if (todayWib < startDate) {
    return { mode: "not_started", graceUntilWib: `${graceDateWib} 23:59 WIB`, freezesAtUtc };
  }
  if (todayWib <= endDate) {
    return { mode: "active", graceUntilWib: `${graceDateWib} 23:59 WIB`, freezesAtUtc };
  }
  if (nowUtc.getTime() <= freezesAtUtc.getTime()) {
    return { mode: "grace_period", graceUntilWib: `${graceDateWib} 23:59 WIB`, freezesAtUtc };
  }
  return { mode: "frozen_view_only", graceUntilWib: `${graceDateWib} 23:59 WIB`, freezesAtUtc };
}

/**
 * Mengecek batas koreksi: paling lambat pukul 23:59:59 WIB pada hari kerja ke-3
 * setelah workDate, serta tetap berhenti bila akun sudah membeku (+1 hari kerja pasca end_date).
 */
export function canSubmitCorrectionForDate(params: {
  nowUtc: Date;
  workDate: string;
  internshipStartDate: string;
  internshipEndDate: string;
  schedules: UnitScheduleDay[];
  holidayDates: Set<string>;
}): { allowed: boolean; reason?: string; deadlineWib: string } {
  const {
    nowUtc,
    workDate,
    internshipStartDate,
    internshipEndDate,
    schedules,
    holidayDates
  } = params;

  const access = resolveAccountAccessMode({
    nowUtc,
    startDate: internshipStartDate,
    endDate: internshipEndDate,
    schedules,
    holidayDates
  });

  const deadlineDate = addWorkingDays(workDate, 3, schedules, holidayDates);
  const deadlineUtc = wibDateTimeToUtc(deadlineDate, "23:59:59");
  const deadlineWib = `${deadlineDate} 23:59 WIB`;

  if (access.mode === "frozen_view_only") {
    return {
      allowed: false,
      reason: "Akun telah membeku (View-Only) setelah masa kelonggaran berakhir.",
      deadlineWib
    };
  }
  if (access.mode === "not_started" || workDate < internshipStartDate || workDate > internshipEndDate) {
    return {
      allowed: false,
      reason: "Tanggal yang dipilih berada di luar periode magang aktif.",
      deadlineWib
    };
  }
  if (workDate > toWibDateString(nowUtc)) {
    return {
      allowed: false,
      reason: "Tidak dapat mengajukan koreksi untuk tanggal yang belum berjalan.",
      deadlineWib
    };
  }
  if (nowUtc.getTime() > deadlineUtc.getTime()) {
    return {
      allowed: false,
      reason: `Melewati batas pengajuan koreksi 3 hari kerja (${deadlineWib}).`,
      deadlineWib
    };
  }
  return { allowed: true, deadlineWib };
}

/**
 * Rumus keterlambatan:
 * L = ceil(max(0, Tm - Tj - Tt) / 60)
 */
export function calculateLatenessMinutes(params: {
  checkInUtc: Date;
  scheduleInTime: string;
  toleranceMinutes: number;
}): number {
  const tmSeconds = getWibSecondsOfDay(params.checkInUtc);
  const tjSeconds = parseTimeToSeconds(params.scheduleInTime);
  const ttSeconds = Math.max(0, params.toleranceMinutes) * 60;
  const excess = tmSeconds - tjSeconds - ttSeconds;
  if (excess <= 0) {
    return 0;
  }
  return Math.ceil(excess / 60);
}
