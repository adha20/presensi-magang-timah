-- ============================================================================
-- 004_p1_p2_full.sql — Kelengkapan Skema P0 (Progres & Retensi), P1 (L-01..L-05), & P2 (Face++ / FastAPI)
-- Jalankan di Supabase SQL Editor setelah 001_schema.sql, 002_rls.sql, & 003_storage.sql
-- ============================================================================

-- 1. P0 Hardening: Tambah progress_percent (0-100) pada daily_logs (FR-12 / FR-13)
alter table public.daily_logs
  add column if not exists progress_percent integer not null default 100;

alter table public.daily_logs
  drop constraint if exists chk_daily_logs_progress_percent;
alter table public.daily_logs
  add constraint chk_daily_logs_progress_percent check (progress_percent between 0 and 100);

-- Pastikan evidence baru memiliki default retention_expires_at bila belum diisi aplikasi (S-06)
alter table public.evidence
  alter column retention_expires_at set default (now() + interval '90 days');

-- Perluas check constraint evidence.kind agar mencakup 'face_enrollment' (P2)
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.evidence'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%attendance_in%';
  if c_name is not null then
    execute format('alter table public.evidence drop constraint %I', c_name);
  end if;
end $$;

alter table public.evidence
  add constraint chk_evidence_kind_valid
  check (kind in ('attendance_in', 'attendance_out', 'leave_attachment', 'face_enrollment'));

-- 2. P1 L-01: Penugasan Terstruktur oleh Mentor (tasks)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  internship_id uuid not null references public.internships(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  title text not null check (length(btrim(title)) > 0),
  description text,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_date date,
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'submitted', 'revision', 'completed')),
  linked_daily_log_id uuid references public.daily_logs(id) on delete set null,
  mentor_feedback text,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_internship_status on public.tasks(internship_id, status, due_date);

-- 3. P1 L-03: Notifikasi Dalam Aplikasi (1x per kejadian + konten aman tanpa foto/alasan pribadi)
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('intern', 'mentor', 'admin')),
  category text not null,
  title text not null check (length(btrim(title)) > 0),
  body_safe text not null check (length(btrim(body_safe)) > 0),
  href text,
  dedup_key text not null,
  is_read boolean not null default false,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedup_key)
);

create index if not exists idx_notifications_user_created on public.notifications(user_id, is_read, created_at desc);

-- 4. P1 L-05: Evaluasi Akhir Mentor (peserta hanya melihat yang sudah published)
create table if not exists public.final_evaluations (
  id uuid primary key default gen_random_uuid(),
  internship_id uuid not null unique references public.internships(id) on delete cascade,
  mentor_id uuid not null references public.profiles(id),
  discipline_score integer not null check (discipline_score between 0 and 100),
  work_quality_score integer not null check (work_quality_score between 0 and 100),
  initiative_score integer not null check (initiative_score between 0 and 100),
  collaboration_score integer not null check (collaboration_score between 0 and 100),
  final_score integer not null check (final_score between 0 and 100),
  rubric_json jsonb not null default '{}'::jsonb,
  summary_notes text not null check (length(btrim(summary_notes)) > 0),
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_final_evaluations_mentor on public.final_evaluations(mentor_id, status);

-- 5. P2 11.2: Pendaftaran Wajah Awal & Log Verifikasi Biometrik (Face++ / FastAPI)
create table if not exists public.face_enrollments (
  id uuid primary key default gen_random_uuid(),
  intern_id uuid not null unique references public.profiles(id) on delete cascade,
  enrolled_by uuid not null references public.profiles(id),
  evidence_id uuid references public.evidence(id) on delete set null,
  face_token text,
  provider text not null default 'simulation' check (provider in ('facepp', 'fastapi_facepp', 'simulation')),
  quality_score double precision,
  status text not null default 'active' check (status in ('active', 'revoked')),
  consent_recorded boolean not null default true,
  consent_note text,
  enrolled_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.face_verification_logs (
  id uuid primary key default gen_random_uuid(),
  attendance_event_id uuid references public.attendance_events(id) on delete cascade,
  intern_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null,
  match_confidence double precision,
  liveness_score double precision,
  is_live boolean,
  threshold_used double precision not null,
  decision text not null check (decision in ('passed', 'pending_review', 'skipped_non_biometric', 'service_unavailable')),
  reason text,
  metadata_safe jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_face_verif_logs_intern on public.face_verification_logs(intern_id, created_at desc);

-- ============================================================================
-- RLS & Pencabutan Hak Tulis Klien (konsisten dengan 002_rls.sql S-01)
-- ============================================================================

grant select, insert, update, delete on
  public.tasks,
  public.notifications,
  public.final_evaluations,
  public.face_enrollments,
  public.face_verification_logs
to service_role;

alter table public.tasks enable row level security;
alter table public.notifications enable row level security;
alter table public.final_evaluations enable row level security;
alter table public.face_enrollments enable row level security;
alter table public.face_verification_logs enable row level security;

revoke all on
  public.tasks,
  public.notifications,
  public.final_evaluations,
  public.face_enrollments,
  public.face_verification_logs
from anon, authenticated;

grant select on
  public.tasks,
  public.notifications,
  public.final_evaluations,
  public.face_enrollments,
  public.face_verification_logs
to authenticated;

-- Tasks: peserta, mentor bimbingan, admin lintas unit
drop policy if exists "tasks_select_scope" on public.tasks;
create policy "tasks_select_scope" on public.tasks
  for select to authenticated
  using (
    public.app_user_role() = 'admin'
    or exists (
      select 1 from public.internships i
      where i.id = tasks.internship_id
        and (
          i.intern_id = auth.uid()
          or i.mentor_id = auth.uid()
        )
    )
  );

-- Notifications: hanya pemilik akun masing-masing
drop policy if exists "notifications_select_owner" on public.notifications;
create policy "notifications_select_owner" on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

-- Final Evaluations: peserta hanya melihat jika sudah diterbitkan ('published')
drop policy if exists "evaluations_select_scope" on public.final_evaluations;
create policy "evaluations_select_scope" on public.final_evaluations
  for select to authenticated
  using (
    public.app_user_role() = 'admin'
    or exists (
      select 1 from public.internships i
      where i.id = final_evaluations.internship_id
        and (
          (i.intern_id = auth.uid() and final_evaluations.status = 'published')
          or i.mentor_id = auth.uid()
        )
    )
  );

-- Face Enrollments & Verification Logs: peserta pemilik, mentor bimbingan aktif, atau admin lintas unit
drop policy if exists "face_enrollments_select_scope" on public.face_enrollments;
create policy "face_enrollments_select_scope" on public.face_enrollments
  for select to authenticated
  using (
    intern_id = auth.uid()
    or public.app_user_role() = 'admin'
    or (public.app_user_role() = 'mentor' and exists (
      select 1 from public.internships i where i.intern_id = face_enrollments.intern_id and i.mentor_id = auth.uid()
    ))
  );

drop policy if exists "face_verification_logs_select_scope" on public.face_verification_logs;
create policy "face_verification_logs_select_scope" on public.face_verification_logs
  for select to authenticated
  using (
    intern_id = auth.uid()
    or public.app_user_role() = 'admin'
    or (public.app_user_role() = 'mentor' and exists (
      select 1 from public.internships i where i.intern_id = face_verification_logs.intern_id and i.mentor_id = auth.uid()
    ))
  );
