# Sistem Presensi & Monitoring Magang PT TIMAH Tbk

Repositori monorepo terpadu dengan pemisahan aplikasi sesuai standar industri: **Backend REST API (`backend/`)**, **Web Dashboard Admin & Mentor (`web/`)**, **Aplikasi Mobile Peserta (`mobile/`)**, **Database + RLS + Private Storage (`supabase/`)**, serta microservice opsional **Verifikasi Wajah P2 (`face-service/`)**.

---

## Struktur Repositori & Pembagian `.env` (Standar Industri)

Setiap aplikasi terisolasi di foldernya sendiri sehingga **rahasia server (`SUPABASE_SERVICE_ROLE_KEY`, kunci Face++) hanya berada di `backend/`**, tidak pernah menyentuh kode browser (`web/`) ataupun aplikasi HP (`mobile/`). Kedua frontend (Web & Mobile) berkomunikasi ke satu Backend API `/api/v1/*` yang sama menggunakan token Supabase Auth (`Authorization: Bearer`).

```text
presensi-magang-timah/
├── package.json                  # Orkestrator root (jalankan backend + web + mobile bersamaan)
├── backend/                      # [PORT 3000 / Vercel Root: backend] REST API /api/v1/* + Domain + Tests
│   ├── src/
│   │   ├── app/
│   │   │   ├── route.ts          # GET / -> JSON status API (tanpa HTML Web UI)
│   │   │   └── api/v1/...        # Seluruh Route Handlers Backend (Auth, GPS Haversine, EXIF, Face++, XLSX/PDF)
│   │   ├── lib/
│   │   │   ├── domain/           # Logika bisnis murni (Haversine, WIB, JPEG EXIF strip, status machine)
│   │   │   └── server/           # Auth guard (Bearer & cookie), RBAC, rate-limit, idempotency, Face++, audit
│   │   └── middleware.ts         # Pengaturan CORS (OPTIONS & Access-Control-Allow-Origin) untuk Web & Mobile
│   ├── tests/                    # Suite unit & integration test Vitest Backend
│   ├── .env.example              # Salin menjadi backend/.env.local (isi key Supabase Server & Face++)
│   └── .env.local                # [DIABAIKAN GIT] Env rahasia khusus Server Backend
├── web/                          # [PORT 3001 / Vercel Root: web] Frontend Dashboard Admin & Mentor
│   ├── src/
│   │   ├── app/                  # Halaman /login, /admin/*, /mentor/* (murni UI tanpa server secrets)
│   │   ├── components/
│   │   └── lib/web-api-adapter.ts# Klien API Web ke NEXT_PUBLIC_API_BASE_URL dengan Bearer token
│   ├── .env.example              # Salin menjadi web/.env.local (HANYA key publik NEXT_PUBLIC_*)
│   └── .env.local                # [DIABAIKAN GIT] URL/Anon Supabase + NEXT_PUBLIC_API_BASE_URL
├── mobile/                       # [Expo SDK 58] Aplikasi Mobile Peserta Magang (Android/iOS)
│   ├── .env.example              # Salin menjadi mobile/.env (HANYA key publik EXPO_PUBLIC_*)
│   └── .env                      # [DIABAIKAN GIT] Env khusus HP/Mobile
├── face-service/                 # [PORT 8000 | OPSIONAL] Microservice Python FastAPI + Face++ P2
│   └── .env.example              # Salin menjadi face-service/.env bila menyalakan service Python lokal
├── supabase/
│   ├── migrations/               # Jalankan berurutan 001..006 di Supabase SQL Editor
│   └── seed_demo.sql             # Unit, lokasi Kantor Pusat / Site, jadwal kerja, hari libur
└── scripts/
    ├── dev-all.mjs               # Menjalankan backend (:3000) + web (:3001) + mobile + face opsional
    ├── seed-demo-users.ts        # Seeder akun simulasi ke Supabase Auth
    └── smoke-test-live.ts        # Uji end-to-end Backend + Supabase asli
```

---

## Panduan Setup Awal (Dari Nol Setelah `git clone` / `git pull`)

### 1. Prasyarat
- **Node.js** v20+ / v22+ dan **npm**
- Proyek **Supabase** (region disarankan **Singapore / `ap-southeast-1`**)
- Aplikasi **Expo Go** di HP Android/iOS (untuk tes Mobile)

