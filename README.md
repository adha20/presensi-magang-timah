# Sistem Presensi & Monitoring Magang PT TIMAH Tbk

Repositori terpadu untuk aplikasi **Mobile Peserta Magang (Expo / React Native)**, **Web Dashboard Mentor & Admin (Next.js App Router)**, **Backend API (`/api/v1/*` Next.js Route Handlers)**, dan **Database + Security + Private Storage (Supabase PostgreSQL, Auth, RLS, Storage)**.

---

## Struktur Repositori

```text
presensi-magang-timah/
├── package.json                # Orkestrator root (jalankan web + mobile bersamaan)
├── docs/
│   ├── KONTRAK_FRONTEND.md     # Kontrak API lengkap untuk tim Web & Mobile
│   └── ARSITEKTUR_BACKEND_DB.md# Arsitektur Backend, Skema DB, RLS, & Private Storage
├── scripts/
│   ├── dev-all.mjs             # Menjalankan Next.js + Expo Metro di satu terminal
│   ├── seed-demo-users.ts      # Seeder akun demo melalui Supabase Auth Admin API
│   └── smoke-test-live.ts      # Uji end-to-end Backend + Supabase + XLSX + EXIF strip
├── supabase/
│   ├── migrations/
│   │   ├── 001_schema.sql      # 16 tabel, relasi FK, trigger anti-overlap & audit immutable
│   │   ├── 002_rls.sql         # RLS + pencabutan hak tulis langsung klien (S-01)
│   │   └── 003_storage.sql     # Private bucket 'attendance-evidence' (non-publik)
│   └── seed_demo.sql           # Unit, lokasi Kantor Pusat / Site, jadwal kerja, hari libur
├── web/                        # Web Dashboard (Next.js 15) + Backend API (/api/v1/*)
└── mobile/                     # Aplikasi Mobile Peserta Magang (React Native / Expo SDK 58)
```

---

## Prasyarat & Setup Awal

1. **Node.js** disarankan v20+ / v22+ (diperlukan untuk menjalankan `--experimental-strip-types` pada script seeder/smoke test) dan **npm**.
2. Proyek **Supabase** (region disarankan **Singapore / ap-southeast-1** untuk latensi rendah ke Indonesia):
   - Jalankan SQL Editor di Supabase secara berurutan:
     1. `supabase/migrations/001_schema.sql`
     2. `supabase/migrations/002_rls.sql`
     3. `supabase/migrations/003_storage.sql`
     4. `supabase/seed_demo.sql`
3. **Konfigurasi Environment Variables** (jangan pernah commit `.env` atau `.env.local`):
   - Salin `web/.env.example` menjadi `web/.env.local`, lalu isi `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY`.
   - Salin `mobile/.env.example` menjadi `mobile/.env`, lalu isi `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, dan `EXPO_PUBLIC_API_BASE_URL=http://<IP_LAN_LAPTOP>:3000` (tanpa memasukkan `SUPABASE_SERVICE_ROLE_KEY`).
4. **Instal Dependensi Web & Mobile:**

   ```bash
   npm run install:all
   ```

5. **Buat Akun Simulasi Demo di Supabase Auth:**

   ```bash
   npm run seed:demo
   ```

---

## Menjalankan Aplikasi

Jalankan Web Dashboard (`http://localhost:3000`), Backend API (`/api/v1/*`), dan Expo Metro Server sekaligus dalam satu terminal:

```bash
npm run dev
```

Atau jalankan secara terpisah:

- Web Dashboard + Backend API saja: `npm run dev:web` (menggunakan `next dev -H 0.0.0.0` agar dapat diakses dari HP satu jaringan Wi-Fi)
- Mobile Expo saja: `npm run dev:mobile`

> **Catatan uji di HP Android fisik:** pastikan HP dan laptop Backend terhubung pada Wi-Fi/Hotspot yang sama dan port `3000` terbuka, atau ubah URL API pada layar login Mobile melalui menu pengaturan server. Cek koneksi cepat dari browser HP lewat `http://<IP_LAN>:3000/api/v1/health`.

---

## Akun Simulasi Demo

Setelah menjalankan `npm run seed:demo`, gunakan akun berikut (kata sandi sama: `DemoPassword123!`):

| Peran | Email | Platform |
| :--- | :--- | :--- |
| **Admin** | `admin@timah-demo.local` | Web Dashboard (`http://localhost:3000/login`) |
| **Mentor** | `mentor@timah-demo.local` | Web Dashboard (`http://localhost:3000/login`) |
| **Peserta A** | `peserta-a@timah-demo.local` | Mobile App (Expo Go) |
| **Peserta B** | `peserta-b@timah-demo.local` | Mobile App (Expo Go) |

---

## Perintah Pengujian & Verifikasi

| Perintah | Kegunaan |
| :--- | :--- |
| `npm run typecheck` | Type-check TypeScript di `web/` dan `mobile/` (`tsc --noEmit`) |
| `npm test` | Menjalankan unit & route test Vitest pada `web/tests/` |
| `npm run build` | Build produksi Next.js untuk Web Dashboard + Backend API |
| `npm run smoke:live` | Smoke test API langsung ke server lokal + Supabase (saat `npm run dev:web` berjalan) |

---

## Dokumentasi Lanjutan

- **[Kontrak API Frontend (`docs/KONTRAK_FRONTEND.md`)](docs/KONTRAK_FRONTEND.md)** — Referensi lengkap seluruh endpoint `/api/v1/*`, format header/body, kode error HTTP, aturan alur Mobile, dan pemetaan fitur Web Dashboard.
- **[Arsitektur Backend & Database (`docs/ARSITEKTUR_BACKEND_DB.md`)](docs/ARSITEKTUR_BACKEND_DB.md)** — Rincian implementasi Haversine GPS, sanitasi foto JPEG & EXIF strip, aturan hari kerja WIB (`<= 3 hari kerja` & pembekuan `+1 hari kerja`), idempotensi, ekspor XLSX aman, skema PostgreSQL, RLS, dan Private Storage signed URL.
