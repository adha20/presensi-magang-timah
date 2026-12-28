import type {
  AttendanceDay,
  AttendanceTrendPoint,
  AuditLog,
  DailyLog,
  DatabaseState,
  FieldAssignment,
  HolidayItem,
  Internship,
  LeaveRequest,
  LocationItem,
  NotificationItem,
  ReviewRequest,
  Unit,
  UserProfile,
  WorkSchedule,
} from "@/types/domain";
import { calculateLateMinutes } from "@/lib/attendance-rules";

const UNITS: Unit[] = [
  { id: "unit-non-erp", name: "Non-ERP", code: "NERP" },
  { id: "unit-keuangan", name: "Keuangan", code: "KEU" },
  { id: "unit-eksplorasi", name: "Eksplorasi", code: "EKS" },
  { id: "unit-hc", name: "Human Capital", code: "HC" },
];

const LOCATIONS: LocationItem[] = [
  {
    id: "loc-kantor-pusat",
    name: "Kantor Pusat",
    region: "Pangkalpinang",
    lat: -2.11452,
    lng: 106.10941,
    radiusMeters: 150,
    isActive: true,
    unitId: "unit-hc",
  },
  {
    id: "loc-lokasi-b",
    name: "Lokasi B",
    region: "Bangka",
    lat: -1.87321,
    lng: 106.11284,
    radiusMeters: 250,
    isActive: true,
    unitId: "unit-non-erp",
  },
  {
    id: "loc-gudang",
    name: "Gudang Logistik",
    region: "Pangkalpinang",
    lat: -2.12985,
    lng: 106.12512,
    radiusMeters: 120,
    isActive: true,
    unitId: "unit-eksplorasi",
  },
];

const SCHEDULES: WorkSchedule[] = UNITS.map((u) => ({
  unitId: u.id,
  workDays: [1, 2, 3, 4, 5],
  checkInTime: "07:30",
  checkOutTime: "16:30",
  toleranceMinutes: 30,
}));

const HOLIDAYS: HolidayItem[] = [
  {
    id: "hol-natal-2026",
    date: "2026-12-25",
    name: "Hari Raya Natal",
  },
];

const STAFF_USERS: UserProfile[] = [
  {
    id: "usr-admin-dina",
    fullName: "Dina Lestari",
    email: "dina.lestari@timah.example",
    role: "admin",
    unitId: "unit-hc",
    isActive: true,
    accessStatus: "aktif",
    demoPassword: "password123",
  },
  {
    id: "usr-mentor-arif",
    fullName: "Arif Pratama",
    email: "arif@timah.example",
    role: "mentor",
    unitId: "unit-non-erp",
    isActive: true,
    accessStatus: "aktif",
    demoPassword: "password123",
  },
  {
    id: "usr-mentor-ratih",
    fullName: "Ratih Wulandari",
    email: "ratih@timah.example",
    role: "mentor",
    unitId: "unit-keuangan",
    isActive: true,
    accessStatus: "aktif",
    demoPassword: "password123",
  },
  {
    id: "usr-mentor-bima",
    fullName: "Bima Aditya",
    email: "bima@timah.example",
    role: "mentor",
    unitId: "unit-eksplorasi",
    isActive: true,
    accessStatus: "aktif",
    demoPassword: "password123",
  },
  {
    id: "usr-mentor-rizki",
    fullName: "Rizki Saputra",
    email: "rizki@timah.example",
    role: "mentor",
    unitId: "unit-non-erp",
    isActive: true,
    accessStatus: "aktif",
    demoPassword: "password123",
  },
];

interface InternSeed {
  id: string;
  code: string;
  fullName: string;
  unitId: string;
  mentorId: string;
  baseLocationId: string;
  startDate: string;
  endDate: string;
}