### 2. Siapkan Database Supabase (1x)
Buka **Supabase Dashboard → SQL Editor**, jalankan secara berurutan:
1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_rls.sql`
3. `supabase/migrations/003_storage.sql`
4. `supabase/migrations/004_p1_p2_full.sql`
5. `supabase/migrations/005_performance_indexes.sql`
6. `supabase/migrations/006_user_delete_constraints.sql`
7. `supabase/seed_demo.sql`

### 3. Instal Dependensi
Dari **folder root `presensi-magang-timah`**:

```bat
npm run install:all
```

Atau per aplikasi sesuai peran:
- Backend saja: `npm --prefix backend install`
- Web saja: `npm --prefix web install`
- Mobile saja: `npm --prefix mobile install`

### 4. Buat & Isi `.env` Sesuai Peran

#### A. Backend Server (`backend/.env.local`)
Salin `backend/.env.example` menjadi `backend/.env.local` lalu isi:
- `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` *(khusus `backend/`)*
- `FACE_VERIFICATION_ENABLED=true`, `FACEPP_API_KEY`, `FACEPP_API_SECRET` *(jika memakai biometrik wajah Face++)*

#### B. Web Frontend (`web/.env.local`)
Salin `web/.env.example` menjadi `web/.env.local` lalu isi (**tanpa key rahasia server**):
```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=isi-anon-key-anda
NEXT_PUBLIC_API_BASE_URL=http://localhost:3000
```

#### C. Mobile App (`mobile/.env`)
Salin `mobile/.env.example` menjadi `mobile/.env` lalu isi IP LAN laptop tempat Backend berjalan (cek lewat `ipconfig`):
```env
EXPO_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxx.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=isi-anon-key-anda
EXPO_PUBLIC_API_BASE_URL=http://<IPv4_LAPTOP_BACKEND>:3000
```

### 5. Seeder Akun Simulasi (1x per proyek Supabase)
Setelah `backend/.env.local` terisi:
```bat
npm run seed:demo
```
Akun demo tersedia (kata sandi: `DemoPassword123!`): `admin@timah-demo.local`, `mentor@timah-demo.local`, `peserta-a@timah-demo.local`, `peserta-b@timah-demo.local`.

---

## Cara Menjalankan di Lokal

### Jalankan Semua Sekaligus (Backend + Web + Mobile)
```bat
npm run dev
```
- **Backend API:** `http://localhost:3000` (juga bisa diakses HP di `http://<IP_LAN>:3000`)
- **Web Dashboard:** `http://localhost:3001`
- **Mobile Expo:** scan QR Code di terminal memakai Expo Go

### Jalankan Terpisah Sesuai Peran
- **Backend saja:** `npm run dev:backend` (`http://localhost:3000/api/v1/health`)
- **Web Dashboard saja:** `npm run dev:web` (`http://localhost:3001`)
- **Mobile App saja:** `npm run dev:mobile`
- **FastAPI Wajah opsional:** `npm run dev:face` (`http://127.0.0.1:8000`)

---

## Cara Deploy Terpisah ke Vercel (Standar Industri)

Kamu dapat men-deploy **Backend (`backend/`)** dan **Web (`web/`)** menjadi **2 project Vercel terpisah** dari repository yang sama:

1. **Vercel Project 1 — Backend API (`presensi-api`):**
   - **Root Directory:** pilih **`backend`**
   - **Environment Variables:** isi seluruh key dari `backend/.env.example` (jangan isi `FACE_FASTAPI_URL` jika tidak host Python FastAPI online).
   - Membuka `/` hanya mengembalikan JSON status API (tanpa HTML Web UI); semua rute `/api/v1/*` melayani Web maupun Mobile.
2. **Vercel Project 2 — Web Dashboard (`presensi-web`):**
   - **Root Directory:** pilih **`web`**
   - **Environment Variables:** cukup 3 key publik dari `web/.env.example` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, dan `NEXT_PUBLIC_API_BASE_URL=https://<domain-vercel-backend>.vercel.app`).
3. **Mobile App (`mobile/.env` / tombol Ubah IP):**
   - Arahkan `EXPO_PUBLIC_API_BASE_URL` ke `https://<domain-vercel-backend>.vercel.app`.

---

## Perintah Pengujian & Verifikasi

| Perintah | Kegunaan |
| :--- | :--- |
| `npm run typecheck` | Type-check TypeScript di `backend/`, `web/`, dan `mobile/` (`tsc --noEmit`) |
| `npm test` | Menjalankan seluruh unit & route test Vitest di `backend/tests/` |
| `npm run build` | Build produksi Next.js untuk `backend/` dan `web/` |
| `npm run build:backend` | Build produksi khusus `backend/` |
| `npm run build:web` | Build produksi khusus `web/` |
| `npm run smoke:live` | Smoke test API langsung ke Backend lokal (`:3000`) + Supabase |
