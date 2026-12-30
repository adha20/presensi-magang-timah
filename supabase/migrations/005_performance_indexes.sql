-- ============================================================================
-- 005_performance_indexes.sql — Indeks Komposit Performa Query Backend (Idempoten)
-- Mempercepat query monitoring presensi, antrean tinjauan, rekap XLSX/PDF, dan retensi.
-- Jalankan di Supabase SQL Editor sesudah 001_schema.sql .. 004_p1_p2_full.sql.
-- ============================================================================

-- 1. Monitoring & rekap attendance_days berdasarkan rentang tanggal & filter lokasi
create index if not exists idx_attendance_days_internship_date_desc
  on public.attendance_days(internship_id, work_date_wib desc);

create index if not exists idx_attendance_days_location_date
  on public.attendance_days(location_snapshot_id, work_date_wib desc)
  where location_snapshot_id is not null;

-- 2. Pengambilan event terurut kronologis per attendance_day_id (fetchEventsGroupedByDay)
create index if not exists idx_attendance_events_day_created
  on public.attendance_events(attendance_day_id, created_at asc);

-- 3. Antrean review_requests & leave_requests (GET /reviews?status=all|pending & recalculation)
create index if not exists idx_review_requests_internship_created
  on public.review_requests(internship_id, created_at desc);

create index if not exists idx_review_requests_status_created
  on public.review_requests(status, created_at desc);

create index if not exists idx_leave_requests_internship_dates
  on public.leave_requests(internship_id, start_date, end_date);

create index if not exists idx_leave_requests_status_created
  on public.leave_requests(status, created_at desc);

-- 4. Daftar profil & pembersihan berkas retensi (S-06) + kunci idempotensi
create index if not exists idx_profiles_created_desc
  on public.profiles(created_at desc);

create index if not exists idx_evidence_retention_active
  on public.evidence(retention_expires_at)
  where deleted_at is null and retention_expires_at is not null;

create index if not exists idx_request_keys_expires_at
  on public.request_keys(expires_at);
