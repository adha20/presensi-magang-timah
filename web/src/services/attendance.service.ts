import type {
  AttendanceFilter,
  AttendanceRowDTO,
  DatabaseState,
} from "@/types/domain";

export interface DashboardKpiSummary {
  totalScheduled: number;
  presentToday: number;
  completeCount: number;
  checkedInOnlyCount: number;
  lateCount: number;
  totalLateMinutes: number;
  leaveOrSickCount: number;
  reviewCount: number;
  openCasesCount: number;
  unrecordedCount: number;
  journalSubmittedCount: number;
}

/**
 * Menggabungkan attendanceDays dengan entitas relasional untuk satu cakupan.
 * Admin: seluruh unit. Mentor: hanya peserta bimbingan aktif (FR-21).
 */
export function queryAttendanceRows(
  db: DatabaseState,
  filter: AttendanceFilter,
  scope: { role: "admin" | "mentor"; mentorId?: string }
): AttendanceRowDTO[] {
  const userMap = new Map(db.users.map((u) => [u.id, u]));
  const unitMap = new Map(db.units.map((u) => [u.id, u]));
  const locMap = new Map(db.locations.map((l) => [l.id, l]));
  const ipMap = new Map(db.internships.map((i) => [i.id, i]));
  const logMap = new Map(db.dailyLogs.map((l) => [l.attendanceDayId, l]));

  let rows: AttendanceRowDTO[] = [];

  for (const day of db.attendanceDays) {
    if (day.date !== filter.date) continue;
    const internship = ipMap.get(day.internshipId);
    const intern = userMap.get(day.internId);
    if (!internship || !intern || !internship.isActive) continue;

    if (scope.role === "mentor" && internship.mentorId !== scope.mentorId) {
      continue;
    }

    const mentor = userMap.get(internship.mentorId);
    const unit = unitMap.get(internship.unitId);
    const location = locMap.get(day.locationId) ?? locMap.get(internship.baseLocationId);
    if (!mentor || !unit || !location) continue;

    const openReview = db.reviewRequests.find(
      (r) => r.attendanceDayId === day.id && r.status === "pending"
    );
    const openLeave = db.leaveRequests.find(
      (l) =>
        l.internId === intern.id &&
        l.startDate <= day.date &&
        l.endDate >= day.date &&
        l.status === "pending"
    );

    rows.push({
      day,
      intern,
      unit,
      mentor,
      location,
      internship,
      journal: logMap.get(day.id),
      openReview,
      openLeave,
    });
  }

  // Terapkan filter
  if (filter.unitId && filter.unitId !== "all") {
    rows = rows.filter((r) => r.unit.id === filter.unitId);
  }
  if (filter.mentorId && filter.mentorId !== "all") {
    rows = rows.filter((r) => r.mentor.id === filter.mentorId);
  }
  if (filter.locationId && filter.locationId !== "all") {
    rows = rows.filter((r) => r.location.id === filter.locationId);
  }
  if (filter.search && filter.search.trim()) {
    const q = filter.search.trim().toLowerCase();
    rows = rows.filter(
      (r) =>
        r.intern.fullName.toLowerCase().includes(q) ||
        (r.intern.internCode?.toLowerCase().includes(q) ?? false) ||
        r.unit.name.toLowerCase().includes(q)
    );
  }
  if (filter.status && filter.status !== "all") {
    rows = rows.filter((r) => {
      switch (filter.status) {
        case "hadir":
          return r.day.effectiveInTime !== null;
        case "izin_sakit":
          return Boolean(r.day.leaveStatus);
        case "terlambat":
          return r.day.lateMinutes > 0;
        default:
          return r.day.dailyStatus === filter.status;
      }
    });
  }

  // Urutkan agar peserta dengan kode MG terbesar (MG-026, MG-025...) tampil lebih dulu seperti di Figma
  rows.sort((a, b) =>
    (b.intern.internCode ?? "").localeCompare(a.intern.internCode ?? "")
  );

  return rows;
}

/**
 * Menghitung KPI langsung dari baris tanpa filter status agar angka konsisten 100%
 * antara Kartu KPI, Tabel, Donut Chart, dan Ekspor XLSX.
 */
export function computeKpiSummary(
  db: DatabaseState,
  date: string,
  scope: { role: "admin" | "mentor"; mentorId?: string }
): DashboardKpiSummary {
  const rows = queryAttendanceRows(db, { date }, scope);
  const pendingReviews = db.reviewRequests.filter(
    (r) =>
      r.status === "pending" &&
      (scope.role === "admin" || r.mentorId === scope.mentorId)
  );
  const pendingLeaves = db.leaveRequests.filter(
    (l) =>
      l.status === "pending" &&
      (scope.role === "admin" || l.mentorId === scope.mentorId)
  );

  let presentToday = 0;
  let completeCount = 0;
  let checkedInOnlyCount = 0;
  let lateCount = 0;
  let totalLateMinutes = 0;
  let leaveOrSickCount = 0;
  let reviewCount = 0;
  let unrecordedCount = 0;
  let journalSubmittedCount = 0;

  for (const r of rows) {
    if (r.day.effectiveInTime !== null) presentToday++;
    if (r.day.dailyStatus === "lengkap") completeCount++;
    if (r.day.dailyStatus === "sudah_masuk") checkedInOnlyCount++;
    if (r.day.lateMinutes > 0) {
      lateCount++;
      totalLateMinutes += r.day.lateMinutes;
    }
    if (r.day.leaveStatus) leaveOrSickCount++;
    if (r.day.dailyStatus === "menunggu_tinjauan" && !r.day.leaveStatus) {
      reviewCount++;
    }
    if (r.day.dailyStatus === "belum_tercatat" && !r.day.leaveStatus) {
      unrecordedCount++;
    }
    if (r.day.hasJournal) journalSubmittedCount++;
  }

  return {
    totalScheduled: rows.length,
    presentToday,
    completeCount,
    checkedInOnlyCount,
    lateCount,
    totalLateMinutes,
    leaveOrSickCount,
    reviewCount,
    openCasesCount: pendingReviews.length + pendingLeaves.length,
    unrecordedCount,
    journalSubmittedCount,
  };
}

