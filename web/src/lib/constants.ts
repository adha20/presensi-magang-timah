import type { DailyStatus, RequestStatus } from "@/types/domain";

export const STATUS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "Semua status" },
  { value: "hadir", label: "Hadir hari ini" },
  { value: "lengkap", label: "Lengkap" },
  { value: "sudah_masuk", label: "Sudah masuk" },
  { value: "menunggu_tinjauan", label: "Ditinjau" },
  { value: "terlambat", label: "Terlambat" },
  { value: "izin_disetujui", label: "Izin disetujui" },
  { value: "sakit_disetujui", label: "Sakit disetujui" },
  { value: "izin_sakit", label: "Semua izin / sakit" },
  { value: "perlu_perbaikan", label: "Perlu perbaikan" },
  { value: "belum_tercatat", label: "Belum tercatat" },
];

export const DAILY_STATUS_STYLES: Record<
  DailyStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  lengkap: {
    label: "Lengkap",
    bg: "#E1F5EB",
    text: "#11735F",
    dot: "#169672",
  },
  menunggu_tinjauan: {
    label: "Ditinjau",
    bg: "#FFF3DB",
    text: "#915609",
    dot: "#E49B29",
  },
  sudah_masuk: {
    label: "Sudah masuk",
    bg: "#EDF4FE",
    text: "#1654AC",
    dot: "#3976C5",
  },
  izin_disetujui: {
    label: "Izin disetujui",
    bg: "#E2F7F9",
    text: "#087180",
    dot: "#039AA7",
  },
  sakit_disetujui: {
    label: "Sakit disetujui",
    bg: "#E2F7F9",
    text: "#087180",
    dot: "#039AA7",
  },
  perlu_perbaikan: {
    label: "Perlu perbaikan",
    bg: "#FFEEEF",
    text: "#C93B2F",
    dot: "#E96657",
  },
  belum_lengkap: {
    label: "Belum lengkap",
    bg: "#FFF3DB",
    text: "#915609",
    dot: "#F0A33A",
  },
  belum_tercatat: {
    label: "Belum tercatat",
    bg: "#E9EDF3",
    text: "#566680",
    dot: "#8090A7",
  },
  tidak_terjadwal: {
    label: "Tidak terjadwal",
    bg: "#F4F6FA",
    text: "#728198",
    dot: "#9DADCB",
  },
};

export const REQUEST_STATUS_STYLES: Record<
  RequestStatus,
  { label: string; bg: string; text: string; dot: string }
> = {
  pending: {
    label: "Menunggu",
    bg: "#FFF3DB",
    text: "#915609",
    dot: "#E49B29",
  },
  approved: {
    label: "Disetujui",
    bg: "#E1F5EB",
    text: "#11735F",
    dot: "#169672",
  },
  rejected: {
    label: "Ditolak",
    bg: "#FFEEEF",
    text: "#C93B2F",
    dot: "#E96657",
  },
};

export const DAY_LABELS = [
  { iso: 1, short: "Sen", full: "Senin" },
  { iso: 2, short: "Sel", full: "Selasa" },
  { iso: 3, short: "Rab", full: "Rabu" },
  { iso: 4, short: "Kam", full: "Kamis" },
  { iso: 5, short: "Jum", full: "Jumat" },
  { iso: 6, short: "Sab", full: "Sabtu" },
  { iso: 7, short: "Min", full: "Minggu" },
];

export const AVAILABLE_SIMULATION_DATES = [
  { value: "2026-12-23", label: "23 Des 2026" },
  { value: "2026-12-22", label: "22 Des 2026" },
  { value: "2026-12-21", label: "21 Des 2026" },
  { value: "2026-12-18", label: "18 Des 2026" },
];

