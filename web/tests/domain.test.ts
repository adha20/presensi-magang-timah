import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import {
  calculateLatenessMinutes,
  canSubmitCorrectionForDate,
  resolveAccountAccessMode,
  wibDateTimeToUtc,
  type UnitScheduleDay
} from "@/lib/domain/time-wib";
import { calculateHaversineMeters, evaluateGpsCheck } from "@/lib/domain/haversine";
import {
  validateAndStripJpegExif,
  validateLeaveAttachment
} from "@/lib/domain/image-jpeg";
import {
  computeAttendanceSummary,
  evaluateDailyStatus
} from "@/lib/domain/status-machine";
import {
  generateAttendanceXlsxBuffer,
  sanitizeSpreadsheetText
} from "@/lib/domain/xlsx-export";

const STANDARD_SCHEDULES: UnitScheduleDay[] = [1, 2, 3, 4, 5, 6, 7].map((dow) => ({
  day_of_week: dow,
  is_working_day: dow <= 5,
  check_in_time: "08:00:00",
  check_out_time: "17:00:00",
  late_tolerance_minutes: 10
}));

/** Membuat berkas JPEG sintetis yang sah lengkap dengan segmen APP1 EXIF palsu untuk menguji stripper. */
function buildSyntheticJpeg(options?: {
  width?: number;
  height?: number;
  exifText?: string;
}): Buffer {
  const w = options?.width ?? 640;
  const h = options?.height ?? 480;
  const exifText = options?.exifText ?? "Exif GPS -2.12914,106.11377";

  const soi = Buffer.from([0xff, 0xd8]);

  // APP1 EXIF payload (marker FF E1 + uint16 length + payload)
  const exifBytes = Buffer.from(exifText, "ascii");
  const app1 = Buffer.alloc(4 + exifBytes.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(2 + exifBytes.length, 2);
  exifBytes.copy(app1, 4);

  // SOF0 payload (FF C0 + len(11) + precision(8) + height + width + nf(1) + comp(3 bytes))
  const sof0 = Buffer.alloc(13);
  sof0[0] = 0xff;
  sof0[1] = 0xc0;
  sof0.writeUInt16BE(11, 2);
  sof0[4] = 8;
  sof0.writeUInt16BE(h, 5);
  sof0.writeUInt16BE(w, 7);
  sof0[9] = 1;
  sof0[10] = 1;
  sof0[11] = 0x11;
  sof0[12] = 0;

  // SOS (FF DA + len(8) + 6 bytes header + dummy entropy stream) + EOI (FF D9)
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x12, 0x34, 0xff, 0xd9]);

  return Buffer.concat([soi, app1, sof0, sos]);
}

describe("Aturan WIB, Pembekuan Otomatis +1 Hari Kerja & Koreksi", () => {
  it("menghitung keterlambatan persis sesuai contoh SRS Bagian 7.2", () => {
    // 08:10:00 WIB dengan toleransi 10 menit -> 0 menit telat
    const onBoundary = wibDateTimeToUtc("2026-12-22", "08:10:00");
    expect(
      calculateLatenessMinutes({
        checkInUtc: onBoundary,
        scheduleInTime: "08:00:00",
        toleranceMinutes: 10
      })
    ).toBe(0);

    // 08:12:01 WIB -> lewat 2 menit 1 detik -> dibulatkan ke atas = 3 menit
    const lateSample = wibDateTimeToUtc("2026-12-22", "08:12:01");
    expect(
      calculateLatenessMinutes({
        checkInUtc: lateSample,
        scheduleInTime: "08:00:00",
        toleranceMinutes: 10
      })
    ).toBe(3);
  });

  it("membekukan akun peserta yang selesai Jumat pada Senin malam 23:59 WIB", () => {
    const holidays = new Set<string>();
    // Selesai Jumat 25 Des 2026 -> Sabtu & Minggu dilewati -> kelonggaran s.d. Senin 28 Des 23:59 WIB
    const saturday = wibDateTimeToUtc("2026-12-26", "10:00:00");
    const mondayGrace = resolveAccountAccessMode({
      nowUtc: saturday,
      startDate: "2026-12-01",
      endDate: "2026-12-25",
      schedules: STANDARD_SCHEDULES,
      holidayDates: holidays
    });
    expect(mondayGrace.mode).toBe("grace_period");
    expect(mondayGrace.graceUntilWib).toBe("2026-12-28 23:59 WIB");

    const mondayNight = wibDateTimeToUtc("2026-12-28", "23:59:59");
    expect(
      resolveAccountAccessMode({
        nowUtc: mondayNight,
        startDate: "2026-12-01",
        endDate: "2026-12-25",
        schedules: STANDARD_SCHEDULES,
        holidayDates: holidays
      }).mode
    ).toBe("grace_period");

    const tuesdayMidnight = wibDateTimeToUtc("2026-12-29", "00:00:00");
    expect(
      resolveAccountAccessMode({
        nowUtc: tuesdayMidnight,
        startDate: "2026-12-01",
        endDate: "2026-12-25",
        schedules: STANDARD_SCHEDULES,
        holidayDates: holidays
      }).mode
    ).toBe("frozen_view_only");
  });

  it("membatasi pengajuan koreksi maksimal 3 hari kerja serta memblokir bila akun sudah membeku", () => {
    const holidays = new Set<string>();
    // Kerja Senin 21 Des -> batas 3 hari kerja adalah Kamis 24 Des 23:59 WIB
    const allowedThu = canSubmitCorrectionForDate({
      nowUtc: wibDateTimeToUtc("2026-12-24", "20:00:00"),
      workDate: "2026-12-21",
      internshipStartDate: "2026-12-01",
      internshipEndDate: "2027-01-15",
      schedules: STANDARD_SCHEDULES,
      holidayDates: holidays
    });
    expect(allowedThu.allowed).toBe(true);

    const lateFri = canSubmitCorrectionForDate({
      nowUtc: wibDateTimeToUtc("2026-12-25", "00:01:00"),
      workDate: "2026-12-21",
      internshipStartDate: "2026-12-01",
      internshipEndDate: "2027-01-15",
      schedules: STANDARD_SCHEDULES,
      holidayDates: holidays
    });
    expect(lateFri.allowed).toBe(false);
  });
});

