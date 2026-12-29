# Sistem Presensi & Monitoring Magang PT TIMAH Tbk

Repositori terpadu untuk aplikasi **Mobile Peserta Magang (Expo / React Native SDK 58)**, **Web Dashboard Mentor & Admin (Next.js 15 App Router)**, **Backend API (`/api/v1/*` Next.js Route Handlers)**, **Database + Security + Private Storage (Supabase PostgreSQL, Auth, RLS, Storage)**, serta microservice opsional **Verifikasi Wajah P2 (Python FastAPI + Face++)**.

---

## Struktur Repositori & Pembagian File `.env` (Standar Industri)

Setiap aplikasi memiliki folder & file `.env` sendiri agar **rahasia server (`SUPABASE_SERVICE_ROLE_KEY`) terisolasi dari aplikasi Mobile & browser**:

```text
presensi-magang-timah/
├── package.json                  # Orkestrator root (jalankan web + mobile bersamaan)
├── docs/
│   ├── KONTRAK_FRONTEND.md       # Kontrak API lengkap untuk tim Web & Mobile
│   └── ARSITEKTUR_BACKEND_DB.md  # Arsitektur Backend, Skema DB, RLS, & Private Storage
├── scripts/
│   ├── dev-all.mjs               # Menjalankan Next.js + Expo Metro di satu terminal
│   ├── seed-demo-users.ts        # Seeder akun demo melalui Supabase Auth Admin API
│   └── smoke-test-live.ts        # Uji end-to-end Backend + Supabase + XLSX + EXIF strip
├── supabase/
│   ├── migrations/
│   │   ├── 001_schema.sql        # 16 tabel inti, relasi FK, trigger anti-overlap & audit immutable
│   │   ├── 002_rls.sql           # RLS + pencabutan hak tulis langsung klien (S-01)
│   │   ├── 003_storage.sql       # Private bucket 'attendance-evidence' (non-publik)
│   │   └── 004_p1_p2_full.sql    # Skema progress_percent, tasks (L-01), notifications (L-03), evaluations (L-05), P2 face
│   └── seed_demo.sql             # Unit, lokasi Kantor Pusat / Site, jadwal kerja, hari libur
├── web/                          # Web Dashboard + Backend API (/api/v1/*)
│   ├── .env.example              # Salin menjadi web/.env.local (isi URL, Anon Key, Service Role Key)
│   └── .env.local                # [DIABAIKAN GIT] Env khusus Web & Backend Server
├── mobile/                       # Aplikasi Mobile Peserta Magang (Expo Go)
│   ├── .env.example              # Salin menjadi mobile/.env (HANYA key publik EXPO_PUBLIC_*)
│   └── .env                      # [DIABAIKAN GIT] Env khusus HP/Mobile (TANPA SERVICE_ROLE_KEY!)
└── face-service/                 # [OPSIONAL P2] Microservice Python FastAPI + Face++ REST API
    └── .env.example              # Salin menjadi face-service/.env bila mengaktifkan P2
```

---

## Panduan Setup Awal (Dari Nol Setelah `git clone` / `git pull`)

### 1. Prasyarat
- **Node.js** disarankan v20+ / v22+ dan **npm**.
- Proyek **Supabase** (disarankan region **Singapore / `ap-southeast-1`** untuk latensi rendah ke Indonesia).
- Aplikasi **Expo Go** di HP Android/iOS (untuk mengetes Mobile App secara langsung).

