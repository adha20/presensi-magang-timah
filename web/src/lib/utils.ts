import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const BULAN_PENDEK = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

const BULAN_PANJANG = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const HARI_PANJANG = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

export function formatTanggalPendek(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return `${d} ${BULAN_PENDEK[m - 1]} ${y}`;
}

export function formatTanggalPanjang(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  return `${d} ${BULAN_PANJANG[m - 1]} ${y}`;
}

export function formatHariTanggal(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayName = HARI_PANJANG[date.getUTCDay()];
  return `${dayName}, ${d} ${BULAN_PANJANG[m - 1]} ${y}`;
}

export function formatRentangPeriode(startIso: string, endIso: string): string {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  if (!sy || !ey) return `${startIso} – ${endIso}`;
  if (sy === ey && sm === em) {
    return `${sd} – ${ed} ${BULAN_PENDEK[em - 1]} ${ey}`;
  }
  if (sy === ey) {
    return `${sd} ${BULAN_PENDEK[sm - 1]} – ${ed} ${BULAN_PENDEK[em - 1]} ${ey}`;
  }
  return `${sd} ${BULAN_PENDEK[sm - 1]} ${sy} – ${ed} ${BULAN_PENDEK[em - 1]} ${ey}`;
}

export function formatRentangPeriodePanjang(startIso: string, endIso: string): string {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  if (!sy || !ey) return `${startIso} – ${endIso}`;
  if (sy === ey && sm === em) {
    return `${sd} – ${ed} ${BULAN_PANJANG[em - 1]} ${ey}`;
  }
  if (sy === ey) {
    return `${sd} ${BULAN_PANJANG[sm - 1]} – ${ed} ${BULAN_PANJANG[em - 1]} ${ey}`;
  }
  return `${sd} ${BULAN_PANJANG[sm - 1]} ${sy} – ${ed} ${BULAN_PANJANG[em - 1]} ${ey}`;
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

const REVIEW_CATEGORY_LABELS: Record<string, string> = {
  gps_inaccurate: "GPS kurang akurat",
  borderline_gps: "GPS dekat batas radius",
  mock_gps: "Terdeteksi simulasi GPS",
  face_verification: "Kendala verifikasi wajah",
  forgot_checkout: "Lupa presensi pulang",
  network_error: "Jaringan terputus",
  field_assignment_change: "Perpindahan lokasi",
  camera_unavailable: "Kendala kamera",
};

export function formatReviewReasonCategory(category?: string | null): string {
  if (!category) return "-";
  return REVIEW_CATEGORY_LABELS[category] ?? category;
}

export function buildAvailableAttendanceDates(
  attendanceDays: Array<{ date: string }>,
  todayWib: string
): Array<{ value: string; label: string }> {
  const set = new Set<string>();
  if (todayWib) set.add(todayWib);
  for (const d of attendanceDays) {
    if (d.date) set.add(d.date);
  }
  const sorted = Array.from(set).sort((a, b) => b.localeCompare(a));
  return sorted.map((iso) => ({
    value: iso,
    label: iso === todayWib ? `Hari ini (${formatTanggalPendek(iso)})` : formatTanggalPendek(iso),
  }));
}

export function formatJamTitik(hhmm?: string | null): string {
  if (!hhmm) return "—";
  return hhmm.replace(":", ".");
}

export function formatNowWibTime(): string {
  const now = new Date();
  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  return formatted.replace(":", ".");
}

export function getCurrentDateIsoWib(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function getAvatarPalette(seed: string): { bg: string; text: string } {
  const palettes = [
    { bg: "#E0ECFF", text: "#2052A0" },
    { bg: "#DCF4F0", text: "#08695F" },
    { bg: "#FCE9D4", text: "#985623" },
    { bg: "#EAE7FC", text: "#6353A6" },
    { bg: "#F7E4EB", text: "#914061" },
    { bg: "#E9EDF3", text: "#364F73" },
  ];
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 997;
  }
  return palettes[Math.abs(hash) % palettes.length];
}

