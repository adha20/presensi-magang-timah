# Kontrak Integrasi Backend API untuk Frontend (Web & Mobile)

Dokumen ini menjadi acuan tunggal tim **Mobile App (React Native / Expo)** dan **Web Dashboard (Next.js App Router)** untuk berkomunikasi dengan Backend API `/api/v1/*` milik sistem **Presensi & Monitoring Magang PT TIMAH Tbk**.

---

## 1. Base URL & Cara Koneksi

- **Web Dashboard Next.js (`web/`):** Frontend Web dan Backend API berjalan pada origin yang sama, sehingga pemanggilan API cukup memakai path relatif `/api/v1/...` (contoh: `/api/v1/me`, `/api/v1/reports/attendance?format=xlsx`).
- **Mobile App Expo (`mobile/`):**
  - Jangan gunakan `http://localhost:3000` di perangkat Android/iOS fisik karena `localhost` merujuk ke perangkat itu sendiri.
  - Gunakan IP LAN laptop Backend pada port `3000`, misalnya `http://192.168.1.10:3000` (diatur lewat `EXPO_PUBLIC_API_BASE_URL` di `mobile/.env` atau input konfigurasi server di aplikasi Mobile).
  - Cek konektivitas awal menggunakan `GET /api/v1/health`.

---

## 2. Autentikasi, Session, & Konvensi Error HTTP

1. **Login via Supabase Auth (`@supabase/supabase-js`):**
   - Klien Web dan Mobile hanya memakai `SUPABASE_URL` dan `ANON_KEY` untuk `signInWithPassword({ email, password })` dan `signOut()`.
   - Pendaftaran publik dan ubah peran mandiri **ditutup** (`FR-01`, `FR-02`).
2. **Header Wajib ke `/api/v1/*` (kecuali `/api/v1/health`):**
   ```http
   Authorization: Bearer <supabase_access_token>
   ```
3. **Verifikasi Identitas & Peran Setelah Login (`GET /api/v1/me`):**
   - Backend membaca token Supabase, memeriksa kolom `profiles.is_active`, peran (`intern` / `mentor` / `admin`), serta masa periode magang (`not_started` / `active` / `grace_period` / `frozen_view_only`).
   - Web Portal hanya mengizinkan peran `mentor` atau `admin` (sesi `intern` di Web otomatis ditolak / dikeluarkan).
4. **Konvensi Kode Status HTTP:**
   - `200` / `201`: Berhasil (termasuk status presensi yang masuk antrean `pending_review`).
   - `401`: Sesi tidak ada / token tidak sah / kedaluwarsa (`UNAUTHORIZED`).
   - `403`: Akun nonaktif (`ACCOUNT_INACTIVE`), peran tidak berwenang (`FORBIDDEN`), atau akun sudah membeku pada mode `frozen_view_only` dan mencoba mutasi (`ACCOUNT_FROZEN_VIEW_ONLY`).
   - `409`: Konflik data (mis. email ganda, benturan periode/penugasan lapangan, kasus ganda pada tanggal & jenis peristiwa sama, versi optimistic lock `version` tidak cocok, atau `Idempotency-Key` dipakai ulang dengan isi berbeda).
   - `422`: Validasi input/aturan bisnis gagal (mis. lokasi di luar radius Haversine, pulang sebelum mengisi jurnal, foto bukan JPEG sah / > 2 MB, koreksi melewati batas 3 hari kerja 23.59 WIB).
   - `429`: Melebihi batas laju permintaan server (`RATE_LIMIT_EXCEEDED`, sertakan header `Retry-After`).
   - `500` / `503`: Kesalahan internal server / layanan basis data.
5. **Format Respons Error Standar:**
   ```json
   {
     "error": {
       "code": "JOURNAL_REQUIRED_BEFORE_CHECKOUT",
       "message": "Jurnal harian hari ini harus diisi dan disimpan terlebih dahulu sebelum melakukan presensi pulang."
     }
   }
   ```