### 2. Siapkan Database Supabase (Cukup 1x oleh penanggung jawab DB)
Buka **Supabase Dashboard -> SQL Editor**, lalu jalankan file SQL berikut secara berurutan:
1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_rls.sql`
3. `supabase/migrations/003_storage.sql`
4. `supabase/migrations/004_p1_p2_full.sql`
5. `supabase/seed_demo.sql`

### 3. Instal Dependensi Proyek
Buka terminal di **folder root repositori (`presensi-magang-timah`)**.

> **Penting:** Jangan hanya mengetik `npm install` polos di root, karena daftar library ada di dalam folder `web/` dan `mobile/`.

- **Instal Web & Mobile sekaligus (direkomendasikan):**
  ```bat
  npm run install:all
  ```
- **Jika hanya mengerjakan Web Dashboard saja:**
  ```bat
  npm --prefix web install
  ```
- **Jika hanya mengerjakan Mobile App saja:**
  ```bat
  npm --prefix mobile install
  ```

### 4. Buat & Isi File `.env` Sesuai Kebutuhan Peranmu

Ambil nilai **Project URL**, **`anon` / publishable key**, dan **`service_role` key** dari **Supabase Dashboard -> Project Settings -> API**.

#### A. Untuk Web Dashboard & Backend (`web/.env.local`)
Salin `web/.env.example` menjadi `web/.env.local`:
- **Command Prompt (`cmd`):**
  ```bat
  copy web\.env.example web\.env.local
  ```
- **PowerShell:**
  ```powershell
  Copy-Item web\.env.example web\.env.local
  ```
Lalu buka `web/.env.local` dan isi minimal 3 baris wajib ini:
```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=isi-anon-key-anda
SUPABASE_SERVICE_ROLE_KEY=isi-service-role-key-anda
```

#### B. Untuk Aplikasi Mobile (`mobile/.env`) *(lewati bila hanya membuka Web)*
Cari dulu IP LAN laptop Backend (misal `192.168.1.10`) menggunakan perintah `ipconfig` (lihat bagian **IPv4 Address** pada Wi-Fi/Hotspot yang aktif).

Salin `mobile/.env.example` menjadi `mobile/.env`:
- **Command Prompt (`cmd`):**
  ```bat
  copy mobile\.env.example mobile\.env
  ```
- **PowerShell:**
  ```powershell
  Copy-Item mobile\.env.example mobile\.env
  ```
Lalu buka `mobile/.env` dan isi:
```env
EXPO_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=isi-anon-key-anda
EXPO_PUBLIC_API_BASE_URL=http://<IPv4_LAPTOP_BACKEND>:3000
```
> **Peringatan Keamanan (`S-02`):** Jangan pernah menaruh `SUPABASE_SERVICE_ROLE_KEY` ke dalam `mobile/.env` dan jangan pakai `http://localhost:3000` karena `localhost` di HP merujuk ke HP itu sendiri.

### 5. Buat Akun Simulasi Demo di Supabase Auth (Cukup 1x per proyek Supabase)
Setelah `web/.env.local` terisi dan script SQL pada langkah 2 sudah selesai, jalankan dari root:

```bat
npm run seed:demo
```

Akun simulasi berikut otomatis tersedia (kata sandi sama: **`DemoPassword123!`**):

| Peran | Email | Aplikasi Akses |
| :--- | :--- | :--- |
| **Admin** | `admin@timah-demo.local` | Web Dashboard |
| **Mentor** | `mentor@timah-demo.local` | Web Dashboard |
| **Peserta A** | `peserta-a@timah-demo.local` | Mobile App (Expo Go) |
| **Peserta B** | `peserta-b@timah-demo.local` | Mobile App (Expo Go) |

---

## Cara Menjalankan & Mengakses Aplikasi

### Skenario 1 — Menjalankan Web Dashboard + Backend API Saja
Cocok untuk tim Web atau saat menguji endpoint API `/api/v1/*`:

```bat
npm run dev:web
```
*(Perintah ini menjalankan Next.js dengan `next dev -H 0.0.0.0` agar tetap bisa dihubungi HP satu jaringan Wi-Fi.)*

**Cara akses Web Dashboard:**
1. Buka browser di laptop ke **`http://localhost:3000`** (otomatis mengarah ke **`/login`**).
2. Masuk memakai akun **Admin** (`admin@timah-demo.local`) atau **Mentor** (`mentor@timah-demo.local`) dengan kata sandi `DemoPassword123!`.
   - Halaman Admin: `http://localhost:3000/admin` (akun, penempatan, lokasi & radius, jadwal, tukar mentor, daftar wajah P2, log audit, rekap).
   - Halaman Mentor: `http://localhost:3000/mentor` (ringkasan bimbingan, tinjauan koreksi/GPS `/mentor/reviews`, izin/sakit `/mentor/leaves`, jurnal `/mentor/journals`, ekspor Excel/PDF `/mentor/reports`).
   - Cek kesehatan server API cepat: buka `http://localhost:3000/api/v1/health` -> harus tampil JSON status `"ok"` dan jam `WIB`.

*(Akun `peserta-*` ditolak masuk ke Web Dashboard karena hak akses peserta hanya melalui Aplikasi Mobile.)*

---

### Skenario 2 — Menjalankan Web + Mobile Expo Sekaligus (Tes di HP Fisik)
Pastikan **HP fisik dan laptop Backend berada di jaringan Wi-Fi / Hotspot yang sama**.

Jalankan dari folder root:
```bat
npm run dev
```
Terminal akan menampilkan status `[WEB] http://localhost:3000`, alamat **`[API HP] http://<IP_LAN>:3000`**, dan **QR Code Expo Metro**.

