import type { AttendanceEventRow, DailyStatus } from "@/types/api";
import { COLORS } from "@/theme/tokens";

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];
const SHORT_MONTHS = ["JAN", "FEB", "MAR", "APR", "MEI", "JUN", "JUL", "AGU", "SEP", "OKT", "NOV", "DES"];
const DAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

export function formatWibDateLong(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${DAYS[dt.getUTCDay()] ?? ""}, ${d} ${MONTHS[m - 1] ?? m} ${y}`;
}

export function formatDateTile(dateStr: string): { month: string; day: string; weekday: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { month: "—", day: "—", weekday: dateStr };
  }
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    month: SHORT_MONTHS[m - 1] ?? "",
    day: String(d).padStart(2, "0"),
    weekday: DAYS[dt.getUTCDay()] ?? ""
  };
}

export function formatUtcToWibTime(utcIso: string | null | undefined): string {
  if (!utcIso) return "—";
  const dt = new Date(utcIso);
  if (Number.isNaN(dt.getTime())) return "—";
  const shifted = new Date(dt.getTime() + 7 * 60 * 60 * 1000);
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hh}.${mm}`;
}

export function resolveEffectiveTimeLabel(
  events: AttendanceEventRow[],
  effectiveId: string | null,
  eventType: "in" | "out"
): string {
  const ev =
    events.find((e) => e.id === effectiveId) ??
    events.find((e) => e.event_type === eventType && e.validation_status !== "rejected");
  if (!ev) return "—";
  return formatUtcToWibTime(
    ev.source === "correction" && ev.claimed_time_utc ? ev.claimed_time_utc : ev.server_time_utc
  );
}

export function getDailyStatusBadge(status: DailyStatus): {
  label: string;
  fg: string;
  bg: string;
} {
  switch (status) {
    case "lengkap":
      return { label: "Lengkap", fg: COLORS.success, bg: COLORS.successBg };
    case "sudah_masuk":
      return { label: "Sudah masuk", fg: COLORS.teal, bg: "#E5F6F8" };
    case "menunggu_tinjauan":
      return { label: "Menunggu tinjauan", fg: COLORS.warning, bg: COLORS.warningBg };
    case "izin_disetujui":
      return { label: "Izin Disetujui", fg: COLORS.navy, bg: COLORS.highlight };
    case "sakit_disetujui":
      return { label: "Sakit Disetujui", fg: COLORS.navy, bg: COLORS.highlight };
    case "perlu_perbaikan":
      return { label: "Perlu perbaikan", fg: COLORS.danger, bg: COLORS.dangerBg };
    case "belum_lengkap":
      return { label: "Belum lengkap", fg: COLORS.warning, bg: COLORS.warningBg };
    case "tidak_terjadwal":
      return { label: "Hari libur", fg: COLORS.textSecondary, bg: COLORS.highlight };
    case "belum_tercatat":
    default:
      return { label: "Belum masuk", fg: COLORS.textSecondary, bg: COLORS.highlight };
  }
}

export function getDecisionBadge(status: "pending" | "approved" | "rejected") {
  if (status === "approved") {
    return { label: "Disetujui", fg: COLORS.success, bg: COLORS.successBg };
  }
  if (status === "rejected") {
    return { label: "Ditolak", fg: COLORS.danger, bg: COLORS.dangerBg };
  }
  return { label: "Ditinjau", fg: COLORS.warning, bg: COLORS.warningBg };
}
