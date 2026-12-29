-- ============================================================================
-- 001_schema.sql — Skema Basis Data Presensi dan Pemantauan Magang PT TIMAH
-- Jalankan di Supabase SQL Editor secara berurutan: 001 -> 002 -> 003
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Unit Organisasi / Divisi
create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  -- Parameter kebijakan unit: apakah hari Izin/Sakit Disetujui masuk penyebut persentase kelengkapan
  count_approved_leave_in_denominator boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Profil Pengguna (terikat ke auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (length(btrim(full_name)) > 0),
  email text not null unique,
  role text not null check (role in ('intern', 'mentor', 'admin')),
  unit_id uuid references public.units(id),
  intern_code text unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role_unit on public.profiles(role, unit_id);

-- 3. Lokasi Presensi (Kantor & Site Lapangan)
create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  radius_meters integer not null check (radius_meters > 0),
  max_gps_accuracy_meters integer not null default 50 check (max_gps_accuracy_meters > 0),
  is_active boolean not null default true,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_locations_unit_active on public.locations(unit_id, is_active);

-- 4. Penempatan Magang (Peserta - Mentor - Lokasi Dasar - Periode)
create table if not exists public.internships (
  id uuid primary key default gen_random_uuid(),
  intern_id uuid not null references public.profiles(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id),
  unit_id uuid not null references public.units(id),
  base_location_id uuid not null references public.locations(id),
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_internship_dates check (end_date >= start_date)
);

create index if not exists idx_internships_intern on public.internships(intern_id, start_date, end_date);
create index if not exists idx_internships_mentor on public.internships(mentor_id, unit_id);

-- Cegah periode penempatan tumpang tindih pada peserta yang sama
create or replace function public.fn_check_internship_overlap()
returns trigger
language plpgsql
as $$
begin
  if exists (
    select 1
    from public.internships i
    where i.intern_id = new.intern_id
      and i.id <> new.id
      and daterange(i.start_date, i.end_date, '[]') && daterange(new.start_date, new.end_date, '[]')
  ) then
    raise exception 'Penempatan magang peserta bertumpang tindih dengan periode yang sudah ada.'
      using errcode = '23505';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_check_internship_overlap on public.internships;
create trigger trg_check_internship_overlap
before insert or update on public.internships
for each row execute function public.fn_check_internship_overlap();

-- 5. Jadwal Mingguan Unit (day_of_week: 1 = Senin .. 7 = Minggu)
create table if not exists public.schedules (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7),
  is_working_day boolean not null default true,
  check_in_time time not null,
  check_out_time time not null,
  late_tolerance_minutes integer not null default 10 check (late_tolerance_minutes >= 0),
  updated_at timestamptz not null default now(),
  constraint chk_schedule_hours check (check_out_time > check_in_time),
  unique (unit_id, day_of_week)
);

-- 6. Hari Libur Khusus Unit
create table if not exists public.holidays (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id) on delete cascade,
  holiday_date date not null,
  description text not null check (length(btrim(description)) > 0),
  created_at timestamptz not null default now(),
  unique (unit_id, holiday_date)
);

-- 7. Penugasan Lokasi Lapangan Sementara
create table if not exists public.location_assignments (
  id uuid primary key default gen_random_uuid(),
  internship_id uuid not null references public.internships(id) on delete cascade,
  location_id uuid not null references public.locations(id),
  start_date date not null,
  end_date date not null,
  created_at timestamptz not null default now(),
  constraint chk_assignment_dates check (end_date >= start_date)
);

create index if not exists idx_loc_assignments_lookup on public.location_assignments(internship_id, start_date, end_date);

create or replace function public.fn_check_location_assignment()
returns trigger
language plpgsql
as $$
declare
  v_start date;
  v_end date;
begin
  select i.start_date, i.end_date into v_start, v_end
  from public.internships i
  where i.id = new.internship_id;

  if v_start is null then
    raise exception 'Penempatan magang tidak ditemukan.' using errcode = '23503';
  end if;

  if new.start_date < v_start or new.end_date > v_end then
    raise exception 'Tanggal penugasan lapangan berada di luar rentang periode magang.' using errcode = '22000';
  end if;

  if exists (
    select 1
    from public.location_assignments la
    where la.internship_id = new.internship_id
      and la.id <> new.id
      and daterange(la.start_date, la.end_date, '[]') && daterange(new.start_date, new.end_date, '[]')
  ) then
    raise exception 'Penugasan lokasi lapangan bertumpang tindih pada tanggal tersebut.' using errcode = '23505';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_check_location_assignment on public.location_assignments;
create trigger trg_check_location_assignment
before insert or update on public.location_assignments
for each row execute function public.fn_check_location_assignment();

-- 8. Bukti File (Foto Presensi & Lampiran Izin/Sakit di Private Storage)
create table if not exists public.evidence (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id),
  kind text not null check (kind in ('attendance_in', 'attendance_out', 'leave_attachment')),
  storage_bucket text not null default 'attendance-evidence',
  storage_key text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'application/pdf')),
  file_size_bytes integer not null check (file_size_bytes > 0),
  width_px integer,
  height_px integer,
  sha256 text not null,
  retention_expires_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

