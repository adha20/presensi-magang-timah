import { isWorkDay } from "@/lib/attendance-rules";
import type {
  AttendanceDay,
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
 * Menyintesis baris "belum_tercatat" / "tidak_terjadwal" bagi peserta dengan penempatan
 * aktif di tanggal filter yang belum memiliki catatan presensi hari itu.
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

  const existingByIp = new Map<string, AttendanceDay>();
  for (const day of db.attendanceDays) {
    if (day.date === filter.date) {
      existingByIp.set(day.internshipId, day);
    }
  }

  let rows: AttendanceRowDTO[] = [];

  for (const internship of db.internships) {
    if (!internship.isActive) continue;
    if (filter.date < internship.startDate || filter.date > internship.endDate) {
      continue;
    }
    if (scope.role === "mentor" && internship.mentorId !== scope.mentorId) {
      continue;
    }

    const intern = userMap.get(internship.internId);
    const mentor = userMap.get(internship.mentorId);
    const unit = unitMap.get(internship.unitId);
    if (!intern || !mentor || !unit) continue;

    let day = existingByIp.get(internship.id);
    if (!day) {
      const assignment = db.fieldAssignments.find(
        (fa) =>
          fa.internshipId === internship.id &&
          fa.startDate <= filter.date &&
          fa.endDate >= filter.date
      );
      const schedule =
        db.schedules.find((s) => s.unitId === internship.unitId) ?? db.schedules[0];
      const workCheck = schedule
        ? isWorkDay(filter.date, schedule, db.holidays.filter((h) => !h.unitId || h.unitId === internship.unitId))
        : { isWorkDay: true };

      const approvedLeave = db.leaveRequests.find(
        (l) =>
          l.internshipId === internship.id &&
          l.startDate <= filter.date &&
          l.endDate >= filter.date &&
          l.status === "approved"
      );
      const pendingLeave = db.leaveRequests.find(
        (l) =>
          l.internshipId === internship.id &&
          l.startDate <= filter.date &&
          l.endDate >= filter.date &&
          l.status === "pending"
      );

      let status: AttendanceDay["dailyStatus"] = workCheck.isWorkDay
        ? "belum_tercatat"
        : "tidak_terjadwal";
      if (workCheck.isWorkDay && pendingLeave) {
        status = "menunggu_tinjauan";
      } else if (workCheck.isWorkDay && approvedLeave) {
        status = approvedLeave.leaveType === "sakit" ? "sakit_disetujui" : "izin_disetujui";
      }

      day = {
        id: `virtual-${internship.id}-${filter.date}`,
        internshipId: internship.id,
        internId: intern.id,
        date: filter.date,
        locationId: assignment?.locationId ?? internship.baseLocationId,
        effectiveInTime: null,
        effectiveOutTime: null,
        isCorrected: false,
        lateMinutes: 0,
        dailyStatus: status,
        hasJournal: false,
        leaveStatus: approvedLeave?.leaveType ?? pendingLeave?.leaveType ?? null,
        leaveRequestStatus: approvedLeave?.status ?? pendingLeave?.status ?? null,
      };
    }

    const location =
      locMap.get(day.locationId) ??
      locMap.get(internship.baseLocationId) ?? {
        id: internship.baseLocationId,
        name: "Lokasi tugas",
        region: unit.name,
        lat: -2.12914,
        lng: 106.11377,
        radiusMeters: 100,
        isActive: true,
        unitId: unit.id,
      };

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

  // Pastikan attendanceDays yang mungkin di luar rentang aktif tetap muncul bila explicit tercatat
  for (const day of db.attendanceDays) {
    if (day.date !== filter.date) continue;
    if (rows.some((r) => r.day.id === day.id || r.day.internshipId === day.internshipId)) {
      continue;
    }
    const internship = ipMap.get(day.internshipId);
    const intern = userMap.get(day.internId);
    if (!internship || !intern) continue;
    if (scope.role === "mentor" && internship.mentorId !== scope.mentorId) continue;
    const mentor = userMap.get(internship.mentorId);
    const unit = unitMap.get(internship.unitId);
    const location = locMap.get(day.locationId) ?? locMap.get(internship.baseLocationId);
    if (!mentor || !unit || !location) continue;
    rows.push({
      day,
      intern,
      unit,
      mentor,
      location,
      internship,
      journal: logMap.get(day.id),
      openReview: db.reviewRequests.find((r) => r.attendanceDayId === day.id && r.status === "pending"),
      openLeave: db.leaveRequests.find(
        (l) => l.internId === intern.id && l.startDate <= day.date && l.endDate >= day.date && l.status === "pending"
      ),
    });
  }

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
          return (
            r.day.dailyStatus === "izin_disetujui" ||
            r.day.dailyStatus === "sakit_disetujui" ||
            Boolean(r.day.leaveStatus)
          );
        case "terlambat":
          return r.day.lateMinutes > 0;
        default:
          return r.day.dailyStatus === filter.status;
      }
    });
  }

  rows.sort((a, b) =>
    (a.intern.internCode ?? a.intern.fullName).localeCompare(
      b.intern.internCode ?? b.intern.fullName
    )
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
    if (
      r.day.dailyStatus === "izin_disetujui" ||
      r.day.dailyStatus === "sakit_disetujui" ||
      r.day.leaveStatus
    ) {
      leaveOrSickCount++;
    }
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
