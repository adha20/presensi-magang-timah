-- ============================================================================
-- seed_demo.sql — Data Referensi Awal Simulasi (Unit, Lokasi, Jadwal, Libur)
-- Jalankan setelah 001_schema.sql, lalu jalankan: npm run seed:demo
-- ============================================================================

-- 1. Unit ICT Non-ERP
insert into public.units (id, code, name, count_approved_leave_in_denominator)
values (
  '11111111-1111-1111-1111-111111111111',
  'ICT-NON-ERP',
  'Divisi ICT — Software & Data (Non-ERP)',
  false
)
on conflict (code) do update
set name = excluded.name;

-- 2. Dua Lokasi Uji: Kantor Pusat Pangkalpinang & Site Lapangan B
insert into public.locations (id, unit_id, name, latitude, longitude, radius_meters, max_gps_accuracy_meters, is_active)
values
  (
    '22222222-2222-2222-2222-222222222201',
    '11111111-1111-1111-1111-111111111111',
    'Kantor Pusat PT TIMAH Pangkalpinang',
    -2.129140,
    106.113770,
    100,
    50,
    true
  ),
  (
    '22222222-2222-2222-2222-222222222202',
    '11111111-1111-1111-1111-111111111111',
    'Lokasi Penugasan Lapangan B — Bangka',
    -2.083500,
    106.142200,
    150,
    50,
    true
  )
on conflict (id) do update
set
  name = excluded.name,
  latitude = excluded.latitude,
  longitude = excluded.longitude,
  radius_meters = excluded.radius_meters;

-- 3. Jadwal Kerja Baku (Senin–Jumat 08:00–17:00 WIB, toleransi 10 menit)
insert into public.schedules (unit_id, day_of_week, is_working_day, check_in_time, check_out_time, late_tolerance_minutes)
values
  ('11111111-1111-1111-1111-111111111111', 1, true,  '08:00:00', '17:00:00', 10),
  ('11111111-1111-1111-1111-111111111111', 2, true,  '08:00:00', '17:00:00', 10),
  ('11111111-1111-1111-1111-111111111111', 3, true,  '08:00:00', '17:00:00', 10),
  ('11111111-1111-1111-1111-111111111111', 4, true,  '08:00:00', '17:00:00', 10),
  ('11111111-1111-1111-1111-111111111111', 5, true,  '08:00:00', '17:00:00', 10),
  ('11111111-1111-1111-1111-111111111111', 6, false, '08:00:00', '17:00:00', 10),
  ('11111111-1111-1111-1111-111111111111', 7, false, '08:00:00', '17:00:00', 10)
on conflict (unit_id, day_of_week) do update
set
  is_working_day = excluded.is_working_day,
  check_in_time = excluded.check_in_time,
  check_out_time = excluded.check_out_time,
  late_tolerance_minutes = excluded.late_tolerance_minutes;

-- 4. Contoh 1 Tanggal Libur Nasional / Cuti Bersama Uji
insert into public.holidays (unit_id, holiday_date, description)
values (
  '11111111-1111-1111-1111-111111111111',
  '2027-01-01',
  'Tahun Baru 2027 (Contoh Hari Libur)'
)
on conflict (unit_id, holiday_date) do nothing;
