-- ============================================================================
-- seed_local_dummy.sql — Data Dummy Lokal (web/src/data/mock-db.ts)
-- untuk ditempel langsung ke Supabase SQL Editor.
--
-- PRASYARAT: Jalankan 001_schema.sql, 002_rls.sql, dan 003_storage.sql dulu.
-- SIFAT    : Idempoten (aman dijalankan ulang tanpa duplikasi).
-- PASSWORD : Semua akun staff & peserta memakai kata sandi: password123
-- ============================================================================

begin;

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. UNITS (4 unit)
-- ----------------------------------------------------------------------------
insert into public.units (id, code, name, count_approved_leave_in_denominator)
values
  ('10000000-0000-0000-0000-000000000001', 'NERP', 'Non-ERP', false),
  ('10000000-0000-0000-0000-000000000002', 'KEU',  'Keuangan', false),
  ('10000000-0000-0000-0000-000000000003', 'EKS',  'Eksplorasi', false),
  ('10000000-0000-0000-0000-000000000004', 'HC',   'Human Capital', false)
on conflict (id) do update
set
  code = excluded.code,
  name = excluded.name;

-- ----------------------------------------------------------------------------
-- 2. LOCATIONS (3 lokasi aktif)
-- ----------------------------------------------------------------------------
insert into public.locations (id, unit_id, name, latitude, longitude, radius_meters, max_gps_accuracy_meters, is_active)
values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 'Kantor Pusat',     -2.114520, 106.109410, 150, 50, true),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Lokasi B',         -1.873210, 106.112840, 250, 50, true),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'Gudang Logistik',  -2.129850, 106.125120, 120, 50, true)
on conflict (id) do update
set
  name = excluded.name,
  latitude = excluded.latitude,
  longitude = excluded.longitude,
  radius_meters = excluded.radius_meters,
  is_active = excluded.is_active;

-- ----------------------------------------------------------------------------
-- 3. SCHEDULES (Sen–Kam 07:30–16:30, khusus Jumat 08:00–17:00, toleransi 30 mnt)
-- ----------------------------------------------------------------------------
insert into public.schedules (unit_id, day_of_week, is_working_day, check_in_time, check_out_time, late_tolerance_minutes)
select
  u.id,
  d.dow,
  case when d.dow between 1 and 5 then true else false end,
  case when d.dow = 5 then time '08:00:00' else time '07:30:00' end,
  case when d.dow = 5 then time '17:00:00' else time '16:30:00' end,
  30
from public.units u
cross join (values (1),(2),(3),(4),(5),(6),(7)) as d(dow)
where u.id in (
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000003',
  '10000000-0000-0000-0000-000000000004'
)
on conflict (unit_id, day_of_week) do update
set
  is_working_day = excluded.is_working_day,
  check_in_time = excluded.check_in_time,
  check_out_time = excluded.check_out_time,
  late_tolerance_minutes = excluded.late_tolerance_minutes;

-- ----------------------------------------------------------------------------
-- 4. HOLIDAYS (25 Desember 2026 — Hari Raya Natal)
-- ----------------------------------------------------------------------------
insert into public.holidays (unit_id, holiday_date, description)
select u.id, date '2026-12-25', 'Hari Raya Natal'
from public.units u
where u.id in (
  '10000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000002',
  '10000000-0000-0000-0000-000000000003',
  '10000000-0000-0000-0000-000000000004'
)
on conflict (unit_id, holiday_date) do update
set description = excluded.description;

-- ----------------------------------------------------------------------------
-- 5. AUTH USERS, IDENTITIES & PROFILES (1 Admin, 4 Mentor, 26 Peserta)
--    Semua kata sandi simulasi: password123
-- ----------------------------------------------------------------------------
create temp table _seed_users (
  id uuid primary key,
  full_name text not null,
  email text not null,
  role text not null,
  unit_id uuid not null,
  intern_code text
) on commit drop;