const INTERN_SEEDS: InternSeed[] = [
  // 6 Peserta di bawah Arif Pratama (Non-ERP) — cocok dengan TW 94/95/127
  { id: "int-026", code: "MG-026", fullName: "Nara Putri", unitId: "unit-non-erp", mentorId: "usr-mentor-arif", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-025", code: "MG-025", fullName: "Dimas Saputra", unitId: "unit-non-erp", mentorId: "usr-mentor-arif", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-024", code: "MG-024", fullName: "Aulia Rahma", unitId: "unit-non-erp", mentorId: "usr-mentor-arif", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-023", code: "MG-023", fullName: "Fajar Ramadhan", unitId: "unit-non-erp", mentorId: "usr-mentor-arif", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-022", code: "MG-022", fullName: "Putri Ananda", unitId: "unit-non-erp", mentorId: "usr-mentor-arif", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-021", code: "MG-021", fullName: "Rafi Prasetyo", unitId: "unit-non-erp", mentorId: "usr-mentor-arif", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },

  // 8 Peserta di bawah Ratih Wulandari (Keuangan)
  { id: "int-020", code: "MG-020", fullName: "Maya Nuraini", unitId: "unit-keuangan", mentorId: "usr-mentor-ratih", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-018", code: "MG-018", fullName: "Raka Mahendra", unitId: "unit-keuangan", mentorId: "usr-mentor-ratih", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-017", code: "MG-017", fullName: "Salsa Azzahra", unitId: "unit-keuangan", mentorId: "usr-mentor-ratih", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-016", code: "MG-016", fullName: "Bagas Kurniawan", unitId: "unit-keuangan", mentorId: "usr-mentor-ratih", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-015", code: "MG-015", fullName: "Nadia Permata", unitId: "unit-keuangan", mentorId: "usr-mentor-ratih", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-014", code: "MG-014", fullName: "Ilham Hidayat", unitId: "unit-keuangan", mentorId: "usr-mentor-ratih", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-013", code: "MG-013", fullName: "Citra Dewi", unitId: "unit-keuangan", mentorId: "usr-mentor-ratih", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-012", code: "MG-012", fullName: "Yoga Pratama", unitId: "unit-keuangan", mentorId: "usr-mentor-ratih", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },

  // 6 Peserta di bawah Bima Aditya (Eksplorasi)
  { id: "int-019", code: "MG-019", fullName: "Galih Wijaya", unitId: "unit-eksplorasi", mentorId: "usr-mentor-bima", baseLocationId: "loc-lokasi-b", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-011", code: "MG-011", fullName: "Tari Larasati", unitId: "unit-eksplorasi", mentorId: "usr-mentor-bima", baseLocationId: "loc-gudang", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-010", code: "MG-010", fullName: "Hendra Gunawan", unitId: "unit-eksplorasi", mentorId: "usr-mentor-bima", baseLocationId: "loc-gudang", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-009", code: "MG-009", fullName: "Vina Maharani", unitId: "unit-eksplorasi", mentorId: "usr-mentor-bima", baseLocationId: "loc-lokasi-b", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-008", code: "MG-008", fullName: "Aditya Nugroho", unitId: "unit-eksplorasi", mentorId: "usr-mentor-bima", baseLocationId: "loc-lokasi-b", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-007", code: "MG-007", fullName: "Laila Kartika", unitId: "unit-eksplorasi", mentorId: "usr-mentor-bima", baseLocationId: "loc-gudang", startDate: "2026-12-01", endDate: "2026-12-31" },

  // 6 Peserta di bawah Human Capital (Rizki Saputra sebagai mentor pendamping agar peran Admin tetap murni sesuai PROJECT_CONTEXT.md)
  { id: "int-006", code: "MG-006", fullName: "Farhan Hakim", unitId: "unit-hc", mentorId: "usr-mentor-rizki", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-005", code: "MG-005", fullName: "Intan Sari", unitId: "unit-hc", mentorId: "usr-mentor-rizki", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-004", code: "MG-004", fullName: "Kevin Wijaya", unitId: "unit-hc", mentorId: "usr-mentor-rizki", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-003", code: "MG-003", fullName: "Melati Kusuma", unitId: "unit-hc", mentorId: "usr-mentor-rizki", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-002", code: "MG-002", fullName: "Reza Fauzan", unitId: "unit-hc", mentorId: "usr-mentor-rizki", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
  { id: "int-001", code: "MG-001", fullName: "Tiara Anggraini", unitId: "unit-hc", mentorId: "usr-mentor-rizki", baseLocationId: "loc-kantor-pusat", startDate: "2026-12-01", endDate: "2026-12-31" },
];

const INTERN_USERS: UserProfile[] = INTERN_SEEDS.map((s) => ({
  id: s.id,
  fullName: s.fullName,
  email: `${s.fullName.toLowerCase().replace(/\s+/g, ".")}@magang.example`,
  role: "intern",
  unitId: s.unitId,
  internCode: s.code,
  isActive: true,
  accessStatus: "aktif",
}));

const INTERNSHIPS: Internship[] = INTERN_SEEDS.map((s) => ({
  id: `ip-${s.code.toLowerCase()}`,
  internId: s.id,
  mentorId: s.mentorId,
  unitId: s.unitId,
  baseLocationId: s.baseLocationId,
  startDate: s.startDate,
  endDate: s.endDate,
  isActive: true,
}));

const FIELD_ASSIGNMENTS: FieldAssignment[] = [
  {
    id: "fa-nara-001",
    internshipId: "ip-mg-026",
    internId: "int-026",
    locationId: "loc-lokasi-b",
    startDate: "2026-12-22",
    endDate: "2026-12-23",
    note: "Pengujian presensi lapangan dan pemetaan akurasi GPS",
  },
];

const DAILY_LOGS: DailyLog[] = [
  {
    id: "log-nara-23",
    attendanceDayId: "att-int-026-2026-12-23",
    internId: "int-026",
    date: "2026-12-23",
    title: "Pengujian presensi lapangan",
    progressSummary:
      "Menguji presensi di Lokasi B dan membandingkan hasil GPS dengan radius lokasi yang ditugaskan. Mendokumentasikan tiga sampel pengukuran di area terbuka dan area tertutup.",
    obstacles: "Sinyal GPS kurang stabil di area tertutup dekat bangunan gudang.",
    nextPlan: "Uji ulang di area terbuka dan catat perbedaannya dalam tabel evaluasi.",
    submittedAtWib: "15.21",
    comments: [],
  },
  {
    id: "log-dimas-23",
    attendanceDayId: "att-int-025-2026-12-23",
    internId: "int-025",
    date: "2026-12-23",
    title: "Perbaikan formulir akun",
    progressSummary:
      "Menyempurnakan validasi input email dan nomor peserta pada modul pengelolaan akun serta melakukan pengujian skenario konflik email ganda.",
    obstacles: "Belum ada kendala berarti.",
    nextPlan: "Melanjutkan pengujian antarmuka responsif di resolusi desktop 1280px.",
    submittedAtWib: "15.40",
    comments: [
      {
        id: "cmt-001",
        logId: "log-dimas-23",
        authorId: "usr-mentor-arif",
        authorName: "Arif Pratama",
        content: "Bagus, pastikan pesan kesalahan tidak membocorkan informasi akun lain.",
        createdAtWib: "23 Desember 2026 · 15.55 WIB",
      },
    ],
  },
  {
    id: "log-fajar-23",
    attendanceDayId: "att-int-023-2026-12-23",
    internId: "int-023",
    date: "2026-12-23",
    title: "Pemetaan data presensi",
    progressSummary:
      "Memetakan skema data presensi harian ke format laporan XLSX sesuai urutan kolom yang disepakati beserta sanitasi karakter rumus.",
    obstacles: "Perlu konfirmasi penulisan status izin/sakit pada kolom terpisah.",
    nextPlan: "Menyiapkan data simulasi 30 hari kerja untuk uji performa tabel.",
    submittedAtWib: "15.05",
    comments: [],
  },
  {
    id: "log-rafi-23",
    attendanceDayId: "att-int-021-2026-12-23",
    internId: "int-021",
    date: "2026-12-23",
    title: "Rekap kehadiran",
    progressSummary:
      "Menyusun ringkasan mingguan kehadiran peserta unit Non-ERP dan memeriksa konsistensi perhitungan menit keterlambatan.",
    obstacles: "Tidak ada kendala.",
    nextPlan: "Membantu penyusunan skenario uji penerimaan untuk demo.",
    submittedAtWib: "15.36",
    comments: [],
  },
];

const REVIEW_REQUESTS: ReviewRequest[] = [
  {
    id: "rev-001",
    attendanceDayId: "att-int-026-2026-12-23",
    internId: "int-026",
    mentorId: "usr-mentor-arif",
    date: "2026-12-23",
    type: "gps_meragukan",
    typeLabel: "GPS meragukan",
    locationName: "Lokasi B, Bangka",
    radiusMeters: 250,
    submittedAtWib: "16.06",
    originalTime: "16:06",
    gpsAccuracyMeters: 35,
    gpsDistanceMeters: 238,
    reasonCategory: "Tepi radius GPS",
    reasonNote:
      "Posisi berada di tepi radius saat melakukan presensi pulang di area parkir Lokasi B. Pengukuran ulang tetap menghasilkan akurasi ± 35 meter.",
    hasEvidencePhoto: true,
    evidenceLabel: "Foto presensi pulang",
    status: "pending",
    version: 1,
  },
  {
    id: "rev-002",
    attendanceDayId: "att-int-025-2026-12-23",
    internId: "int-025",
    mentorId: "usr-mentor-arif",
    date: "2026-12-23",
    type: "koreksi_masuk",
    typeLabel: "Koreksi masuk",
    locationName: "Kantor Pusat",
    radiusMeters: 150,
    submittedAtWib: "14.20",
    originalTime: "08:20",
    proposedTime: "07:55",
    reasonCategory: "Kendala jaringan/GPS",
    reasonNote:
      "Sudah tiba di Kantor Pusat pukul 07.55 WIB tetapi aplikasi sempat gagal mengirim foto karena koneksi terputus di lobi.",
    hasEvidencePhoto: true,
    evidenceLabel: "Foto presensi masuk",
    status: "pending",
    version: 1,
  },
];

const LEAVE_REQUESTS: LeaveRequest[] = [
  {
    id: "leave-001",
    internshipId: "ip-mg-024",
    internId: "int-024",
    mentorId: "usr-mentor-arif",
    leaveType: "sakit",
    leaveTypeLabel: "Sakit",
    durationLabel: "Sakit sehari penuh",
    startDate: "2026-12-23",
    endDate: "2026-12-23",
    submittedAtWib: "07.36",
    reason:
      "Saya sedang sakit dan beristirahat hari ini sesuai anjuran dokter. Surat keterangan saya lampirkan untuk diperiksa.",
    attachmentName: "Surat keterangan.pdf",
    hasConflict: false,
    status: "pending",
    version: 1,
  },
  {
    id: "leave-002",
    internshipId: "ip-mg-020",
    internId: "int-020",
    mentorId: "usr-mentor-ratih",
    leaveType: "sakit",
    leaveTypeLabel: "Sakit",
    durationLabel: "Sakit sehari penuh",
    startDate: "2026-12-23",
    endDate: "2026-12-23",
    submittedAtWib: "07.20",
    reason: "Demam tinggi dan perlu istirahat di rumah.",
    attachmentName: "Surat_Dokter_MG020.pdf",
    hasConflict: false,
    status: "approved",
    version: 2,
    decisionByName: "Ratih Wulandari",
    decisionReason: "Surat dokter terverifikasi, semoga lekas sembuh.",
    decisionAtWib: "23 Desember 2026 · 13.52 WIB",
  },
  {
    id: "leave-003",
    internshipId: "ip-mg-015",
    internId: "int-015",
    mentorId: "usr-mentor-ratih",
    leaveType: "izin",
    leaveTypeLabel: "Izin",
    durationLabel: "Izin akademik",
    startDate: "2026-12-23",
    endDate: "2026-12-23",
    submittedAtWib: "07.15",
    reason: "Mengikuti jadwal bimbingan skripsi di kampus.",
    attachmentName: "Surat_Kampus_MG015.pdf",
    hasConflict: false,
    status: "approved",
    version: 2,
    decisionByName: "Ratih Wulandari",
    decisionReason: "Disetujui sesuai surat pengantar kampus.",
    decisionAtWib: "22 Desember 2026 · 16.40 WIB",
  },
];

function buildAttendanceDays(): AttendanceDay[] {
  const schedule = SCHEDULES[0];
  const rows: AttendanceDay[] = [];

  const dates = ["2026-12-23", "2026-12-22", "2026-12-21", "2026-12-18"];

  for (const date of dates) {
    INTERN_SEEDS.forEach((s, idx) => {
      const id = `att-${s.id}-${date}`;
      const internshipId = `ip-${s.code.toLowerCase()}`;
      let locationId = s.baseLocationId;

      if (s.id === "int-026" && (date === "2026-12-22" || date === "2026-12-23")) {
        locationId = "loc-lokasi-b";
      }

      if (date === "2026-12-23") {
        // Data spesifik hari ini — SATU sumber kebenaran untuk Admin & Mentor
        if (s.id === "int-026") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: "07:58", effectiveOutTime: "16:06",
            inStatus: "sah", outStatus: "menunggu_tinjauan",
            isCorrected: false,
            lateMinutes: calculateLateMinutes("07:58", schedule),
            dailyStatus: "menunggu_tinjauan",
            hasJournal: true, journalId: "log-nara-23",
            gpsAccuracyMeters: 35, gpsDistanceMeters: 238,
          });
          return;
        }
        if (s.id === "int-025") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: "08:20", effectiveOutTime: "16:12",
            originalInTime: "08:20",
            inStatus: "menunggu_tinjauan", outStatus: "sah",
            isCorrected: false,
            lateMinutes: calculateLateMinutes("08:20", schedule),
            dailyStatus: "menunggu_tinjauan",
            hasJournal: true, journalId: "log-dimas-23",
          });
          return;
        }
        if (s.id === "int-024") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: null, effectiveOutTime: null,
            isCorrected: false, lateMinutes: 0,
            dailyStatus: "menunggu_tinjauan",
            hasJournal: false,
            leaveStatus: "sakit", leaveRequestStatus: "pending",
          });
          return;
        }
        if (s.id === "int-023") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: "07:49", effectiveOutTime: "16:04",
            inStatus: "sah", outStatus: "sah",
            isCorrected: false, lateMinutes: 0,
            dailyStatus: "lengkap",
            hasJournal: true, journalId: "log-fajar-23",
          });
          return;
        }
        if (s.id === "int-022") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: "07:50", effectiveOutTime: null,
            inStatus: "sah", outStatus: null,
            isCorrected: false, lateMinutes: 0,
            dailyStatus: "sudah_masuk",
            hasJournal: false,
          });
          return;
        }
        if (s.id === "int-021") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: "07:51", effectiveOutTime: "16:09",
            inStatus: "sah", outStatus: "sah",
            isCorrected: false, lateMinutes: 0,
            dailyStatus: "lengkap",
            hasJournal: true, journalId: "log-rafi-23",
          });
          return;
        }
        if (s.id === "int-020") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: null, effectiveOutTime: null,
            isCorrected: false, lateMinutes: 0,
            dailyStatus: "belum_tercatat",
            hasJournal: false,
            leaveStatus: "sakit", leaveRequestStatus: "approved",
          });
          return;
        }
        if (s.id === "int-015") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: null, effectiveOutTime: null,
            isCorrected: false, lateMinutes: 0,
            dailyStatus: "belum_tercatat",
            hasJournal: false,
            leaveStatus: "izin", leaveRequestStatus: "approved",
          });
          return;
        }
        if (s.id === "int-019") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: "07:46", effectiveOutTime: null,
            inStatus: "sah", outStatus: null,
            isCorrected: false, lateMinutes: 0,
            dailyStatus: "sudah_masuk",
            hasJournal: false,
          });
          return;
        }
        // 3 peserta lain belum tercatat / masih belum hadir agar sesuai angka ringkasan realistis
        if (s.id === "int-001" || s.id === "int-007") {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: null, effectiveOutTime: null,
            isCorrected: false, lateMinutes: 0,
            dailyStatus: "belum_tercatat",
            hasJournal: false,
          });
          return;
        }
        // Sisanya hadir lengkap hari ini
        const inMinute = 38 + (idx % 18);
        const outMinute = 2 + (idx % 24);
        const inTime = `07:${String(inMinute).padStart(2, "0")}`;
        const outTime = `16:${String(outMinute).padStart(2, "0")}`;
        rows.push({
          id, internshipId, internId: s.id, date, locationId,
          effectiveInTime: inTime, effectiveOutTime: outTime,
          inStatus: "sah", outStatus: "sah",
          isCorrected: idx === 11,
          lateMinutes: calculateLateMinutes(inTime, schedule),
          dailyStatus: "lengkap",
          hasJournal: true,
        });
      } else {
        // Riwayat tanggal sebelumnya
        const isAbsent = (idx + date.charCodeAt(9)) % 11 === 0;
        if (isAbsent) {
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: null, effectiveOutTime: null,
            isCorrected: false, lateMinutes: 0,
            dailyStatus: "belum_tercatat",
            hasJournal: false,
          });
        } else {
          const isLate = (idx + date.charCodeAt(9)) % 9 === 0;
          const inTime = isLate
            ? `08:${String(5 + (idx % 12)).padStart(2, "0")}`
            : `07:${String(35 + (idx % 22)).padStart(2, "0")}`;
          const outTime = `16:${String(5 + (idx % 25)).padStart(2, "0")}`;
          rows.push({
            id, internshipId, internId: s.id, date, locationId,
            effectiveInTime: inTime, effectiveOutTime: outTime,
            inStatus: "sah", outStatus: "sah",
            isCorrected: idx === 3 && date === "2026-12-22",
            lateMinutes: calculateLateMinutes(inTime, schedule),
            dailyStatus: "lengkap",
            hasJournal: true,
          });
        }
      }
    });
  }

  return rows;
}

