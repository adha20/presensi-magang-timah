import { isUnitWorkingDay, type UnitScheduleDay } from "./time-wib";

/**
 * Mesin status harian tunggal (single source of truth) antara Mobile, Web Dashboard, dan Ekspor XLSX.
 * Menjamin status Izin Disetujui & Sakit Disetujui memiliki status eksplisit sehingga tidak
 * pernah keliru jatuh ke Belum lengkap / Belum tercatat.
 */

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

export const DAILY_STATUS_LABELS: Record<DailyStatus, string> = {
  tidak_terjadwal: "Tidak terjadwal",
  menunggu_tinjauan: "Menunggu tinjauan",
  izin_disetujui: "Izin Disetujui",
  sakit_disetujui: "Sakit Disetujui",
  lengkap: "Lengkap",
  perlu_perbaikan: "Perlu perbaikan",
  sudah_masuk: "Sudah masuk",
  belum_lengkap: "Belum lengkap",
  belum_tercatat: "Belum tercatat"
};

export interface StatusEvaluationInput {
  workDateWib: string;
  todayWib: string;
  internshipStartDate: string;
  internshipEndDate: string;
  schedules: UnitScheduleDay[];
  holidayDates: Set<string>;
  // Status peristiwa & kasus pada tanggal tersebut
  hasPendingAttendanceEvent: boolean;
  hasPendingReviewRequest: boolean;
  hasPendingLeave: boolean;
  approvedLeaveType: "izin" | "sakit" | null;
  hasApprovedIn: boolean;
  hasApprovedOut: boolean;
  effectiveInTimeUtc: Date | null;
  effectiveOutTimeUtc: Date | null;
  hasDailyLog: boolean;
  hasRejectedMandatoryItemWithoutReplacement: boolean;
}

/** Mengevaluasi satu status utama harian secara berurutan dari atas ke bawah. */
export function evaluateDailyStatus(input: StatusEvaluationInput): DailyStatus {
  const inRange =
    input.workDateWib >= input.internshipStartDate &&
    input.workDateWib <= input.internshipEndDate;

  // 1. Tidak terjadwal (di luar periode atau hari libur / non-hari-kerja)
  if (!inRange || !isUnitWorkingDay(input.workDateWib, input.schedules, input.holidayDates)) {
    return "tidak_terjadwal";
  }

  // 2. Menunggu tinjauan (prioritas di atas Lengkap agar kasus terbuka selalu ditindaklanjuti)
  if (
    input.hasPendingAttendanceEvent ||
    input.hasPendingReviewRequest ||
    input.hasPendingLeave
  ) {
    return "menunggu_tinjauan";
  }

  // 3. Izin / Sakit Disetujui (terpisah tegas agar tidak membuat jam fiktif maupun tercatat mangkir)
  if (input.approvedLeaveType === "izin") {
    return "izin_disetujui";
  }
  if (input.approvedLeaveType === "sakit") {
    return "sakit_disetujui";
  }

  // 4. Lengkap: masuk sah + pulang sah + urutan waktu valid + jurnal tersimpan
  const validChronology =
    input.effectiveInTimeUtc !== null &&
    input.effectiveOutTimeUtc !== null &&
    input.effectiveOutTimeUtc.getTime() > input.effectiveInTimeUtc.getTime();

  if (input.hasApprovedIn && input.hasApprovedOut && validChronology && input.hasDailyLog) {
    return "lengkap";
  }

  // 5. Perlu perbaikan: terdapat penolakan Mentor dan belum ada pengganti yang sah
  if (input.hasRejectedMandatoryItemWithoutReplacement) {
    return "perlu_perbaikan";
  }

  // 6. Sudah masuk (khusus hari berjalan)
  if (input.workDateWib === input.todayWib && input.hasApprovedIn && !input.hasApprovedOut) {
    return "sudah_masuk";
  }

  // 7. Belum lengkap (hari sudah lewat & baru sebagian data sah / belum isi jurnal / pulang)
  if (
    input.workDateWib < input.todayWib &&
    (input.hasApprovedIn || input.hasApprovedOut || input.hasDailyLog)
  ) {
    return "belum_lengkap";
  }

  // 8. Belum tercatat (hari kerja sampai hari ini tanpa rekaman sah maupun pengajuan terbuka/ditolak)
  return "belum_tercatat";
}

export interface RecapRowMetricInput {
  workDateWib: string;
  todayWib: string;
  dailyStatus: DailyStatus;
  lateMinutes: number;
}

export interface AttendanceSummaryMetrics {
  scheduledPastDays: number;
  completeDays: number;
  pendingReviewDays: number;
  approvedIzinDays: number;
  approvedSakitDays: number;
  needsRevisionDays: number;
  checkedInTodayDays: number;
  incompleteDays: number;
  unrecordedDays: number;
  lateDays: number;
  totalLateMinutes: number;
  completenessPercent: number | null; // null berarti "Tidak ada jadwal"
}

/**
 * Menghitung ringkasan metrik dan persentase kelengkapan yang identik untuk Dasbor & XLSX.
 * Tanggal mendatang (> todayWib) tidak pernah masuk penyebut.
 */
export function computeAttendanceSummary(
  rows: RecapRowMetricInput[],
  countApprovedLeaveInDenominator = false
): AttendanceSummaryMetrics {
  const summary: AttendanceSummaryMetrics = {
    scheduledPastDays: 0,
    completeDays: 0,
    pendingReviewDays: 0,
    approvedIzinDays: 0,
    approvedSakitDays: 0,
    needsRevisionDays: 0,
    checkedInTodayDays: 0,
    incompleteDays: 0,
    unrecordedDays: 0,
    lateDays: 0,
    totalLateMinutes: 0,
    completenessPercent: null
  };

  for (const row of rows) {
    if (row.workDateWib > row.todayWib) {
      continue;
    }
    if (row.dailyStatus === "tidak_terjadwal") {
      continue;
    }

    if (row.lateMinutes > 0) {
      summary.lateDays += 1;
      summary.totalLateMinutes += row.lateMinutes;
    }

    switch (row.dailyStatus) {
      case "izin_disetujui":
        summary.approvedIzinDays += 1;
        if (countApprovedLeaveInDenominator) {
          summary.scheduledPastDays += 1;
        }
        continue;
      case "sakit_disetujui":
        summary.approvedSakitDays += 1;
        if (countApprovedLeaveInDenominator) {
          summary.scheduledPastDays += 1;
        }
        continue;
      case "lengkap":
        summary.completeDays += 1;
        summary.scheduledPastDays += 1;
        break;
      case "menunggu_tinjauan":
        summary.pendingReviewDays += 1;
        summary.scheduledPastDays += 1;
        break;
      case "perlu_perbaikan":
        summary.needsRevisionDays += 1;
        summary.scheduledPastDays += 1;
        break;
      case "sudah_masuk":
        summary.checkedInTodayDays += 1;
        summary.scheduledPastDays += 1;
        break;
      case "belum_lengkap":
        summary.incompleteDays += 1;
        summary.scheduledPastDays += 1;
        break;
      case "belum_tercatat":
        summary.unrecordedDays += 1;
        summary.scheduledPastDays += 1;
        break;
    }
  }

  if (summary.scheduledPastDays > 0) {
    summary.completenessPercent =
      Math.round((summary.completeDays / summary.scheduledPastDays) * 1000) / 10;
  }

  return summary;
}
