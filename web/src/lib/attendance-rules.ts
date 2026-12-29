import {
  type DailyStatus,
  type HolidayItem,
  type WorkSchedule,
} from "@/types/domain";

export const FRIDAY_SCHEDULE_OVERRIDE = {
  checkInTime: "08:00",
  checkOutTime: "17:00",
} as const;

/**
 * Mengembalikan jadwal efektif untuk tanggal tertentu.
 * Khusus hari Jumat berlaku jam masuk 08.00 WIB dan pulang 17.00 WIB.
 */
export function getEffectiveScheduleForDate(
  isoDate: string,
  schedule: Pick<WorkSchedule, "checkInTime" | "checkOutTime" | "toleranceMinutes">
): Pick<WorkSchedule, "checkInTime" | "checkOutTime" | "toleranceMinutes"> {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return schedule;
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 5 = Jumat
  if (day === 5) {
    return {
      ...schedule,
      checkInTime: FRIDAY_SCHEDULE_OVERRIDE.checkInTime,
      checkOutTime: FRIDAY_SCHEDULE_OVERRIDE.checkOutTime,
    };
  }
  return schedule;
}

/**
 * Menghitung menit keterlambatan sesuai PROJECT_CONTEXT.md §7:
 * max(0, ceil((jam_masuk_efektif - (jam_masuk_jadwal + toleransi)) / 60 detik))
 * Jika isoDate diberikan dan jatuh pada hari Jumat, otomatis memakai jam masuk 08.00 WIB.
 */
export function calculateLateMinutes(
  effectiveInTime: string | null | undefined,
  schedule: Pick<WorkSchedule, "checkInTime" | "toleranceMinutes">,
  isoDate?: string
): number {
  if (!effectiveInTime) return 0;
  const effectiveCheckIn = isoDate
    ? getEffectiveScheduleForDate(isoDate, {
        ...schedule,
        checkOutTime: "17:00",
      }).checkInTime
    : schedule.checkInTime;
  const [inH, inM] = effectiveInTime.split(":").map(Number);
  const [schH, schM] = effectiveCheckIn.split(":").map(Number);
  if ([inH, inM, schH, schM].some((n) => Number.isNaN(n))) return 0;

  const effectiveSec = inH * 3600 + inM * 60;
  const limitSec = schH * 3600 + schM * 60 + schedule.toleranceMinutes * 60;
  const diffSec = effectiveSec - limitSec;
  if (diffSec <= 0) return 0;
  return Math.ceil(diffSec / 60);
}

/**
 * Menghitung batas waktu tepat waktu (jam masuk jadwal + toleransi).
 */
export function getOnTimeLimitHHMM(
  checkInTime: string,
  toleranceMinutes: number
): string {
  const [h, m] = checkInTime.split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return checkInTime;
  const total = h * 60 + m + toleranceMinutes;
  const lh = Math.floor(total / 60) % 24;
  const lm = total % 60;
  return `${String(lh).padStart(2, "0")}.${String(lm).padStart(2, "0")}`;
}

/**
 * Mengecek apakah dua rentang tanggal inklusif saling bertabrakan.
 */
export function isDateRangeOverlapping(
  startA: string,
  endA: string,
  startB: string,
  endB: string
): boolean {
  return startA <= endB && startB <= endA;
}

/**
 * Mengecek apakah tanggal termasuk hari kerja berdasarkan kalender unit.
 * Hari libur khusus mengalahkan jadwal rutin (FR-03/FR-04).
 */
export function isWorkDay(
  isoDate: string,
  schedule: WorkSchedule,
  holidays: HolidayItem[]
): { isWorkDay: boolean; holiday?: HolidayItem } {
  const holiday = holidays.find((h) => h.date === isoDate);
  if (holiday) {
    return { isWorkDay: false, holiday };
  }
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const jsDay = dt.getUTCDay(); // 0 = Min, 1 = Sen ... 6 = Sab
  const isoDay = jsDay === 0 ? 7 : jsDay;
  return { isWorkDay: schedule.workDays.includes(isoDay) };
}

/**
 * Menghitung hari kerja pertama setelah tanggal berakhir magang (masa kelonggaran).
 * Melewati akhir pekan & hari libur unit (PROJECT_CONTEXT.md §4).
 */
export function getFirstWorkDayAfter(
  endDateIso: string,
  schedule: WorkSchedule,
  holidays: HolidayItem[]
): string {
  const [y, m, d] = endDateIso.split("-").map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));
  for (let i = 0; i < 30; i++) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const iso = cursor.toISOString().slice(0, 10);
    if (isWorkDay(iso, schedule, holidays).isWorkDay) {
      return iso;
    }
  }
  return endDateIso;
}

/**
 * Menghitung tanggal awal mode hanya baca (00.00 WIB sehari sesudah masa kelonggaran).
 */
export function getReadOnlyStartDate(
  endDateIso: string,
  schedule: WorkSchedule,
  holidays: HolidayItem[]
): string {
  const graceEnd = getFirstWorkDayAfter(endDateIso, schedule, holidays);
  const [y, m, d] = graceEnd.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Sanitasi formula injection untuk sel teks XLSX (PROJECT_CONTEXT.md §10).
 * Nilai berawalan =, +, -, @ diprefiks tanda petik tunggal agar tersimpan sebagai string aman.
 */
export function sanitizeSpreadsheetCell(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Menghitung persentase kelengkapan: 100 * jumlah Lengkap / jumlah hari terjadwal yang telah lewat.
 */
export function calculateCompletenessPercentage(
  completeDays: number,
  scheduledPastDays: number
): string {
  if (scheduledPastDays <= 0) return "Tidak ada jadwal";
  const pct = Math.round((100 * completeDays) / scheduledPastDays);
  return `${pct}%`;
}

export function getDailyStatusLabel(status: DailyStatus): string {
  switch (status) {
    case "tidak_terjadwal":
      return "Tidak terjadwal";
    case "menunggu_tinjauan":
      return "Ditinjau";
    case "lengkap":
      return "Lengkap";
    case "perlu_perbaikan":
      return "Perlu perbaikan";
    case "sudah_masuk":
      return "Sudah masuk";
    case "belum_lengkap":
      return "Belum lengkap";
    case "belum_tercatat":
      return "Belum tercatat";
    case "izin_disetujui":
      return "Izin disetujui";
    case "sakit_disetujui":
      return "Sakit disetujui";
  }
}

export function validateCoordinates(lat: number, lng: number, radius: number): string | null {
  if (Number.isNaN(lat) || lat < -90 || lat > 90) {
    return "Lintang harus berada pada rentang -90 hingga 90.";
  }
  if (Number.isNaN(lng) || lng < -180 || lng > 180) {
    return "Bujur harus berada pada rentang -180 hingga 180.";
  }
  if (Number.isNaN(radius) || radius <= 0) {
    return "Radius harus berupa angka positif lebih dari nol.";
  }
  return null;
}

export function validateScheduleTimes(checkIn: string, checkOut: string): string | null {
  if (!checkIn || !checkOut) return "Jam masuk dan jam pulang wajib diisi.";
  if (checkOut <= checkIn) {
    return "Jam pulang harus lebih besar dari jam masuk.";
  }
  return null;
}