const AUDIT_LOGS: AuditLog[] = [
  {
    id: "aud-001",
    timeWib: "16.11",
    date: "2026-12-23",
    actorName: "Arif Pratama",
    actorRole: "mentor",
    action: "Akses bukti",
    target: "Foto presensi pulang · MG-026",
    result: "berhasil",
  },
  {
    id: "aud-002",
    timeWib: "15.27",
    date: "2026-12-23",
    actorName: "Dina Lestari",
    actorRole: "admin",
    action: "Unduh rekap",
    target: "Rekap 22 Desember · 26 baris",
    result: "berhasil",
  },
  {
    id: "aud-003",
    timeWib: "13.52",
    date: "2026-12-23",
    actorName: "Ratih Wulandari",
    actorRole: "mentor",
    action: "Persetujuan",
    target: "Pengajuan sakit · MG-020",
    result: "berhasil",
  },
  {
    id: "aud-004",
    timeWib: "11.09",
    date: "2026-12-23",
    actorName: "Arif Pratama",
    actorRole: "mentor",
    action: "Komentar jurnal",
    target: "Jurnal 22 Desember · MG-023",
    result: "berhasil",
  },
  {
    id: "aud-005",
    timeWib: "09.20",
    date: "2026-12-23",
    actorName: "Dina Lestari",
    actorRole: "admin",
    action: "Penempatan",
    target: "Lokasi B · MG-019",
    result: "berhasil",
  },
  {
    id: "aud-006",
    timeWib: "08.14",
    date: "2026-12-23",
    actorName: "Dina Lestari",
    actorRole: "admin",
    action: "Kalender kerja",
    target: "Jadwal Januari 2027",
    result: "berhasil",
  },
];

