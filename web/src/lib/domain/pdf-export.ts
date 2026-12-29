import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  DAILY_STATUS_LABELS,
  type AttendanceSummaryMetrics
} from "./status-machine";
import type { AttendanceExportRow } from "./xlsx-export";

/**
 * Ekspor Rekap Kehadiran ke PDF (L-04):
 * - Menggunakan dataset & perhitungan ringkasan yang sama persis dengan ekspor XLSX (FR-24).
 * - Tidak pernah memuat koordinat mentah, foto bukti, URL privat, alasan pribadi izin/sakit,
 *   maupun isi lengkap jurnal.
 */
function toWinAnsiSafe(text: string | null | undefined): string {
  const raw = (text ?? "").toString();
  // Ganti karakter di luar WinAnsi agar font Helvetica standar pdf-lib tidak melempar encoding error
  return raw
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function truncateText(str: string, maxChars: number): string {
  if (str.length <= maxChars) return str;
  return `${str.slice(0, Math.max(0, maxChars - 3))}...`;
}

export async function generateAttendancePdfBuffer(params: {
  rows: AttendanceExportRow[];
  summary: AttendanceSummaryMetrics;
  generatedAtWib: string;
  dateFrom?: string | null;
  dateTo?: string | null;
}): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.setTitle("Rekap Presensi Magang PT TIMAH Tbk");
  doc.setCreator("Sistem Presensi Magang PT TIMAH");

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  // A4 Landscape: 841.89 x 595.28 pt
  const pageWidth = 841.89;
  const pageHeight = 595.28;
  const marginX = 32;
  const contentWidth = pageWidth - marginX * 2;

  const navy = rgb(0.098, 0.149, 0.353); // #19265A
  const teal = rgb(0.012, 0.604, 0.655); // #039AA7
  const slateText = rgb(0.22, 0.27, 0.35);
  const mutedText = rgb(0.42, 0.48, 0.56);
  const borderColor = rgb(0.84, 0.87, 0.91);
  const rowAltBg = rgb(0.968, 0.976, 0.988);

  const columns = [
    { label: "Tanggal", width: 64 },
    { label: "Kode", width: 58 },
    { label: "Nama Peserta", width: 112 },
    { label: "Unit / Lokasi", width: 120 },
    { label: "Mentor", width: 88 },
    { label: "Masuk", width: 50 },
    { label: "Pulang", width: 50 },
    { label: "Status Harian", width: 92 },
    { label: "Telat", width: 38 },
    { label: "Jurnal", width: 58 },
    { label: "Progres", width: 47 }
  ];

  const rowsPerPage = 19;
  const totalPages = Math.max(1, Math.ceil(params.rows.length / rowsPerPage));

  for (let pageIdx = 0; pageIdx < totalPages; pageIdx += 1) {
    const page = doc.addPage([pageWidth, pageHeight]);
    let y = pageHeight - 36;

    // Header band
    page.drawRectangle({
      x: marginX,
      y: y - 40,
      width: contentWidth,
      height: 44,
      color: navy
    });
    page.drawText("PT TIMAH TBK - REKAP PRESENSI PESERTA MAGANG", {
      x: marginX + 14,
      y: y - 16,
      size: 12,
      font: fontBold,
      color: rgb(1, 1, 1)
    });
    const periodLabel =
      params.dateFrom || params.dateTo
        ? `Periode: ${params.dateFrom ?? "awal"} s.d. ${params.dateTo ?? "akhir"}`
        : "Periode: Semua tanggal tercatat";
    page.drawText(
      toWinAnsiSafe(`${periodLabel}  |  Dicetak: ${params.generatedAtWib}  |  Halaman ${pageIdx + 1}/${totalPages}`),
      {
        x: marginX + 14,
        y: y - 32,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.84, 0.9, 0.98)
      }
    );
    y -= 56;

    // Ringkasan metrik (halaman 1 saja)
    if (pageIdx === 0) {
      const pctText =
        params.summary.completenessPercent !== null
          ? `${params.summary.completenessPercent}%`
          : "Tidak ada jadwal";
      const summaryLine = `Hari terjadwal: ${params.summary.scheduledPastDays}   |   Lengkap: ${params.summary.completeDays} (${pctText})   |   Izin disetujui: ${params.summary.approvedIzinDays}   |   Sakit disetujui: ${params.summary.approvedSakitDays}   |   Menunggu tinjauan: ${params.summary.pendingReviewDays}   |   Terlambat: ${params.summary.lateDays} hari`;

      page.drawRectangle({
        x: marginX,
        y: y - 22,
        width: contentWidth,
        height: 24,
        color: rgb(0.92, 0.96, 0.99),
        borderColor: teal,
        borderWidth: 0.6
      });
      page.drawText(toWinAnsiSafe(summaryLine), {
        x: marginX + 10,
        y: y - 14,
        size: 8.5,
        font: fontBold,
        color: navy
      });
      y -= 34;
    }

    // Table Header
    page.drawRectangle({
      x: marginX,
      y: y - 20,
      width: contentWidth,
      height: 22,
      color: rgb(0.93, 0.95, 0.97),
      borderColor,
      borderWidth: 0.5
    });
    let colX = marginX + 6;
    for (const col of columns) {
      page.drawText(col.label, {
        x: colX,
        y: y - 13,
        size: 8.5,
        font: fontBold,
        color: navy
      });
      colX += col.width;
    }
    y -= 22;

    const slice = params.rows.slice(pageIdx * rowsPerPage, (pageIdx + 1) * rowsPerPage);
    for (let rIdx = 0; rIdx < slice.length; rIdx += 1) {
      const r = slice[rIdx];
      const rowHeight = 20;
      if (rIdx % 2 === 1) {
        page.drawRectangle({
          x: marginX,
          y: y - rowHeight + 2,
          width: contentWidth,
          height: rowHeight,
          color: rowAltBg
        });
      }
      page.drawLine({
        start: { x: marginX, y: y - rowHeight + 2 },
        end: { x: marginX + contentWidth, y: y - rowHeight + 2 },
        thickness: 0.4,
        color: borderColor
      });

      const statusText = `${DAILY_STATUS_LABELS[r.dailyStatus] ?? r.dailyStatus}${r.isCorrected ? " (K)" : ""}`;
      const cells = [
        r.workDateWib,
        truncateText(toWinAnsiSafe(r.internCode), 10),
        truncateText(toWinAnsiSafe(r.internName), 20),
        truncateText(toWinAnsiSafe(`${r.locationName}`), 22),
        truncateText(toWinAnsiSafe(r.mentorName), 16),
        r.effectiveInWib ? r.effectiveInWib.slice(0, 5) : "-",
        r.effectiveOutWib ? r.effectiveOutWib.slice(0, 5) : "-",
        truncateText(toWinAnsiSafe(statusText), 17),
        `${r.lateMinutes}m`,
        r.hasDailyLog ? "Tersedia" : "Belum",
        r.hasDailyLog && typeof r.progressPercent === "number" ? `${r.progressPercent}%` : "-"
      ];

      let cx = marginX + 6;
      for (let cIdx = 0; cIdx < columns.length; cIdx += 1) {
        page.drawText(cells[cIdx] ?? "-", {
          x: cx,
          y: y - 12,
          size: 8,
          font: fontRegular,
          color: slateText
        });
        cx += columns[cIdx].width;
      }

      y -= rowHeight;
    }

    page.drawText(
      "Dokumen resmi sistem presensi (tidak memuat foto bukti, koordinat GPS mentah, tautan privat, atau alasan pribadi).",
      {
        x: marginX,
        y: 18,
        size: 7.5,
        font: fontRegular,
        color: mutedText
      }
    );
  }

  const pdfBytes = await doc.save();
  return Buffer.from(pdfBytes);
}
