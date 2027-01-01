import type {
  AttendanceDay,
  AttendanceFilter,
  AttendanceRowDTO,
  DailyStatus,
  DatabaseState,
  LocationItem,
  Unit,
  UserProfile,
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

function getIsoDow(isoDate: string): number {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return 1;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 ? 7 : dow;
}

function isScheduledWorkingDay(
  dateIso: string,
  unitId: string,
  schedules: DatabaseState["schedules"],
  holidays: DatabaseState["holidays"]
): boolean {
  const isHoliday = holidays.some(
    (h) => h.date === dateIso && (!h.unitId || h.unitId === unitId)
  );
  if (isHoliday) return false;
  const sched = schedules.find((s) => s.unitId === unitId);
  const dow = getIsoDow(dateIso);
  if (!sched) return dow >= 1 && dow <= 5;
  return sched.workDays.includes(dow);
}

function resolveUnitWithFallback(unitMap: Map<string, Unit>, unitId: string): Unit {
  return unitMap.get(unitId) ?? { id: unitId, name: "Unit Penempatan", code: "-" };
}

function resolveMentorWithFallback(
  userMap: Map<string, UserProfile>,
  mentorId: string,
  unitId: string
): UserProfile {
  return (
    userMap.get(mentorId) ?? {
      id: mentorId,
      fullName: "Mentor",
      email: "",
      role: "mentor",
      unitId,
      isActive: true,
      accessStatus: "aktif",
    }
  );
}

function resolveLocationWithFallback(
  locMap: Map<string, LocationItem>,
  locationId: string,
  fallbackId: string,
  unit: Unit
): LocationItem {
  return (
    locMap.get(locationId) ??
    locMap.get(fallbackId) ?? {
      id: locationId || fallbackId,
      name: "Lokasi Penempatan",
      region: unit.name,
      lat: -2.11452,
      lng: 106.10941,
      radiusMeters: 100,
      isActive: true,
      unitId: unit.id,
    }
  );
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
  const seenInternshipIds = new Set<string>();

  for (const day of db.attendanceDays) {
    if (day.date !== filter.date) continue;
    const internship = ipMap.get(day.internshipId);
    const intern = userMap.get(day.internId);
    if (!internship || !intern || !internship.isActive) continue;

    if (scope.role === "mentor" && internship.mentorId !== scope.mentorId) {
      continue;
    }

    const mentor = resolveMentorWithFallback(userMap, internship.mentorId, internship.unitId);
    const unit = resolveUnitWithFallback(unitMap, internship.unitId);
    const location = resolveLocationWithFallback(
      locMap,
      day.locationId,
      internship.baseLocationId,
      unit
    );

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

    seenInternshipIds.add(internship.id);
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

  // Tambahkan baris terjadwal ("belum_tercatat" / izin) untuk peserta aktif yang belum absen hari ini
  for (const internship of db.internships) {
    if (!internship.isActive || seenInternshipIds.has(internship.id)) continue;
    if (scope.role === "mentor" && internship.mentorId !== scope.mentorId) continue;
    if (filter.date < internship.startDate || filter.date > internship.endDate) continue;

    const intern = userMap.get(internship.internId);
    if (!intern || !intern.isActive || intern.role !== "intern") continue;
    if (!isScheduledWorkingDay(filter.date, internship.unitId, db.schedules, db.holidays)) {
      continue;
    }

    const mentor = resolveMentorWithFallback(userMap, internship.mentorId, internship.unitId);
    const unit = resolveUnitWithFallback(unitMap, internship.unitId);
    const activeAssign = db.fieldAssignments.find(
      (a) =>
        a.internshipId === internship.id &&
        a.startDate <= filter.date &&
        filter.date <= a.endDate
    );
    const locId = activeAssign?.locationId ?? internship.baseLocationId;
    const location = resolveLocationWithFallback(locMap, locId, internship.baseLocationId, unit);

    const matchingLeave = db.leaveRequests.find(
      (l) =>
        l.internId === intern.id &&
        l.startDate <= filter.date &&
        l.endDate >= filter.date &&
        l.status !== "rejected"
    );
    const pendingReview = db.reviewRequests.find(
      (r) => r.internId === intern.id && r.date === filter.date && r.status === "pending"
    );

    let syntheticStatus: DailyStatus = "belum_tercatat";
    if (pendingReview || matchingLeave?.status === "pending") {
      syntheticStatus = "menunggu_tinjauan";
    } else if (matchingLeave?.status === "approved") {
      syntheticStatus = matchingLeave.leaveType === "sakit" ? "sakit_disetujui" : "izin_disetujui";
    }

    const syntheticDay: AttendanceDay = {
      id: `virtual-${internship.id}-${filter.date}`,
      internshipId: internship.id,
      internId: intern.id,
      date: filter.date,
      locationId: location.id,
      effectiveInTime: null,
      effectiveOutTime: null,
      inStatus: null,
      outStatus: null,
      isCorrected: false,
      lateMinutes: 0,
      dailyStatus: syntheticStatus,
      hasJournal: false,
      leaveStatus: matchingLeave?.leaveType ?? null,
      leaveRequestStatus: matchingLeave?.status ?? null,
    };

    rows.push({
      day: syntheticDay,
      intern,
      unit,
      mentor,
      location,
      internship,
      journal: undefined,
      openReview: pendingReview,
      openLeave: matchingLeave?.status === "pending" ? matchingLeave : undefined,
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

  // Utamakan peserta yang sudah beraktivitas/presensi hari ini di urutan teratas
  const activityRank = (r: AttendanceRowDTO) =>
    r.day.effectiveInTime !== null || r.day.dailyStatus !== "belum_tercatat" ? 0 : 1;

  rows.sort((a, b) => {
    const rankDiff = activityRank(a) - activityRank(b);
    if (rankDiff !== 0) return rankDiff;
    return (b.intern.internCode ?? a.intern.fullName).localeCompare(
      a.intern.internCode ?? b.intern.fullName
    );
  });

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