const NOTIFICATIONS: NotificationItem[] = [
  {
    id: "notif-a1",
    role: "admin",
    title: "3 pengajuan menunggu tinjauan",
    description: "Lihat status pengajuan lintas mentor.",
    href: "/admin/reports/requests",
    isRead: false,
    createdAtLabel: "Baru saja",
    tone: "warning",
  },
  {
    id: "notif-a2",
    role: "admin",
    title: "Hari libur mendatang",
    description: "25 Desember 2026 · Hari Raya Natal",
    href: "/admin/schedules",
    isRead: false,
    createdAtLabel: "Hari ini",
    tone: "info",
  },
  {
    id: "notif-a3",
    role: "admin",
    title: "Penugasan lapangan berakhir hari ini",
    description: "Nara Putri · Lokasi B, Bangka",
    href: "/admin/placements?tab=field",
    isRead: true,
    createdAtLabel: "08.00 WIB",
    tone: "teal",
  },
  {
    id: "notif-m1",
    role: "mentor",
    title: "Lokasi perlu diperiksa",
    description: "Nara Putri · GPS pulang meragukan (±35 m)",
    href: "/mentor/reviews/rev-001",
    isRead: false,
    createdAtLabel: "16.06 WIB",
    tone: "warning",
  },
  {
    id: "notif-m2",
    role: "mentor",
    title: "Surat sakit diterima",
    description: "Aulia Rahma · MG-024 melampirkan Surat keterangan.pdf",
    href: "/mentor/leaves/leave-001",
    isRead: false,
    createdAtLabel: "07.36 WIB",
    tone: "teal",
  },
];