---

## 3. Daftar Endpoint Umum & Peserta (Mobile)

| Metode & Rute | Peran | Kegunaan |
| :--- | :--- | :--- |
| `GET /api/v1/health` | Publik | Cek server hidup + tanggal/jam server `Asia/Jakarta` (`serverDateWib`, `serverTimeWib`, `serverTimeUtc`). |
| `GET /api/v1/me` | Semua peran aktif | Mengembalikan profil (`actor`), unit, jam server WIB, dan ringkasan periode + mode akses (`accessMode`, `graceUntilWib`). |
| `GET /api/v1/me/today` | `intern` | Sumber data utama Beranda Mobile: `primaryAction` (`check_in` \| `fill_journal` \| `check_out` \| `completed` \| `unavailable`), `unavailableReason`, status harian `todayStatus`, lokasi penugasan berlaku (dasar/lapangan), jadwal hari ini, mentor, dan daftar kasus terbuka. |
| `POST /api/v1/attendance/in` | `intern` | Catat presensi masuk reguler (`multipart/form-data` + header `Idempotency-Key`). |
| `POST /api/v1/logs` | `intern` | Simpan/perbarui Jurnal Harian (`application/json` + header `Idempotency-Key`). **Wajib disimpan sebelum `POST /api/v1/attendance/out`.** |
| `POST /api/v1/attendance/out` | `intern` | Catat presensi pulang reguler dengan foto baru + GPS (`multipart/form-data` + header `Idempotency-Key`). |
| `GET /api/v1/attendance` | `intern`, `mentor`, `admin` | Riwayat harian sesuai cakupan peran. Query: `dateFrom`, `dateTo`, `status`, `internId`, `mentorId`, `locationId`, `page`, `pageSize`. |
| `GET /api/v1/requests` | `intern` | Daftar pengajuan koreksi milik peserta sendiri. |
| `POST /api/v1/requests` | `intern` | Ajukan koreksi masuk/pulang (`application/json`, batas `<= 3 hari kerja` pukul `23.59 WIB`, jurnal wajib untuk koreksi pulang). |
| `GET /api/v1/leaves` | `intern` | Daftar pengajuan izin/sakit milik peserta sendiri. |
| `POST /api/v1/leaves` | `intern` | Ajukan Izin/Sakit bebas radius dengan lampiran wajib JPEG/PDF `<= 2 MB` (`multipart/form-data`). |

### Detail Kontrak Endpoint Inti Mobile

#### `POST /api/v1/attendance/in` dan `POST /api/v1/attendance/out`
- **Headers:** `Authorization: Bearer <token>`, `Idempotency-Key: <uuid_atau_kunci_unik>`
- **Body (`multipart/form-data`):**
  - `photo`: file JPEG langsung dari kamera (maksimal `2 MB`, dimensi minimal `320x320` px; EXIF dibersihkan di server).
  - `lat`: lintang GPS (`-90` s.d. `90`).
  - `lng`: bujur GPS (`-180` s.d. `180`).
  - `accuracy`: estimasi akurasi horizontal GPS dalam meter (`> 0`).
  - `sampled_at`: timestamp ISO UTC pengambilan sampel GPS (usia maks `60` detik, clock skew maks `30` detik).
  - `is_mock`: `"true"` atau `"false"`.
  - `reason` *(opsional)*: catatan bila lokasi terdeteksi mock / di tepi batas radius.
- **Aturan Respons:**
  - `d + a <= R` dan lolos validasi -> `201` dengan status `approved`.
  - Zona tepi (`d - a <= R < d + a`) atau `is_mock = true` -> `201` dengan status `pending_review` dan otomatis membuat antrean pada Mentor.
  - `d - a > R` (di luar area), GPS kedaluwarsa (`> 60` dtk), `accuracy > maxAccuracy` (`50` m), atau belum isi jurnal saat pulang -> `422`.
  - Mode `frozen_view_only` -> `403 ACCOUNT_FROZEN_VIEW_ONLY`.

