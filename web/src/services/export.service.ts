import * as XLSX from "xlsx";
import type { AttendanceRowDTO } from "@/types/domain";
import {
  getDailyStatusLabel,
  sanitizeSpreadsheetCell,
} from "@/lib/attendance-rules";
import { formatJamTitik, formatTanggalPendek } from "@/lib/utils";

/**
 * Ekspor XLSX client-side sesuai urutan kolom PROJECT_CONTEXT.md §10.
 * Mengecualikan koordinat mentah, foto, URL privat, token, alasan pribadi izin/sakit, dan isi penuh jurnal.
 * Menyimpan teks berawalan =, +, -, @ sebagai string aman.
 */
export function generateAttendanceXlsx(
  rows: AttendanceRowDTO[],
  filenamePrefix: string
): { rowCount: number; filename: string } {
  const sheetRows = rows.map((r) => ({
    "Tanggal (WIB)": formatTanggalPendek(r.day.date),
    "Kode Peserta": sanitizeSpreadsheetCell(r.intern.internCode ?? "-"),
    "Nama Peserta": sanitizeSpreadsheetCell(r.intern.fullName),
    Unit: sanitizeSpreadsheetCell(r.unit.name),
    "Nama Mentor": sanitizeSpreadsheetCell(r.mentor.fullName),
    "Nama Lokasi Kerja": sanitizeSpreadsheetCell(
      `${r.location.name}, ${r.location.region}`
    ),
    "Jam Masuk Efektif (WIB)": formatJamTitik(r.day.effectiveInTime),
    "Jam Pulang Efektif (WIB)": formatJamTitik(r.day.effectiveOutTime),
    "Status Harian": r.day.leaveStatus
      ? r.day.leaveStatus === "sakit"
        ? "Sakit"
        : "Izin"
      : getDailyStatusLabel(r.day.dailyStatus),
    "Menit Terlambat": r.day.lateMinutes,
    "Penanda Koreksi": r.day.isCorrected ? "Ya" : "Tidak",
    "Kelengkapan Jurnal": r.day.hasJournal ? "Tersedia" : "Belum",
    "Status Izin/Sakit": r.day.leaveStatus
      ? `${r.day.leaveStatus === "sakit" ? "Sakit" : "Izin"} (${
          r.day.leaveRequestStatus === "approved"
            ? "Disetujui"
            : r.day.leaveRequestStatus === "rejected"
            ? "Ditolak"
            : "Menunggu"
        })`
      : "-",
  }));

  const worksheet = XLSX.utils.json_to_sheet(sheetRows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Rekap Presensi");

  const filename = `${filenamePrefix}.xlsx`;
  XLSX.writeFile(workbook, filename);

  return { rowCount: sheetRows.length, filename };
}

