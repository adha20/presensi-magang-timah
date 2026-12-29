import ExcelJS from "exceljs";
import { DAILY_STATUS_LABELS, type DailyStatus } from "./status-machine";

/**
 * Ekspor Rekap Kehadiran ke XLSX (FR-24):
 * - Hanya memuat kolom rekap resmi sesuai SRS (tanpa koordinat GPS mentah, bukti foto,
 *   tautan Storage privat, alasan pribadi izin/sakit, maupun isi lengkap jurnal harian).
 * - Menetralkan teks berawalan =, +, -, @, tab, atau CR agar aman dari injeksi rumus Excel.
 */

export interface AttendanceExportRow {
  workDateWib: string;
  internCode: string;
  internName: string;
  unitName: string;
  mentorName: string;
  locationName: string;
  effectiveInWib: string | null;
  effectiveOutWib: string | null;
  dailyStatus: DailyStatus;
  lateMinutes: number;
  isCorrected: boolean;
  hasDailyLog: boolean;
  progressPercent?: number | null;
  leaveStatusLabel: string | null;
}

const FORMULA_TRIGGER_REGEX = /^[=+\-@\t\r]/;

/**
 * Memastikan string berawalan karakter rumus (=, +, -, @) tidak pernah
 * dievaluasi sebagai rumus saat dibuka di Excel / LibreOffice / Sheets.
 */
export function sanitizeSpreadsheetText(value: string | null | undefined): string {
  const raw = (value ?? "").toString();
  if (!raw) {
    return "";
  }
  if (FORMULA_TRIGGER_REGEX.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

export async function generateAttendanceXlsxBuffer(
  rows: AttendanceExportRow[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Sistem Presensi Magang PT TIMAH";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Rekap Presensi", {
    views: [{ state: "frozen", ySplit: 1 }]
  });

  sheet.columns = [
    { header: "Tanggal (WIB)", key: "workDateWib", width: 15 },
    { header: "Kode Peserta", key: "internCode", width: 16 },
    { header: "Nama Peserta", key: "internName", width: 26 },
    { header: "Unit", key: "unitName", width: 28 },
    { header: "Nama Mentor", key: "mentorName", width: 24 },
    { header: "Nama Lokasi Kerja", key: "locationName", width: 28 },
    { header: "Jam Masuk Efektif (WIB)", key: "effectiveInWib", width: 21 },
    { header: "Jam Pulang Efektif (WIB)", key: "effectiveOutWib", width: 21 },
    { header: "Status Harian", key: "dailyStatus", width: 18 },
    { header: "Menit Terlambat", key: "lateMinutes", width: 16 },
    { header: "Penanda Koreksi", key: "isCorrected", width: 16 },
    { header: "Kelengkapan Jurnal", key: "hasDailyLog", width: 19 },
    { header: "Progres (%)", key: "progressPercent", width: 14 },
    { header: "Status Izin/Sakit", key: "leaveStatusLabel", width: 20 }
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF19265A" }
  };
  headerRow.alignment = { vertical: "middle", horizontal: "left" };
  headerRow.height = 24;

  for (const row of rows) {
    const added = sheet.addRow({
      workDateWib: sanitizeSpreadsheetText(row.workDateWib),
      internCode: sanitizeSpreadsheetText(row.internCode),
      internName: sanitizeSpreadsheetText(row.internName),
      unitName: sanitizeSpreadsheetText(row.unitName),
      mentorName: sanitizeSpreadsheetText(row.mentorName),
      locationName: sanitizeSpreadsheetText(row.locationName),
      effectiveInWib: sanitizeSpreadsheetText(row.effectiveInWib ?? "-"),
      effectiveOutWib: sanitizeSpreadsheetText(row.effectiveOutWib ?? "-"),
      dailyStatus: sanitizeSpreadsheetText(DAILY_STATUS_LABELS[row.dailyStatus] ?? row.dailyStatus),
      lateMinutes: row.lateMinutes,
      isCorrected: row.isCorrected ? "Ya" : "Tidak",
      hasDailyLog: row.hasDailyLog ? "Tersedia" : "Belum",
      progressPercent:
        row.hasDailyLog && typeof row.progressPercent === "number"
          ? `${row.progressPercent}%`
          : "-",
      leaveStatusLabel: sanitizeSpreadsheetText(row.leaveStatusLabel ?? "-")
    });

    // Paksa sel teks menggunakan format "@" agar aplikasi spreadsheet memperlakukannya sebagai teks murni
    added.eachCell((cell, colNumber) => {
      if (colNumber !== 10) {
        cell.numFmt = "@";
      }
      cell.alignment = { vertical: "middle", horizontal: "left" };
    });
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