#### `POST /api/v1/logs`
- **Headers:** `Authorization: Bearer <token>`, `Content-Type: application/json`, `Idempotency-Key: <uuid>`
- **Body JSON:**
  ```json
  {
    "attendanceDayId": "opsional-uuid",
    "workDateWib": "2026-12-28",
    "progressSummary": "Menyelesaikan endpoint laporan dan pengujian smoke test.",
    "progressPercent": 100,
    "obstacles": "Opsional kendala",
    "nextPlan": "Opsional rencana berikutnya"
  }
  ```

#### `POST /api/v1/requests`
- **Body JSON:**
  ```json
  {
    "type": "in",
    "date": "2026-12-28",
    "proposedTime": "08:05",
    "reasonCategory": "GPS Tidak Akurat",
    "reasonNote": "Sinyal GPS di dekat gerbang dermaga bergeser.",
    "parentRequestId": null,
    "journal": {
      "progressSummary": "Wajib diisi jika type = out dan jurnal hari tersebut belum ada"
    }
  }
  ```

#### `POST /api/v1/leaves`
- **Body (`multipart/form-data`):**
  - `leave_type`: `"izin"` \| `"sakit"`
  - `start_date`: `"YYYY-MM-DD"` (dalam periode magang)
  - `end_date`: `"YYYY-MM-DD"` (`>= start_date`, dalam periode magang)
  - `reason`: alasan wajib diisi
  - `attachment`: file JPEG atau PDF `<= 2 MB`

---

## 4. Daftar Endpoint Web Dashboard (Mentor & Admin)

### A. Tinjauan Kasus, Jurnal, Bukti Privat, & Ekspor (Mentor & Admin)