describe("Geofencing Haversine & Validasi Sampel GPS", () => {
  const targetLat = -2.12914;
  const targetLng = 106.11377;

  it("menghitung jarak Haversine mendekati 0 untuk koordinat sama dan ~1 km untuk ~0.009 deg lintang", () => {
    expect(calculateHaversineMeters(targetLat, targetLng, targetLat, targetLng)).toBe(0);
    const approx1Km = calculateHaversineMeters(targetLat, targetLng, targetLat + 0.009, targetLng);
    expect(approx1Km).toBeGreaterThan(990);
    expect(approx1Km).toBeLessThan(1010);
  });

  it("menerima d + a <= R, meninjau irisan batas & Mock GPS, serta menolak d - a > R dan timestamp masa depan", () => {
    const now = new Date("2026-12-22T01:00:00Z");

    // 60m + 15m <= 100m -> approved (~60 m north)
    const ok = evaluateGpsCheck({
      lat: targetLat + 0.00054,
      lng: targetLng,
      accuracy: 15,
      sampledAtUtc: new Date(now.getTime() - 5000),
      serverNowUtc: now,
      isMockGps: false,
      targetLat,
      targetLng,
      radiusMeters: 100
    });
    expect(ok.outcome).toBe("approved");

    // Mock GPS -> wajib pending_review
    const mocked = evaluateGpsCheck({
      lat: targetLat,
      lng: targetLng,
      accuracy: 10,
      sampledAtUtc: now,
      serverNowUtc: now,
      isMockGps: true,
      targetLat,
      targetLng,
      radiusMeters: 100
    });
    expect(mocked.outcome).toBe("pending_review");
    expect(mocked.reasonCode).toBe("MOCK_GPS_DETECTED");

    // ~140m north with accuracy 10m -> d - a > 100m -> rejected (422)
    const out = evaluateGpsCheck({
      lat: targetLat + 0.00126,
      lng: targetLng,
      accuracy: 10,
      sampledAtUtc: now,
      serverNowUtc: now,
      isMockGps: false,
      targetLat,
      targetLng,
      radiusMeters: 100
    });
    expect(out.outcome).toBe("rejected");
    expect(out.httpStatus).toBe(422);

    // ~95m north with accuracy 12m -> irisan batas -> pending_review
    const border = evaluateGpsCheck({
      lat: targetLat + 0.00085,
      lng: targetLng,
      accuracy: 12,
      sampledAtUtc: now,
      serverNowUtc: now,
      isMockGps: false,
      targetLat,
      targetLng,
      radiusMeters: 100
    });
    expect(border.outcome).toBe("pending_review");
    expect(border.reasonCode).toBe("BORDERLINE_GPS");

    // Timestamp masa depan > 30 detik -> ditolak
    const future = evaluateGpsCheck({
      lat: targetLat,
      lng: targetLng,
      accuracy: 10,
      sampledAtUtc: new Date(now.getTime() + 60_000),
      serverNowUtc: now,
      isMockGps: false,
      targetLat,
      targetLng,
      radiusMeters: 100
    });
    expect(future.outcome).toBe("rejected");
    expect(future.reasonCode).toBe("GPS_SAMPLE_FUTURE_TIMESTAMP");
  });
});