insert into _seed_users (id, full_name, email, role, unit_id, intern_code) values
  -- Staff (Admin & Mentor)
  ('30000000-0000-0000-0000-000000000001', 'Dina Lestari',    'dina.lestari@timah.example', 'admin',  '10000000-0000-0000-0000-000000000004', null),
  ('30000000-0000-0000-0000-000000000002', 'Arif Pratama',    'arif@timah.example',         'mentor', '10000000-0000-0000-0000-000000000001', null),
  ('30000000-0000-0000-0000-000000000003', 'Ratih Wulandari', 'ratih@timah.example',        'mentor', '10000000-0000-0000-0000-000000000002', null),
  ('30000000-0000-0000-0000-000000000004', 'Bima Aditya',     'bima@timah.example',         'mentor', '10000000-0000-0000-0000-000000000003', null),
  ('30000000-0000-0000-0000-000000000005', 'Rizki Saputra',   'rizki@timah.example',        'mentor', '10000000-0000-0000-0000-000000000001', null),

  -- 6 Peserta Non-ERP (Mentor: Arif Pratama)
  ('31000000-0000-0000-0000-000000000026', 'Nara Putri',      'nara.putri@magang.example',      'intern', '10000000-0000-0000-0000-000000000001', 'MG-026'),
  ('31000000-0000-0000-0000-000000000025', 'Dimas Saputra',   'dimas.saputra@magang.example',   'intern', '10000000-0000-0000-0000-000000000001', 'MG-025'),
  ('31000000-0000-0000-0000-000000000024', 'Aulia Rahma',     'aulia.rahma@magang.example',     'intern', '10000000-0000-0000-0000-000000000001', 'MG-024'),
  ('31000000-0000-0000-0000-000000000023', 'Fajar Ramadhan',  'fajar.ramadhan@magang.example',  'intern', '10000000-0000-0000-0000-000000000001', 'MG-023'),
  ('31000000-0000-0000-0000-000000000022', 'Putri Ananda',    'putri.ananda@magang.example',    'intern', '10000000-0000-0000-0000-000000000001', 'MG-022'),
  ('31000000-0000-0000-0000-000000000021', 'Rafi Prasetyo',   'rafi.prasetyo@magang.example',   'intern', '10000000-0000-0000-0000-000000000001', 'MG-021'),

  -- 8 Peserta Keuangan (Mentor: Ratih Wulandari)
  ('31000000-0000-0000-0000-000000000020', 'Maya Nuraini',    'maya.nuraini@magang.example',    'intern', '10000000-0000-0000-0000-000000000002', 'MG-020'),
  ('31000000-0000-0000-0000-000000000018', 'Raka Mahendra',   'raka.mahendra@magang.example',   'intern', '10000000-0000-0000-0000-000000000002', 'MG-018'),
  ('31000000-0000-0000-0000-000000000017', 'Salsa Azzahra',   'salsa.azzahra@magang.example',   'intern', '10000000-0000-0000-0000-000000000002', 'MG-017'),
  ('31000000-0000-0000-0000-000000000016', 'Bagas Kurniawan', 'bagas.kurniawan@magang.example', 'intern', '10000000-0000-0000-0000-000000000002', 'MG-016'),
  ('31000000-0000-0000-0000-000000000015', 'Nadia Permata',   'nadia.permata@magang.example',   'intern', '10000000-0000-0000-0000-000000000002', 'MG-015'),
  ('31000000-0000-0000-0000-000000000014', 'Ilham Hidayat',   'ilham.hidayat@magang.example',   'intern', '10000000-0000-0000-0000-000000000002', 'MG-014'),
  ('31000000-0000-0000-0000-000000000013', 'Citra Dewi',      'citra.dewi@magang.example',      'intern', '10000000-0000-0000-0000-000000000002', 'MG-013'),
  ('31000000-0000-0000-0000-000000000012', 'Yoga Pratama',    'yoga.pratama@magang.example',    'intern', '10000000-0000-0000-0000-000000000002', 'MG-012'),

  -- 6 Peserta Eksplorasi (Mentor: Bima Aditya)
  ('31000000-0000-0000-0000-000000000019', 'Galih Wijaya',    'galih.wijaya@magang.example',    'intern', '10000000-0000-0000-0000-000000000003', 'MG-019'),
  ('31000000-0000-0000-0000-000000000011', 'Tari Larasati',   'tari.larasati@magang.example',   'intern', '10000000-0000-0000-0000-000000000003', 'MG-011'),
  ('31000000-0000-0000-0000-000000000010', 'Hendra Gunawan',  'hendra.gunawan@magang.example',  'intern', '10000000-0000-0000-0000-000000000003', 'MG-010'),
  ('31000000-0000-0000-0000-000000000009', 'Vina Maharani',   'vina.maharani@magang.example',   'intern', '10000000-0000-0000-0000-000000000003', 'MG-009'),
  ('31000000-0000-0000-0000-000000000008', 'Aditya Nugroho',  'aditya.nugroho@magang.example',  'intern', '10000000-0000-0000-0000-000000000003', 'MG-008'),
  ('31000000-0000-0000-0000-000000000007', 'Laila Kartika',   'laila.kartika@magang.example',   'intern', '10000000-0000-0000-0000-000000000003', 'MG-007'),

  -- 6 Peserta Human Capital (Mentor: Rizki Saputra)
  ('31000000-0000-0000-0000-000000000006', 'Farhan Hakim',    'farhan.hakim@magang.example',    'intern', '10000000-0000-0000-0000-000000000004', 'MG-006'),
  ('31000000-0000-0000-0000-000000000005', 'Intan Sari',      'intan.sari@magang.example',      'intern', '10000000-0000-0000-0000-000000000004', 'MG-005'),
  ('31000000-0000-0000-0000-000000000004', 'Kevin Wijaya',    'kevin.wijaya@magang.example',    'intern', '10000000-0000-0000-0000-000000000004', 'MG-004'),
  ('31000000-0000-0000-0000-000000000003', 'Melati Kusuma',   'melati.kusuma@magang.example',   'intern', '10000000-0000-0000-0000-000000000004', 'MG-003'),
  ('31000000-0000-0000-0000-000000000002', 'Reza Fauzan',     'reza.fauzan@magang.example',     'intern', '10000000-0000-0000-0000-000000000004', 'MG-002'),
  ('31000000-0000-0000-0000-000000000001', 'Tiara Anggraini', 'tiara.anggraini@magang.example', 'intern', '10000000-0000-0000-0000-000000000004', 'MG-001');