| Metode & Rute | Peran | Kegunaan |
| :--- | :--- | :--- |
| `GET /api/v1/reviews` | `mentor`, `admin` | Mengambil antrean `reviewRequests` dan `leaveRequests` sesuai cakupan (`mentor` hanya peserta bimbingannya; `admin` lintas semua unit). Mendukung query `status` & `internId`. |
| `POST /api/v1/reviews/{id}/decision` | `mentor` | Putus kasus GPS/koreksi. Body: `{ decision: "approved" \| "rejected", version: number, reason: string }`. Mengembalikan `409 VERSION_CONFLICT` jika `version` sudah berubah. |
| `POST /api/v1/leaves/{id}/decision` | `mentor` | Putus pengajuan izin/sakit. Body: `{ decision: "approved" \| "rejected", version: number, reason: string }`. Menyetujui tidak menciptakan jam masuk fiktif (`FR-27`). |
| `POST /api/v1/logs/{id}/comments` | `mentor` | Menambahkan komentar bertanggal Mentor tanpa mengubah isi jurnal. Body: `{ commentText: string }`. |
| `GET /api/v1/evidence/{id}/signed-url` | `intern` (pemilik), `mentor` (pembimbing aktif) | Menerbitkan `signedUrl` sementara (default `60` detik) dari Private Storage + menulis entri `audit_logs` (`evidence_accessed`). Admin default **ditolak** (`403`). |
| `GET /api/v1/reports/attendance` | `mentor`, `admin` | Mengembalikan JSON ringkasan, berkas Excel `.xlsx` (`?format=xlsx`), atau berkas PDF `.pdf` (`?format=pdf`). Query: `format`, `dateFrom`, `dateTo`, `unitId`, `status`, `internId`, `mentorId`, `locationId`. |
| `GET /api/v1/reports/map` | `mentor`, `admin` | Mengembalikan titik lokasi acuan presensi serta jarak & akurasi Haversine untuk tinjauan peta (`L-04`, dukung filter `unitId`). |
| `GET /api/v1/tasks` | `intern`, `mentor`, `admin` | Daftar tugas terstruktur sesuai cakupan peran (`L-01`). |
| `POST /api/v1/tasks` | `mentor` | Membuat tugas baru `{ internshipId, title, description?, priority?, dueDate? }` (`L-01`). |
| `PATCH /api/v1/tasks/{id}` | `intern`, `mentor` | Peserta memperbarui status (`todo` \| `in_progress` \| `submitted`) & menautkan `linkedDailyLogId`; Mentor memperbarui rincian tugas. |
| `POST /api/v1/tasks/{id}/decision` | `mentor` | Mengesahkan tugas selesai (`completed`) atau mengembalikan untuk revisi (`revision`) dengan optimistic lock `version` + `feedback`. |
| `GET /api/v1/notifications` | Semua peran aktif | Mengambil daftar notifikasi aman milik pengguna aktif (`L-03`). |
| `PATCH /api/v1/notifications/{id}/read` | Semua peran aktif | Menandai 1 notifikasi sebagai sudah dibaca. |
| `POST /api/v1/notifications/read-all` | Semua peran aktif | Menandai seluruh notifikasi pengguna aktif sebagai sudah dibaca. |
| `POST /api/v1/admin/notifications/dispatch-reminders` | `mentor`, `admin` | Mengirim pengingat pulang/jurnal aman (tanpa foto/alasan pribadi) kepada peserta berstatus `sudah_masuk`. |
| `GET /api/v1/evaluations` | `intern`, `mentor`, `admin` | Daftar evaluasi akhir (`intern` hanya melihat evaluasi berstatus `published`, `L-05`). |
| `POST /api/v1/evaluations` | `mentor` | Menyimpan/memperbarui draf evaluasi akhir (skor 0–100 + `summaryNotes`). |
| `POST /api/v1/evaluations/{id}/publish` | `mentor` | Menerbitkan evaluasi akhir kepada peserta + mengirim notifikasi aman. |
| `POST /api/v1/face/verify` | Semua peran aktif | Endpoint uji pencocokan wajah 1:1 + liveness (`P2`) via FastAPI / Face++ dengan fallback aman. |

### B. Administrasi Data Master & Audit (Admin)

