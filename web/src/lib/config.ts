/**
 * Feature flags proyek — selaras dengan PROJECT_CONTEXT.md.
 * FR-27 (Izin/sakit dasar) dan P2 (Simulasi pendaftaran wajah) dapat
 * dinyalakan/dimatikan terpisah tanpa memengaruhi alur inti P0.
 */
export const APP_CONFIG = {
  /** Tanggal acuan simulasi dashboard (selaras dengan Figma: Rabu, 23 Des 2026) */
  SIMULATION_TODAY_WIB: "2026-12-23",
  SIMULATION_NOW_TIME_WIB: "16.15",
  /** FR-27: Calon tambahan demo (Izin & sakit dasar) */
  ENABLE_FR27_LEAVES: true,
  /** P2: Halaman simulasi pendaftaran wajah (non-biometrik, demonstrasi UI saja) */
  ENABLE_P2_FACE_DEMO: true,
  /** Label kantor utama di bilah atas */
  DEFAULT_OFFICE_LABEL: "Kantor Pusat, Pangkalpinang",
  /** Mode data — frontend only sampai backend API tersedia */
  USE_MOCK_DATA: true,
} as const;

