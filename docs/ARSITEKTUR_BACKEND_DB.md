# Arsitektur Backend API, Database PostgreSQL, & Keamanan (Supabase)

Dokumen ini merangkum desain teknis pada lapisan **Backend / API Developer (Node.js — Next.js Route Handlers)** serta **Database & Security Engineer (Supabase — PostgreSQL, Auth, Storage)** di repositori `presensi-magang-timah`.

---

## 1. Tanggung Jawab Backend / API Developer (Next.js Route Handlers)

Seluruh logika domain dan aturan bisnis dijalankan secara otoritatif di sisi server pada folder `web/src/lib/domain/`, `web/src/lib/server/`, dan `web/src/app/api/v1/`:

1. **Validasi Sesi, Status Akun, & Peran (`web/src/lib/server/auth-guard.ts`):**
   - `requireActor` memverifikasi token Bearer Supabase melalui client Admin (`getSupabaseAdmin()`), lalu membaca peran dan status aktif langsung dari tabel `public.profiles` (klien tidak pernah dipercaya menentukan perannya).
   - Akun dengan `is_active = false` ditolak dengan HTTP `403`.
   - `getInternPlacementContext` mengambil penempatan aktif, jadwal unit 7 hari, serta hari libur unit untuk mengevaluasi `resolveAccountAccessMode`.

2. **Perhitungan Jarak Haversine & Validasi GPS (`web/src/lib/domain/haversine.ts`):**
   - Jari-jari bumi `6_371_000` meter pada `calculateHaversineMeters(lat1, lng1, lat2, lng2)` menghasilkan jarak permukaan bumi dalam meter (dibulatkan 2 desimal).
   - `evaluateGpsCheck` memeriksa berurutan:
     1. Rentang koordinat valid (`lat` `-90..90`, `lng` `-180..180`) dan `accuracy > 0`.
     2. Usia sampel GPS `<= 60` detik (`MAX_GPS_SAMPLE_AGE_SECONDS`) dan toleransi clock skew ke depan `<= 30` detik (`MAX_GPS_FUTURE_SKEW_SECONDS`).
     3. Akurasi horizontal `<= maxAccuracyMeters` (default `50` m).
     4. Sinyal mock GPS (`is_mock = true`) -> otomatis menjadi `pending_review` untuk ditinjau Mentor.
     5. Aturan jarak vs radius `R`:
        - `d + a <= R` -> `approved` (otomatis diterima).
        - `d - a > R` -> `rejected` (`422 OUTSIDE_RADIUS`).
        - Seluruh kondisi batas irisan (`d - a <= R < d + a`) -> `pending_review` agar peserta dapat mengukur ulang atau mengirim untuk tinjauan Mentor.

3. **Validasi Berkas JPEG & Penghapusan Metadata EXIF (`web/src/lib/domain/image-jpeg.ts`):**
   - `validateAndStripJpegExif` memeriksa magic bytes JPEG (`FF D8 FF`), membatasi ukuran maksimal `2 MB` (`MAX_EVIDENCE_BYTES`), memverifikasi struktur segmen gambar utuh (`SOF`, `SOS`, `EOI`), mewajibkan dimensi minimal `320 x 320` px (`MIN_JPEG_WIDTH_PX`, `MIN_JPEG_HEIGHT_PX`), serta **menghapus seluruh segmen metadata** `APP1..APP15` (EXIF GPS/kamera, XMP) dan `COM` sebelum disimpan ke Storage.
   - `validateLeaveAttachment` memvalidasi lampiran Izin/Sakit hanya boleh berupa `image/jpeg` bersih (EXIF dihapus) atau `application/pdf` sah (`%PDF-`, maksimal `2 MB`).

4. **Zona Waktu WIB, Batas Koreksi <= 3 Hari Kerja, & Pembekuan +1 Hari Kerja Malam (`web/src/lib/domain/time-wib.ts`):**
   - Seluruh timestamp disimpan di PostgreSQL dalam **UTC**, sedangkan penanggalan kerja, jam batas, dan tampilan menggunakan `Asia/Jakarta` (`UTC+7` WIB).
   - `addWorkingDays` menghitung maju hari kerja unit berdasarkan `schedules.is_working_day` serta melewati `holidays`.
   - `canSubmitCorrectionForDate` menegakkan batas pengajuan koreksi maksimal `<= 3 hari kerja` setelah tanggal kerja pukul `23:59:59 WIB`, sekaligus memblokir pengajuan pada akun yang sudah membeku.
   - `resolveAccountAccessMode` menerapkan pembekuan otomatis pada `+1 hari kerja` setelah `internships.end_date` pukul `23:59:59 WIB`:
     - Selama hari kelonggaran (`grace_period`), presensi masuk baru ditutup tetapi akun masih bisa menyelesaikan koreksi tersisa.
     - Setelah `freezesAtUtc` terlewati, mode berubah otomatis menjadi `frozen_view_only` (semua endpoint tulis mengembalikan HTTP `403 ACCOUNT_FROZEN_VIEW_ONLY`; peserta tetap bisa melihat riwayat dan jurnal secara read-only).
   - `calculateLatenessMinutes` menghitung keterlambatan dengan rumus $\lceil \max(0, T_m - T_j - T_t) / 60 \rceil$.