-- 9. Rekap Hari Kerja Peserta (1 baris per peserta per tanggal WIB)
create table if not exists public.attendance_days (
  id uuid primary key default gen_random_uuid(),
  internship_id uuid not null references public.internships(id) on delete cascade,
  work_date_wib date not null,
  schedule_snapshot_in time,
  schedule_snapshot_out time,
  schedule_snapshot_tolerance integer,
  location_snapshot_id uuid references public.locations(id),
  location_snapshot_name text,
  location_snapshot_lat double precision,
  location_snapshot_lng double precision,
  location_snapshot_radius integer,
  daily_status text not null default 'belum_tercatat' check (
    daily_status in (
      'tidak_terjadwal',
      'menunggu_tinjauan',
      'izin_disetujui',
      'sakit_disetujui',
      'lengkap',
      'perlu_perbaikan',
      'sudah_masuk',
      'belum_lengkap',
      'belum_tercatat'
    )
  ),
  effective_in_event_id uuid,
  effective_out_event_id uuid,
  late_minutes integer not null default 0 check (late_minutes >= 0),
  is_corrected boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (internship_id, work_date_wib)
);

create index if not exists idx_attendance_days_date_status on public.attendance_days(work_date_wib, daily_status);

-- 10. Peristiwa Presensi Masuk / Pulang (Reguler & Hasil Koreksi)
create table if not exists public.attendance_events (
  id uuid primary key default gen_random_uuid(),
  attendance_day_id uuid not null references public.attendance_days(id) on delete cascade,
  event_type text not null check (event_type in ('in', 'out')),
  server_time_utc timestamptz not null default now(),
  claimed_time_utc timestamptz,
  source text not null check (source in ('regular', 'correction')),
  sampled_at_utc timestamptz,
  accuracy_m double precision,
  distance_m double precision,
  is_mock_gps boolean not null default false,
  validation_status text not null check (validation_status in ('approved', 'pending_review', 'rejected')),
  validation_reason text,
  evidence_id uuid references public.evidence(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_attendance_events_day on public.attendance_events(attendance_day_id, event_type, validation_status);

-- Tambah FK opsional dari attendance_days ke event efektif
alter table public.attendance_days
  drop constraint if exists fk_attendance_days_in_event;
alter table public.attendance_days
  add constraint fk_attendance_days_in_event
  foreign key (effective_in_event_id) references public.attendance_events(id) on delete set null;

alter table public.attendance_days
  drop constraint if exists fk_attendance_days_out_event;
alter table public.attendance_days
  add constraint fk_attendance_days_out_event
  foreign key (effective_out_event_id) references public.attendance_events(id) on delete set null;

-- 11. Jurnal Harian (1 jurnal per attendance_day) & Komentar Mentor
create table if not exists public.daily_logs (
  id uuid primary key default gen_random_uuid(),
  attendance_day_id uuid not null unique references public.attendance_days(id) on delete cascade,
  progress_summary text not null check (length(btrim(progress_summary)) > 0),
  obstacles text,
  next_plan text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.log_comments (
  id uuid primary key default gen_random_uuid(),
  daily_log_id uuid not null references public.daily_logs(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id),
  comment_text text not null check (length(btrim(comment_text)) > 0),
  created_at timestamptz not null default now()
);

-- 12. Antrean Tinjauan Kasus GPS & Pengajuan Koreksi Presensi
create table if not exists public.review_requests (
  id uuid primary key default gen_random_uuid(),
  attendance_day_id uuid not null references public.attendance_days(id) on delete cascade,
  internship_id uuid not null references public.internships(id) on delete cascade,
  attendance_event_id uuid references public.attendance_events(id) on delete set null,
  request_type text not null check (request_type in ('in', 'out')),
  original_time_utc timestamptz,
  proposed_time_utc timestamptz not null,
  reason_category text not null check (length(btrim(reason_category)) > 0),
  reason_note text not null check (length(btrim(reason_note)) > 0),
  parent_request_id uuid references public.review_requests(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  version integer not null default 1,
  reviewer_id uuid references public.profiles(id),
  decision_reason text,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);

-- Maksimal 1 kasus pending per jenis peristiwa pada tanggal kerja yang sama
create unique index if not exists uq_open_review_per_event
  on public.review_requests(attendance_day_id, request_type)
  where status = 'pending';

create index if not exists idx_review_requests_queue on public.review_requests(internship_id, status, created_at desc);

-- 13. Pengajuan Izin & Sakit (FR-27)
create table if not exists public.leave_requests (
  id uuid primary key default gen_random_uuid(),
  internship_id uuid not null references public.internships(id) on delete cascade,
  leave_type text not null check (leave_type in ('izin', 'sakit')),
  start_date date not null,
  end_date date not null,
  reason text not null check (length(btrim(reason)) > 0),
  attachment_evidence_id uuid not null references public.evidence(id),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  version integer not null default 1,
  reviewer_id uuid references public.profiles(id),
  decision_reason text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint chk_leave_dates check (end_date >= start_date)
);

create index if not exists idx_leave_requests_queue on public.leave_requests(internship_id, status, created_at desc);

-- 14. Kunci Idempotency Anti-Duplikasi Pengiriman (FR-26)
create table if not exists public.request_keys (
  actor_id uuid not null references public.profiles(id) on delete cascade,
  operation text not null,
  idempotency_key text not null,
  request_hash text not null,
  status_code integer not null,
  response_snapshot jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (actor_id, operation, idempotency_key)
);

-- 15. Jejak Audit (Append-Only — Dilarang Ubah/Hapus)
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id),
  action text not null,
  target_type text not null,
  target_id text not null,
  metadata_safe jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on public.audit_logs(created_at desc);

create or replace function public.fn_prevent_audit_mutation()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Tabel audit_logs bersifat append-only dan tidak boleh diubah atau dihapus.'
    using errcode = '42501';
end;
$$;

drop trigger if exists trg_audit_logs_immutable on public.audit_logs;
create trigger trg_audit_logs_immutable
before update or delete on public.audit_logs
for each row execute function public.fn_prevent_audit_mutation();