-- Insert ke auth.users agar seluruh akun dapat login via Supabase Auth
insert into auth.users (
  instance_id,
  id,
  aud,
  role,
  email,
  encrypted_password,
  email_confirmed_at,
  raw_app_meta_data,
  raw_user_meta_data,
  created_at,
  updated_at,
  confirmation_token,
  recovery_token,
  email_change_token_new,
  email_change
)
select
  '00000000-0000-0000-0000-000000000000'::uuid,
  su.id,
  'authenticated',
  'authenticated',
  su.email,
  extensions.crypt('password123', extensions.gen_salt('bf')),
  now(),
  jsonb_build_object('provider', 'email', 'providers', array['email']),
  jsonb_build_object('full_name', su.full_name, 'role', su.role),
  now(),
  now(),
  '',
  '',
  '',
  ''
from _seed_users su
on conflict (id) do nothing;

-- Insert ke auth.identities (wajib di Supabase Auth agar login email/password berjalan)
insert into auth.identities (
  id,
  user_id,
  identity_data,
  provider,
  provider_id,
  last_sign_in_at,
  created_at,
  updated_at
)
select
  su.id,
  su.id,
  jsonb_build_object('sub', su.id::text, 'email', su.email, 'email_verified', true),
  'email',
  su.id::text,
  now(),
  now(),
  now()
from _seed_users su
on conflict do nothing;

-- Insert ke public.profiles
insert into public.profiles (id, full_name, email, role, unit_id, intern_code, is_active)
select su.id, su.full_name, su.email, su.role, su.unit_id, su.intern_code, true
from _seed_users su
on conflict (id) do update
set
  full_name = excluded.full_name,
  email = excluded.email,
  role = excluded.role,
  unit_id = excluded.unit_id,
  intern_code = excluded.intern_code,
  is_active = excluded.is_active;