describe("Validasi Foto JPEG, Penghapusan EXIF & Lampiran PDF (S-03)", () => {
  it("menghapus metadata EXIF GPS dari JPEG valid dan menolak file non-JPEG/resolusi kecil", () => {
    const rawWithExif = buildSyntheticJpeg({
      width: 800,
      height: 600,
      exifText: "Exif SECRET_GPS_COORDS_LAT_-2.129"
    });
    expect(rawWithExif.toString("ascii")).toContain("SECRET_GPS_COORDS");

    const cleaned = validateAndStripJpegExif(rawWithExif);
    expect(cleaned.width).toBe(800);
    expect(cleaned.height).toBe(600);
    expect(cleaned.strippedSegments).toBe(1);
    expect(cleaned.buffer.toString("ascii")).not.toContain("SECRET_GPS_COORDS");

    // File teks menyamar sebagai .jpg harus ditolak
    expect(() => validateAndStripJpegExif(Buffer.from("bukan gambar"))).toThrow();

    // Resolusi terlalu kecil (< 320px) ditolak
    const tinyJpg = buildSyntheticJpeg({ width: 64, height: 64 });
    expect(() => validateAndStripJpegExif(tinyJpg)).toThrow();

    // Lampiran PDF valid diterima
    const pdfRes = validateLeaveAttachment(Buffer.from("%PDF-1.4 dummy leave attachment"));
    expect(pdfRes.mimeType).toBe("application/pdf");
  });
});

describe("Mesin Status Harian (Termasuk Izin/Sakit Disetujui) & Ekspor XLSX Aman", () => {
  it("membedakan status izin_disetujui dan sakit_disetujui serta menjaga konsistensi persentase rekap", () => {
    const statusIzin = evaluateDailyStatus({
      workDateWib: "2026-12-22",
      todayWib: "2026-12-22",
      internshipStartDate: "2026-12-01",
      internshipEndDate: "2026-12-31",
      schedules: STANDARD_SCHEDULES,
      holidayDates: new Set(),
      hasPendingAttendanceEvent: false,
      hasPendingReviewRequest: false,
      hasPendingLeave: false,
      approvedLeaveType: "izin",
      hasApprovedIn: false,
      hasApprovedOut: false,
      effectiveInTimeUtc: null,
      effectiveOutTimeUtc: null,
      hasDailyLog: false,
      hasRejectedMandatoryItemWithoutReplacement: false
    });
    expect(statusIzin).toBe("izin_disetujui");

    // Uji 10 hari kerja + 1 hari sakit_disetujui (7 lengkap -> 7/10 = 70% jika leave dikeluarkan dari penyebut)
    const rows = [
      ...Array.from({ length: 7 }, (_, idx) => ({
        workDateWib: `2026-12-${String(idx + 1).padStart(2, "0")}`,
        todayWib: "2026-12-22",
        dailyStatus: "lengkap" as const,
        lateMinutes: idx < 2 ? 5 : 0
      })),
      { workDateWib: "2026-12-10", todayWib: "2026-12-22", dailyStatus: "menunggu_tinjauan" as const, lateMinutes: 0 },
      { workDateWib: "2026-12-11", todayWib: "2026-12-22", dailyStatus: "belum_lengkap" as const, lateMinutes: 0 },
      { workDateWib: "2026-12-14", todayWib: "2026-12-22", dailyStatus: "belum_tercatat" as const, lateMinutes: 0 },
      { workDateWib: "2026-12-15", todayWib: "2026-12-22", dailyStatus: "sakit_disetujui" as const, lateMinutes: 0 }
    ];
    const metrics = computeAttendanceSummary(rows, false);
    expect(metrics.scheduledPastDays).toBe(10);
    expect(metrics.completeDays).toBe(7);
    expect(metrics.approvedSakitDays).toBe(1);
    expect(metrics.completenessPercent).toBe(70);
  });

  it("menetralkan awalan karakter rumus (=1+1) pada ekspor XLSX", async () => {
    expect(sanitizeSpreadsheetText("=1+1")).toBe("'=1+1");
    expect(sanitizeSpreadsheetText("@SUM(A1)")).toBe("'@SUM(A1)");

    const buf = await generateAttendanceXlsxBuffer([
      {
        workDateWib: "2026-12-22",
        internCode: "PKL-001",
        internName: "=1+1",
        unitName: "ICT Non-ERP",
        mentorName: "Pak Ridha",
        locationName: "Kantor Pusat",
        effectiveInWib: "08:02:00",
        effectiveOutWib: "17:01:00",
        dailyStatus: "lengkap",
        lateMinutes: 0,
        isCorrected: false,
        hasDailyLog: true,
        leaveStatusLabel: null
      }
    ]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf as unknown as ExcelJS.Buffer);
    const ws = wb.getWorksheet("Rekap Presensi");
    expect(ws?.rowCount).toBe(2);
    expect(ws?.getCell("C2").value).toBe("'=1+1");
    expect(ws?.getCell("C2").formula).toBeUndefined();
  });
});