5. **Anti-Duplikasi Permintaan (`web/src/lib/server/idempotency.ts`):**
   - Menggunakan tabel `public.request_keys` berdasarkan kunci komposit `(actor_id, operation, idempotency_key)` dengan masa retensi `24 jam`.
   - Kunci sama + hash isi (`request_hash` SHA-256) identik -> mengembalikan `response_snapshot` yang sama (`status_code`) tanpa menulis transaksi ganda.
   - Kunci sama + hash isi berbeda -> ditolak dengan `409 IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`.

6. **Pembuat Laporan Excel `.xlsx` & PDF `.pdf` Aman (`web/src/lib/domain/xlsx-export.ts`, `web/src/lib/domain/pdf-export.ts`):**
   - Memakai `ExcelJS` dan `pdf-lib` di server untuk menghasilkan buffer `.xlsx` atau `.pdf` melalui `GET /api/v1/reports/attendance?format=xlsx|pdf`.
   - Kolom terbatas pada rekap resmi (`Tanggal (WIB)`, `Kode Peserta`, `Nama Peserta`, `Unit`, `Nama Mentor`, `Nama Lokasi Kerja`, `Jam Masuk/Pulang Efektif (WIB)`, `Status Harian`, `Menit Terlambat`, `Penanda Koreksi`, `Kelengkapan Jurnal`, `Progres (%)`, `Status Izin/Sakit`) tanpa membocorkan koordinat mentah, foto, URL privat, alasan pribadi izin/sakit, maupun isi penuh jurnal.
   - `sanitizeSpreadsheetText` memberi prefiks kutip tunggal `'` pada teks berawalan `=`, `+`, `-`, `@`, `\t`, atau `\r` untuk mencegah formula injection.

7. **Keamanan Laju Permintaan, Retensi Bukti, & Modul P1/P2:**
   - **Rate Limiter Sliding-Window (`web/src/lib/server/rate-limit.ts`):** Membatasi permintaan berulang per aktor/IP (`429 RATE_LIMIT_EXCEEDED` + `Retry-After`) dan mencatat penolakan ke `audit_logs` tanpa menyertakan payload sensitif (`S-04`).
   - **Pembersihan Retensi (`S-06`, `/api/v1/admin/retention/purge`):** Menghapus berkas bukti dari Private Storage ketika `retention_expires_at` terlewati serta menandai `deleted_at`.
   - **Fitur Lanjutan P1 (`L-01`..`L-05`):** Penugasan terstruktur (`tasks`), notifikasi aman dalam aplikasi (`notifications`), peta titik lokasi & ekspor PDF (`reports/map`, `pdf-export.ts`), serta rubrik evaluasi akhir (`final_evaluations` yang baru terlihat peserta setelah `published`).
   - **Verifikasi Wajah & Liveness P2 (`11.2`, `face-service/` & `web/src/lib/server/face-service.ts`):** Jembatan Python FastAPI + Face++ REST API (`/detect` & `/compare`) opsional saat `FACE_VERIFICATION_ENABLED=true`, dengan fallback aman ke jalur simulasi / `pending_review` bila kredensial atau service belum aktif.

---

## 2. Arsitektur Database PostgreSQL (`001_schema.sql` & `004_p1_p2_full.sql`)

Basis data terdiri atas **21 tabel** relasional (16 tabel inti P0 + 5 tabel lanjutan P1/P2) yang memisahkan konfigurasi master, transaksi presensi, antrean tinjauan, penugasan/evaluasi/notifikasi, biometrik P2, idempotensi, dan jejak audit:

| No | Tabel | Peran & Constraint Integritas Kunci |
| :---: | :--- | :--- |
| 1 | `units` | Unit kerja beserta kebijakan penyebut izin/sakit (`count_approved_leave_in_denominator`). |
| 2 | `profiles` | Profil user terkait `auth.users(id)`, `role` (`intern`, `mentor`, `admin`), `unit_id`, `intern_code` unik, `is_active`. |
| 3 | `locations` | Titik koordinat kantor/lapangan (`latitude`, `longitude`), `radius_meters > 0`, `max_gps_accuracy_meters`, `version`. |
| 4 | `internships` | Penempatan peserta–mentor–unit–lokasi dasar–periode. Trigger `trg_check_internship_overlap` menolak periode tumpang tindih untuk peserta yang sama (`23505`). |
| 5 | `schedules` | Jadwal per hari (`day_of_week` 1..7), unik per `(unit_id, day_of_week)`, dengan constraint `check_out_time > check_in_time`. |
| 6 | `holidays` | Tanggal libur khusus unit, unik per `(unit_id, holiday_date)`. |
| 7 | `location_assignments` | Penugasan lapangan sementara per `internship_id`. Trigger `trg_check_location_assignment` memastikan rentang tanggal di dalam periode magang dan tidak tumpang tindih. |
| 8 | `evidence` | Metadata file foto presensi & lampiran izin (`kind`, `storage_bucket`, `storage_key` unik, `mime_type`, `sha256`, dimensi, retensi). |
| 9 | `attendance_days` | 1 baris per `(internship_id, work_date_wib)`. Menyimpan snapshot jadwal & lokasi saat hari itu, `daily_status` (9 status), pointer `effective_in_event_id`/`effective_out_event_id`, `late_minutes`, `is_corrected`. |
| 10 | `attendance_events` | Catatan transaksi masuk/pulang (`regular` / `correction`), `server_time_utc`, `claimed_time_utc`, `distance_m`, `accuracy_m`, `is_mock_gps`, `validation_status`, `evidence_id`. |
| 11 | `daily_logs` | Jurnal harian unik per `attendance_day_id` (`1..1`), `progress_summary`, `obstacles`, `next_plan`. |
| 12 | `log_comments` | Komentar bertanggal Mentor (`daily_log_id`, `mentor_id`, `comment_text`). |
| 13 | `review_requests` | Kasus GPS meragukan / pengajuan koreksi dengan optimistic locking (`version`), partial unique index `uq_open_review_per_event` membatasi maks 1 kasus `pending` per jenis per hari. |
| 14 | `leave_requests` | Pengajuan `izin`/`sakit` beserta `attachment_evidence_id` wajib, `version`, keputusan Mentor. |
| 15 | `request_keys` | Tabel idempotensi dengan PK `(actor_id, operation, idempotency_key)` menyimpan `request_hash` dan `response_snapshot`. |
| 16 | `audit_logs` | Log jejak perubahan & akses sensitif. Trigger `trg_audit_logs_immutable` memblokir seluruh operasi `UPDATE` dan `DELETE` (append-only). |
| 17 | `tasks` | *(P1 L-01)* Tugas terstruktur Mentor untuk peserta (`priority`, `due_date`, `status`, `linked_daily_log_id`, `version`). |
| 18 | `notifications` | *(P1 L-03)* Notifikasi aman 1x per kejadian (`unique (user_id, dedup_key)` tanpa foto/alasan sensitif). |
| 19 | `final_evaluations` | *(P1 L-05)* Rubrik nilai akhir magang Mentor; peserta hanya membaca entri berstatus `'published'`. |
| 20 | `face_enrollments` | *(P2 11.2)* Pendaftaran wajah awal + catatan `consent_recorded` untuk penyedia `fastapi_facepp`, `facepp`, atau `simulation`. |
| 21 | `face_verification_logs` | *(P2 11.2)* Jejak verifikasi 1:1 & skor liveness per event presensi. |

---

## 3. Row Level Security (RLS) & Private Storage

### A. Aturan RLS (`supabase/migrations/002_rls.sql`)
- Seluruh tabel mengaktifkan RLS (`ENABLE ROW LEVEL SECURITY`).
- Hak tulis langsung dari sisi klien (`anon`, `authenticated`) dicabut total menggunakan `REVOKE ALL ON ... FROM anon, authenticated`. Seluruh perubahan data wajib melewati Backend Route Handlers (yang memvalidasi aturan bisnis memakai `SUPABASE_SERVICE_ROLE_KEY`).
- Role `authenticated` hanya diberi hak `SELECT` terfilter kebijakan RLS:
  - `profiles`, `internships`, `attendance_days`, `attendance_events`, `daily_logs`, `log_comments`, `review_requests`, `leave_requests`, serta tabel P1/P2 (`tasks`, `final_evaluations`, `face_*`): peserta melihat miliknya sendiri; mentor melihat peserta bimbingannya; Admin melalui Backend Route Handlers & kebijakan P1/P2 (`004_p1_p2_full.sql`) mengelola data lintas seluruh unit (`app_user_role() = 'admin'`).
  - `evidence`: **hanya** pemilik (`owner_id = auth.uid()`) atau mentor pembimbing aktif. Admin tidak memiliki akses baca bawaan terhadap foto bukti mentah peserta.
  - `audit_logs`: hanya `admin` (`app_user_role() = 'admin'`).

### B. Private Storage (`supabase/migrations/003_storage.sql`)
- Bucket `attendance-evidence` dibuat dengan konfigurasi `public = false`, batas ukuran `5242880` byte (`5 MB`), dan MIME yang diizinkan terbatas pada `image/jpeg` dan `application/pdf`.
- Tidak ada policy akses publik pada `storage.objects`.
- Unggahan file (setelah sanitasi EXIF/PDF) dan pembuatan tautan baca sementara (**Signed URL** berumur `EVIDENCE_SIGNED_URL_TTL_SECONDS`, default `60` detik via `GET /api/v1/evidence/{id}/signed-url`) dilakukan secara eksklusif di server serta dicatat otomatis pada `audit_logs`.