-- ----------------------------------------------------------------------------
-- 6. INTERNSHIPS (26 penempatan aktif: 1–31 Des 2026)
-- ----------------------------------------------------------------------------
insert into public.internships (id, intern_id, mentor_id, unit_id, base_location_id, start_date, end_date)
values
  -- Non-ERP (Arif Pratama)
  ('40000000-0000-0000-0000-000000000026', '31000000-0000-0000-0000-000000000026', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000025', '31000000-0000-0000-0000-000000000025', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000024', '31000000-0000-0000-0000-000000000024', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000023', '31000000-0000-0000-0000-000000000023', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000022', '31000000-0000-0000-0000-000000000022', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000021', '31000000-0000-0000-0000-000000000021', '30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),

  -- Keuangan (Ratih Wulandari)
  ('40000000-0000-0000-0000-000000000020', '31000000-0000-0000-0000-000000000020', '30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000018', '31000000-0000-0000-0000-000000000018', '30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000017', '31000000-0000-0000-0000-000000000017', '30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000016', '31000000-0000-0000-0000-000000000016', '30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000015', '31000000-0000-0000-0000-000000000015', '30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000014', '31000000-0000-0000-0000-000000000014', '30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000013', '31000000-0000-0000-0000-000000000013', '30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000012', '31000000-0000-0000-0000-000000000012', '30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),

  -- Eksplorasi (Bima Aditya)
  ('40000000-0000-0000-0000-000000000019', '31000000-0000-0000-0000-000000000019', '30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000011', '31000000-0000-0000-0000-000000000011', '30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000010', '31000000-0000-0000-0000-000000000010', '30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000009', '31000000-0000-0000-0000-000000000009', '30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000008', '31000000-0000-0000-0000-000000000008', '30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000007', '31000000-0000-0000-0000-000000000007', '30000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', '2026-12-01', '2026-12-31'),

  -- Human Capital (Rizki Saputra)
  ('40000000-0000-0000-0000-000000000006', '31000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000005', '31000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000004', '31000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000003', '31000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000002', '31000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31'),
  ('40000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31')
on conflict (id) do update
set
  mentor_id = excluded.mentor_id,
  unit_id = excluded.unit_id,
  base_location_id = excluded.base_location_id,
  start_date = excluded.start_date,
  end_date = excluded.end_date;

-- ----------------------------------------------------------------------------
-- 7. LOCATION ASSIGNMENTS (Tugas lapangan Nara Putri 22–23 Des 2026)
-- ----------------------------------------------------------------------------
insert into public.location_assignments (id, internship_id, location_id, start_date, end_date)
values (
  '50000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-000000000026',
  '20000000-0000-0000-0000-000000000002',
  '2026-12-22',
  '2026-12-23'
)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 8. EVIDENCE PLACEHOLDERS (untuk foto presensi & lampiran izin/sakit)
-- ----------------------------------------------------------------------------
insert into public.evidence (id, owner_id, kind, storage_bucket, storage_key, mime_type, file_size_bytes, sha256)
values
  ('60000000-0000-0000-0000-000000000001', '31000000-0000-0000-0000-000000000026', 'attendance_out',   'attendance-evidence', 'seed/mg-026-2026-12-23-out.jpg', 'image/jpeg',      184320, repeat('a', 64)),
  ('60000000-0000-0000-0000-000000000002', '31000000-0000-0000-0000-000000000025', 'attendance_in',    'attendance-evidence', 'seed/mg-025-2026-12-23-in.jpg',  'image/jpeg',      162400, repeat('b', 64)),
  ('60000000-0000-0000-0000-000000000003', '31000000-0000-0000-0000-000000000024', 'leave_attachment', 'attendance-evidence', 'seed/mg-024-surat-sakit.pdf',    'application/pdf', 120500, repeat('c', 64)),
  ('60000000-0000-0000-0000-000000000004', '31000000-0000-0000-0000-000000000020', 'leave_attachment', 'attendance-evidence', 'seed/mg-020-surat-dokter.pdf',   'application/pdf', 115200, repeat('d', 64)),
  ('60000000-0000-0000-0000-000000000005', '31000000-0000-0000-0000-000000000015', 'leave_attachment', 'attendance-evidence', 'seed/mg-015-surat-kampus.pdf',   'application/pdf', 108900, repeat('e', 64))
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 9. ATTENDANCE DAYS & EVENTS (Tanggal 2026-12-23 + riwayat 22, 21, 18 Des 2026)
--    Menghasilkan data presensi yang konsisten dengan web/src/data/mock-db.ts
-- ----------------------------------------------------------------------------
do $$
declare
  v_ip record;
  v_date date;
  v_dates date[] := array[date '2026-12-23', date '2026-12-22', date '2026-12-21', date '2026-12-18'];
  v_loc record;
  v_day_id uuid;
  v_in_evt_id uuid;
  v_out_evt_id uuid;
  v_in_time time;
  v_out_time time;
  v_sch_in time;
  v_sch_out time;
  v_late int;
  v_status text;
  v_is_corrected boolean;
  v_idx int;
  v_code_num int;
begin
  foreach v_date in array v_dates loop
    v_sch_in  := case when extract(isodow from v_date) = 5 then time '08:00:00' else time '07:30:00' end;
    v_sch_out := case when extract(isodow from v_date) = 5 then time '17:00:00' else time '16:30:00' end;
    v_idx := 0;

    for v_ip in
      select i.id as ip_id, i.intern_id, i.base_location_id, p.intern_code
      from public.internships i
      join public.profiles p on p.id = i.intern_id
      where p.intern_code like 'MG-%'
      order by p.intern_code desc
    loop
      v_code_num := substring(v_ip.intern_code from 4)::int;
      v_in_time := null;
      v_out_time := null;
      v_late := 0;
      v_is_corrected := false;
      v_status := 'lengkap';

      -- Tentukan lokasi efektif (Nara Putri tugas lapangan 22-23 Des di Lokasi B)
      if v_code_num = 26 and v_date in (date '2026-12-22', date '2026-12-23') then
        select * into v_loc from public.locations where id = '20000000-0000-0000-0000-000000000002';
      else
        select * into v_loc from public.locations where id = v_ip.base_location_id;
      end if;

      if v_date = date '2026-12-23' then
        if v_code_num = 26 then
          v_in_time := time '07:58:00'; v_out_time := time '16:06:00'; v_status := 'menunggu_tinjauan';
        elsif v_code_num = 25 then
          v_in_time := time '08:20:00'; v_out_time := time '16:12:00'; v_status := 'menunggu_tinjauan'; v_late := 20;
        elsif v_code_num = 24 then
          v_status := 'menunggu_tinjauan';
        elsif v_code_num = 23 then
          v_in_time := time '07:49:00'; v_out_time := time '16:04:00'; v_status := 'lengkap';
        elsif v_code_num = 22 then
          v_in_time := time '07:50:00'; v_status := 'sudah_masuk';
        elsif v_code_num = 21 then
          v_in_time := time '07:51:00'; v_out_time := time '16:09:00'; v_status := 'lengkap';
        elsif v_code_num = 20 then
          v_status := 'sakit_disetujui';
        elsif v_code_num = 15 then
          v_status := 'izin_disetujui';
        elsif v_code_num = 19 then
          v_in_time := time '07:46:00'; v_status := 'sudah_masuk';
        elsif v_code_num in (1, 7) then
          v_status := 'belum_tercatat';
        else
          v_in_time  := make_time(7, 38 + (v_idx % 18), 0);
          v_out_time := make_time(16, 2 + (v_idx % 24), 0);
          v_status   := 'lengkap';
          v_is_corrected := (v_idx = 11);
        end if;
      else
        if ((v_idx + extract(day from v_date)::int) % 11) = 0 then
          v_status := 'belum_tercatat';
        else
          if ((v_idx + extract(day from v_date)::int) % 9) = 0 then
            v_in_time := make_time(8, 5 + (v_idx % 12), 0);
          else
            v_in_time := make_time(7, 35 + (v_idx % 22), 0);
          end if;
          v_out_time := make_time(16, 5 + (v_idx % 25), 0);
          v_late := greatest(0, ceil((extract(epoch from v_in_time) - (extract(epoch from v_sch_in) + 1800)) / 60.0)::int);
          v_status := 'lengkap';
          v_is_corrected := (v_idx = 3 and v_date = date '2026-12-22');
        end if;
      end if;

      v_day_id := (
        '70000000-0000-0000-'
        || lpad(to_hex(extract(day from v_date)::int), 4, '0')
        || '-'
        || lpad(v_code_num::text, 12, '0')
      )::uuid;

      insert into public.attendance_days (
        id, internship_id, work_date_wib,
        schedule_snapshot_in, schedule_snapshot_out, schedule_snapshot_tolerance,
        location_snapshot_id, location_snapshot_name, location_snapshot_lat, location_snapshot_lng, location_snapshot_radius,
        daily_status, late_minutes, is_corrected
      ) values (
        v_day_id, v_ip.ip_id, v_date,
        v_sch_in, v_sch_out, 30,
        v_loc.id, v_loc.name, v_loc.latitude, v_loc.longitude, v_loc.radius_meters,
        v_status, v_late, v_is_corrected
      )
      on conflict (internship_id, work_date_wib) do update
      set
        daily_status = excluded.daily_status,
        late_minutes = excluded.late_minutes,
        is_corrected = excluded.is_corrected
      returning id into v_day_id;

      -- Event masuk
      if v_in_time is not null then
        v_in_evt_id := (
          '81000000-0000-0000-'
          || lpad(to_hex(extract(day from v_date)::int), 4, '0')
          || '-'
          || lpad(v_code_num::text, 12, '0')
        )::uuid;

        insert into public.attendance_events (
          id, attendance_day_id, event_type, server_time_utc, source,
          accuracy_m, distance_m, is_mock_gps, validation_status, evidence_id
        ) values (
          v_in_evt_id, v_day_id, 'in',
          ((v_date + v_in_time) at time zone 'Asia/Jakarta'),
          case when v_is_corrected then 'correction' else 'regular' end,
          12, 35, false,
          case when v_date = date '2026-12-23' and v_code_num = 25 then 'pending_review' else 'approved' end,
          case when v_date = date '2026-12-23' and v_code_num = 25 then '60000000-0000-0000-0000-000000000002'::uuid else null end
        )
        on conflict (id) do nothing;

        update public.attendance_days set effective_in_event_id = v_in_evt_id where id = v_day_id;
      end if;

      -- Event pulang
      if v_out_time is not null then
        v_out_evt_id := (
          '82000000-0000-0000-'
          || lpad(to_hex(extract(day from v_date)::int), 4, '0')
          || '-'
          || lpad(v_code_num::text, 12, '0')
        )::uuid;

        insert into public.attendance_events (
          id, attendance_day_id, event_type, server_time_utc, source,
          accuracy_m, distance_m, is_mock_gps, validation_status, evidence_id
        ) values (
          v_out_evt_id, v_day_id, 'out',
          ((v_date + v_out_time) at time zone 'Asia/Jakarta'),
          'regular',
          case when v_date = date '2026-12-23' and v_code_num = 26 then 35 else 14 end,
          case when v_date = date '2026-12-23' and v_code_num = 26 then 238 else 42 end,
          false,
          case when v_date = date '2026-12-23' and v_code_num = 26 then 'pending_review' else 'approved' end,
          case when v_date = date '2026-12-23' and v_code_num = 26 then '60000000-0000-0000-0000-000000000001'::uuid else null end
        )
        on conflict (id) do nothing;

        update public.attendance_days set effective_out_event_id = v_out_evt_id where id = v_day_id;
      end if;

      v_idx := v_idx + 1;
    end loop;
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 10. DAILY LOGS (4 jurnal) & LOG COMMENTS (1 komentar mentor)
-- ----------------------------------------------------------------------------
insert into public.daily_logs (id, attendance_day_id, progress_summary, obstacles, next_plan, created_at)
values
  (
    '90000000-0000-0000-0000-000000000026',
    '70000000-0000-0000-0017-000000000026',
    'Menguji presensi di Lokasi B dan membandingkan hasil GPS dengan radius lokasi yang ditugaskan. Mendokumentasikan tiga sampel pengukuran di area terbuka dan area tertutup.',
    'Sinyal GPS kurang stabil di area tertutup dekat bangunan gudang.',
    'Uji ulang di area terbuka dan catat perbedaannya dalam tabel evaluasi.',
    (timestamp '2026-12-23 15:21:00' at time zone 'Asia/Jakarta')
  ),
  (
    '90000000-0000-0000-0000-000000000025',
    '70000000-0000-0000-0017-000000000025',
    'Menyempurnakan validasi input email dan nomor peserta pada modul pengelolaan akun serta melakukan pengujian skenario konflik email ganda.',
    'Belum ada kendala berarti.',
    'Melanjutkan pengujian antarmuka responsif di resolusi desktop 1280px.',
    (timestamp '2026-12-23 15:40:00' at time zone 'Asia/Jakarta')
  ),
  (
    '90000000-0000-0000-0000-000000000023',
    '70000000-0000-0000-0017-000000000023',
    'Memetakan skema data presensi harian ke format laporan XLSX sesuai urutan kolom yang disepakati beserta sanitasi karakter rumus.',
    'Perlu konfirmasi penulisan status izin/sakit pada kolom terpisah.',
    'Menyiapkan data simulasi 30 hari kerja untuk uji performa tabel.',
    (timestamp '2026-12-23 15:05:00' at time zone 'Asia/Jakarta')
  ),
  (
    '90000000-0000-0000-0000-000000000021',
    '70000000-0000-0000-0017-000000000021',
    'Menyusun ringkasan mingguan kehadiran peserta unit Non-ERP dan memeriksa konsistensi perhitungan menit keterlambatan.',
    'Tidak ada kendala.',
    'Membantu penyusunan skenario uji penerimaan untuk demo.',
    (timestamp '2026-12-23 15:36:00' at time zone 'Asia/Jakarta')
  )
on conflict (attendance_day_id) do update
set
  progress_summary = excluded.progress_summary,
  obstacles = excluded.obstacles,
  next_plan = excluded.next_plan;

insert into public.log_comments (id, daily_log_id, mentor_id, comment_text, created_at)
values (
  '91000000-0000-0000-0000-000000000001',
  '90000000-0000-0000-0000-000000000025',
  '30000000-0000-0000-0000-000000000002',
  'Bagus, pastikan pesan kesalahan tidak membocorkan informasi akun lain.',
  (timestamp '2026-12-23 15:55:00' at time zone 'Asia/Jakarta')
)
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 11. REVIEW REQUESTS (2 pengajuan pending milik mentor Arif Pratama)
-- ----------------------------------------------------------------------------
insert into public.review_requests (
  id, attendance_day_id, internship_id, attendance_event_id,
  request_type, original_time_utc, proposed_time_utc,
  reason_category, reason_note, status, version, created_at
) values
  (
    'a0000000-0000-0000-0000-000000000001',
    '70000000-0000-0000-0017-000000000026',
    '40000000-0000-0000-0000-000000000026',
    '82000000-0000-0000-0017-000000000026',
    'out',
    (timestamp '2026-12-23 16:06:00' at time zone 'Asia/Jakarta'),
    (timestamp '2026-12-23 16:06:00' at time zone 'Asia/Jakarta'),
    'Tepi radius GPS',
    'Posisi berada di tepi radius saat melakukan presensi pulang di area parkir Lokasi B. Pengukuran ulang tetap menghasilkan akurasi ± 35 meter.',
    'pending',
    1,
    (timestamp '2026-12-23 16:06:00' at time zone 'Asia/Jakarta')
  ),
  (
    'a0000000-0000-0000-0000-000000000002',
    '70000000-0000-0000-0017-000000000025',
    '40000000-0000-0000-0000-000000000025',
    '81000000-0000-0000-0017-000000000025',
    'in',
    (timestamp '2026-12-23 08:20:00' at time zone 'Asia/Jakarta'),
    (timestamp '2026-12-23 07:55:00' at time zone 'Asia/Jakarta'),
    'Kendala jaringan/GPS',
    'Sudah tiba di Kantor Pusat pukul 07.55 WIB tetapi aplikasi sempat gagal mengirim foto karena koneksi terputus di lobi.',
    'pending',
    1,
    (timestamp '2026-12-23 14:20:00' at time zone 'Asia/Jakarta')
  )
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 12. LEAVE REQUESTS (3 pengajuan FR-27: 1 pending, 2 approved)
-- ----------------------------------------------------------------------------
insert into public.leave_requests (
  id, internship_id, leave_type, start_date, end_date,
  reason, attachment_evidence_id, status, version,
  reviewer_id, decision_reason, decided_at, created_at
) values
  (
    'b0000000-0000-0000-0000-000000000001',
    '40000000-0000-0000-0000-000000000024',
    'sakit',
    date '2026-12-23',
    date '2026-12-23',
    'Saya sedang sakit dan beristirahat hari ini sesuai anjuran dokter. Surat keterangan saya lampirkan untuk diperiksa.',
    '60000000-0000-0000-0000-000000000003',
    'pending',
    1,
    null,
    null,
    null,
    (timestamp '2026-12-23 07:36:00' at time zone 'Asia/Jakarta')
  ),
  (
    'b0000000-0000-0000-0000-000000000002',
    '40000000-0000-0000-0000-000000000020',
    'sakit',
    date '2026-12-23',
    date '2026-12-23',
    'Demam tinggi dan perlu istirahat di rumah.',
    '60000000-0000-0000-0000-000000000004',
    'approved',
    2,
    '30000000-0000-0000-0000-000000000003',
    'Surat dokter terverifikasi, semoga lekas sembuh.',
    (timestamp '2026-12-23 13:52:00' at time zone 'Asia/Jakarta'),
    (timestamp '2026-12-23 07:20:00' at time zone 'Asia/Jakarta')
  ),
  (
    'b0000000-0000-0000-0000-000000000003',
    '40000000-0000-0000-0000-000000000015',
    'izin',
    date '2026-12-23',
    date '2026-12-23',
    'Mengikuti jadwal bimbingan skripsi di kampus.',
    '60000000-0000-0000-0000-000000000005',
    'approved',
    2,
    '30000000-0000-0000-0000-000000000003',
    'Disetujui sesuai surat pengantar kampus.',
    (timestamp '2026-12-22 16:40:00' at time zone 'Asia/Jakarta'),
    (timestamp '2026-12-23 07:15:00' at time zone 'Asia/Jakarta')
  )
on conflict (id) do nothing;

-- ----------------------------------------------------------------------------
-- 13. AUDIT LOGS (6 catatan awal append-only)
-- ----------------------------------------------------------------------------
insert into public.audit_logs (id, actor_id, action, target_type, target_id, metadata_safe, created_at)
values
  ('c0000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'Akses bukti',     'evidence',   '60000000-0000-0000-0000-000000000001', '{"label":"Foto presensi pulang · MG-026"}'::jsonb, (timestamp '2026-12-23 16:11:00' at time zone 'Asia/Jakarta')),
  ('c0000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'Unduh rekap',     'report',     '2026-12-22',                           '{"label":"Rekap 22 Desember · 26 baris"}'::jsonb, (timestamp '2026-12-23 15:27:00' at time zone 'Asia/Jakarta')),
  ('c0000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000003', 'Persetujuan',     'leave',      'b0000000-0000-0000-0000-000000000002', '{"label":"Pengajuan sakit · MG-020"}'::jsonb,     (timestamp '2026-12-23 13:52:00' at time zone 'Asia/Jakarta')),
  ('c0000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000002', 'Komentar jurnal', 'daily_log',  '90000000-0000-0000-0000-000000000023', '{"label":"Jurnal 22 Desember · MG-023"}'::jsonb,  (timestamp '2026-12-23 11:09:00' at time zone 'Asia/Jakarta')),
  ('c0000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001', 'Penempatan',      'assignment', 'MG-019',                               '{"label":"Lokasi B · MG-019"}'::jsonb,            (timestamp '2026-12-23 09:20:00' at time zone 'Asia/Jakarta')),
  ('c0000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000001', 'Kalender kerja',  'schedule',   '2027-01',                              '{"label":"Jadwal Januari 2027"}'::jsonb,          (timestamp '2026-12-23 08:14:00' at time zone 'Asia/Jakarta'))
on conflict (id) do nothing;

commit;