const TREND_POINTS: AttendanceTrendPoint[] = [
  { dayLabel: "10", date: "2026-12-10", present: 19 },
  { dayLabel: "11", date: "2026-12-11", present: 16 },
  { dayLabel: "14", date: "2026-12-14", present: 21 },
  { dayLabel: "15", date: "2026-12-15", present: 19 },
  { dayLabel: "16", date: "2026-12-16", present: 23 },
  { dayLabel: "17", date: "2026-12-17", present: 18 },
  { dayLabel: "18", date: "2026-12-18", present: 23 },
  { dayLabel: "21", date: "2026-12-21", present: 21 },
  { dayLabel: "22", date: "2026-12-22", present: 24 },
  { dayLabel: "23", date: "2026-12-23", present: 21 },
];

export function createInitialDatabase(): DatabaseState {
  return {
    units: [...UNITS],
    users: [...STAFF_USERS, ...INTERN_USERS],
    locations: [...LOCATIONS],
    internships: [...INTERNSHIPS],
    fieldAssignments: [...FIELD_ASSIGNMENTS],
    schedules: [...SCHEDULES],
    holidays: [...HOLIDAYS],
    attendanceDays: buildAttendanceDays(),
    dailyLogs: [...DAILY_LOGS],
    reviewRequests: [...REVIEW_REQUESTS],
    leaveRequests: [...LEAVE_REQUESTS],
    auditLogs: [...AUDIT_LOGS],
    notifications: [...NOTIFICATIONS],
    trendPoints: [...TREND_POINTS],
  };
}