**Cara akses Aplikasi Mobile di HP Android/iOS:**
1. Pastikan nilai `EXPO_PUBLIC_API_BASE_URL` di `mobile/.env` sama dengan `[API HP]` yang tampil di terminal.
2. **Tes koneksi dari browser HP terlebih dahulu** dengan membuka `http://<IP_LAN>:3000/api/v1/health`. Pastikan muncul JSON `{"status":"ok",...}` *(jika loading terus/gagal, periksa Wi-Fi atau izinkan port TCP `3000` di Windows Defender Firewall)*.
3. Buka aplikasi **Expo Go** di HP, lalu **Scan QR Code** yang tampil di terminal laptop.
4. Di layar awal Aplikasi Mobile:
   - Ketuk **Masuk ke akun**.
   - Jika IP laptop berubah karena ganti Wi-Fi, ketuk **Ubah IP** di kotak `Server API`, masukkan `http://<IP_LAN_BARU>:3000`, ketuk **Simpan alamat server**, lalu ketuk **Tes koneksi**.
   - Pilih tombol cepat **Peserta A** / **Peserta B** (atau ketik email & password `DemoPassword123!`), lalu ketuk **Masuk**.

*(Alternatif bila server Web/Backend sudah dijalankan oleh orang lain dan kamu hanya ingin menyalakan bundler Mobile: gunakan `npm run dev:mobile`.)*

---

### Skenario 3 — Mengaktifkan Microservice Wajah P2 FastAPI + Face++ (Opsional)
Secara default verifikasi biometrik P2 berada pada mode aman nonaktif (`FACE_VERIFICATION_ENABLED=false`). Jika ingin menyalakan service Python FastAPI ([face-service/README.md](face-service/README.md)):

```bat
cd face-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
```
Lalu aktifkan `FACE_VERIFICATION_ENABLED=true` dan `FACE_FASTAPI_URL=http://127.0.0.1:8000` di `web/.env.local`, dan jalankan dari root pada terminal terpisah:
```bat
npm run dev:face
```

---

## Perintah Pengujian & Verifikasi

| Perintah | Kegunaan |
| :--- | :--- |
| `npm run typecheck` | Type-check TypeScript di `web/` dan `mobile/` (`tsc --noEmit`) |
| `npm test` | Menjalankan seluruh unit & route test Vitest di `web/tests/` |
| `npm run build` | Build produksi Next.js untuk Web Dashboard + Backend API |
| `npm run smoke:live` | Smoke test API langsung ke server lokal + Supabase (saat `npm run dev:web` menyala) |

---

## Troubleshooting Cepat

| Gejala / Error | Penyebab & Cara Mengatasi |
| :--- | :--- |
| `Module not found: Can't resolve '@supabase/ssr'` | Paket di `web/` belum terinstal (atau lupa install setelah `git pull`). Jalankan `npm run install:all` dari root (atau `npm install` di dalam folder `web/`). |
| `'expo' is not recognized` saat `npm run dev` | Folder `mobile/node_modules` belum terinstal. Jalankan `npm run install:all` dari root. Jika cuma butuh web, jalankan `npm run dev:web`. |
| `'Copy-Item'` / `'Remove-Item'` `is not recognized` | Kamu memakai **Command Prompt (`cmd`)**, bukan PowerShell. Gunakan `copy` untuk menyalin file dan `rmdir /s /q <folder>` untuk menghapus folder. |
| `ECONNRESET` / `EPERM` saat `npm run install:all` | Koneksi terputus saat mengunduh `mobile/` (paket `react-native` besar). Tutup tab VS Code di folder itu, lalu di CMD jalankan: `rmdir /s /q mobile\node_modules` lalu `npm --prefix mobile install --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000`. |
| Mobile `"Status belum diketahui"` / gagal login | Laptop dan HP tidak di Wi-Fi yang sama, alamat IP di `mobile/.env` berbeda dengan IPv4 laptop (`ipconfig`), atau Windows Firewall memblokir port `3000`. Cek dulu lewat browser HP: `http://<IP_LAN>:3000/api/v1/health`. |

---

## Dokumentasi Lanjutan

- **[Kontrak API Frontend (`docs/KONTRAK_FRONTEND.md`)](docs/KONTRAK_FRONTEND.md)** — Referensi lengkap seluruh endpoint `/api/v1/*`, format header/body, kode error HTTP, aturan alur Mobile, dan pemetaan fitur Web Dashboard.
- **[Arsitektur Backend & Database (`docs/ARSITEKTUR_BACKEND_DB.md`)](docs/ARSITEKTUR_BACKEND_DB.md)** — Rincian implementasi Haversine GPS, sanitasi foto JPEG & EXIF strip, aturan hari kerja WIB (`<= 3 hari kerja` & pembekuan `+1 hari kerja`), idempotensi, ekspor XLSX/PDF aman, rate limit, skema PostgreSQL (`001`–`004`), RLS, Private Storage signed URL, serta modul P1/P2.