| Metode & Rute | Peran | Kegunaan |
| :--- | :--- | :--- |
| `GET /api/v1/admin/units` | `admin`, `mentor` | Daftar unit organisasi beserta kebijakan `count_approved_leave_in_denominator`. |
| `GET /api/v1/admin/users` | `admin` | Daftar profil pengguna lintas semua unit (mendukung query `?role=` dan `?unitId=`). |
| `POST /api/v1/admin/users` | `admin` | Membuat akun Auth + profil. Body: `{ email, password, fullName, role, unitId, internCode? }`. Menolak email ganda (`409`). |
| `PATCH /api/v1/admin/users/{id}` | `admin` | Ubah `fullName`, `email`, `password`, `isActive`, `unitId`, `internCode`. |
| `DELETE /api/v1/admin/users/{id}` | `admin` | Hapus akun Auth + profil (menolak hapus diri sendiri `409` & mentor yang masih membimbing peserta `409`). |
| `GET /api/v1/admin/internships` | `admin`, `mentor` | Daftar penempatan magang lengkap dengan `intern`, `mentor`, `unit`, `base_location`. |
| `POST /api/v1/admin/internships` | `admin` | Membuat penempatan magang baru `{ internId, mentorId, unitId?, baseLocationId, startDate, endDate }`. Trigger DB menolak periode bertumpang tindih (`409`). |
| `PATCH /api/v1/admin/internships/{id}` | `admin` | Perbarui periode, mentor (`transferMentor` memindahkan kasus terbuka + mencatat audit), unit, atau lokasi dasar. |
| `GET /api/v1/admin/locations` | semua peran aktif | Daftar lokasi kantor & lapangan terdaftar. |
| `POST /api/v1/admin/locations` | `admin` | Tambah lokasi `{ unitId?, name, latitude, longitude, radiusMeters, maxGpsAccuracyMeters?, isActive? }`. |
| `PATCH /api/v1/admin/locations/{id}` | `admin` | Ubah nama, koordinat, radius, atau status aktif lokasi + naikkan `version`. |
| `DELETE /api/v1/admin/locations/{id}` | `admin` | Hapus lokasi yang belum digunakan penempatan (`409 LOCATION_IN_USE` bila masih terpakai). |
| `GET /api/v1/admin/schedules` | `admin`, `mentor` | Mengambil konfigurasi 7 hari kerja mingguan (`day_of_week` 1..7) lintas unit untuk Admin / unit Mentor. |
| `PATCH /api/v1/admin/schedules` | `admin` | Memperbarui jadwal `{ unitId?, applyToAllUnits?, items: [{ dayOfWeek, isWorkingDay, checkInTime, checkOutTime, lateToleranceMinutes }] }`. |
| `GET /api/v1/admin/holidays` | semua peran aktif | Daftar hari libur khusus unit. |
| `POST /api/v1/admin/holidays` | `admin` | Tambah hari libur `{ unitId?, applyToAllUnits?, holidayDate, description }`. |
| `DELETE /api/v1/admin/holidays?id={uuid}` | `admin` | Hapus hari libur berdasarkan query `id` (tambahkan `&scope=all` untuk hapus tanggal libur di semua unit). |
| `GET /api/v1/admin/assignments` | `admin`, `mentor` | Daftar penugasan lokasi lapangan sementara. |
| `POST /api/v1/admin/assignments` | `admin` | Tambah penugasan lokasi lapangan `{ internshipId, locationId, startDate, endDate }`. Trigger DB menolak tanggal di luar periode / benturan jadwal (`409`/`422`). |
| `DELETE /api/v1/admin/assignments/{id}` | `admin` | Hapus penugasan lokasi lapangan sementara beserta catatan audit. |
| `GET / POST / DELETE /api/v1/admin/face-enrollment` | `admin` | Kelola pendaftaran wajah awal P2 (mewajibkan `consentRecorded: true`, mendukung unggah JPEG atau mode simulasi aman) & cabut status. |
| `GET / POST /api/v1/admin/retention/purge` | `admin` | Tinjau (`GET`) atau jalankan penghapusan (`POST`) bukti kedaluwarsa dari Private Storage (`S-06`). |
| `GET /api/v1/admin/audit-logs` | `admin` | Membaca 100 entri terbaru tabel `audit_logs` beserta identitas pelaku. |

---

## 5. Mesin Status Harian (Single Source of Truth)

Evaluasi status harian (`attendance_days.daily_status`) mengikuti prioritas dari atas ke bawah pada `web/src/lib/domain/status-machine.ts`:

1. `tidak_terjadwal` — di luar rentang `start_date..end_date`, hari non-kerja mingguan, atau hari libur unit.
2. `menunggu_tinjauan` — masih ada pengajuan koreksi/GPS atau izin/sakit berstatus `pending`.
3. `izin_disetujui` — ada pengajuan izin yang telah `approved` untuk tanggal terkait.
4. `sakit_disetujui` — ada pengajuan sakit yang telah `approved` untuk tanggal terkait.
5. `lengkap` — masuk & pulang sama-sama sah (`approved`), jam pulang `>` jam masuk, dan jurnal harian tersimpan.
6. `perlu_perbaikan` — ada peristiwa/pengajuan yang `rejected` dan belum memiliki pengganti sah.
7. `sudah_masuk` — tanggal berjalan hari ini (`todayWib`), masuk sudah sah, belum pulang.
8. `belum_lengkap` — tanggal sudah lewat dan hanya sebagian data sah/jurnal belum lengkap.
9. `belum_tercatat` — hari kerja hingga hari ini tanpa transaksi presensi maupun pengajuan.
