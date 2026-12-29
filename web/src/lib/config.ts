/**
 * Feature flags proyek — terhubung ke API /api/v1/* dan Supabase PostgreSQL.
 */
export function getTodayWibIso(): string {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "12";
  const d = parts.find((p) => p.type === "day")?.value ?? "28";
  return `${y}-${m}-${d}`;
}

export const APP_CONFIG = {
  /** Tanggal acuan fallback sebelum /api/v1/me selesai dimuat */
  SIMULATION_TODAY_WIB: getTodayWibIso(),
  SIMULATION_NOW_TIME_WIB: "08.00",
  /** FR-27: Izin & sakit dasar */
  ENABLE_FR27_LEAVES: true,
  /** P2: Halaman simulasi pendaftaran wajah (non-biometrik, demonstrasi UI saja) */
  ENABLE_P2_FACE_DEMO: true,
  /** Label kantor utama di bilah atas */
  DEFAULT_OFFICE_LABEL: "Kantor Pusat, Pangkalpinang",
  /** Mode data — menggunakan Backend API & Supabase PostgreSQL */
  USE_MOCK_DATA: false,
} as const;
