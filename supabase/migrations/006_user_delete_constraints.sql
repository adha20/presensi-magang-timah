-- ============================================================================
-- 006_user_delete_constraints.sql — Perbaikan Relasi FK Saat Menghapus Akun
-- Memastikan akun yang sudah memiliki jejak audit_logs, bukti foto (evidence),
-- atau peninjauan ulang (parent_request_id) dapat dihapus aman tanpa error FK.
-- ============================================================================

-- 1. Lepas FK pada audit_logs.actor_id agar jejak audit tetap append-only & menyimpan
--    UUID pelaku secara historis tanpa memblokir penghapusan akun pada profiles/auth.users.
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.audit_logs'::regclass
    and contype = 'f'
    and pg_get_constraintdef(oid) like '%actor_id%';
  if c_name is not null then
    execute format('alter table public.audit_logs drop constraint %I', c_name);
  end if;
end $$;

-- 2. Buat self-reference review_requests.parent_request_id aman saat cascade delete
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.review_requests'::regclass
    and contype = 'f'
    and pg_get_constraintdef(oid) like '%parent_request_id%';
  if c_name is not null then
    execute format('alter table public.review_requests drop constraint %I', c_name);
  end if;
end $$;

alter table public.review_requests
  add constraint fk_review_requests_parent
  foreign key (parent_request_id) references public.review_requests(id) on delete set null;

-- 3. Jadikan reviewer_id pada review_requests & leave_requests ON DELETE SET NULL
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.review_requests'::regclass
    and contype = 'f'
    and pg_get_constraintdef(oid) like '%reviewer_id%';
  if c_name is not null then
    execute format('alter table public.review_requests drop constraint %I', c_name);
  end if;
end $$;

alter table public.review_requests
  add constraint fk_review_requests_reviewer
  foreign key (reviewer_id) references public.profiles(id) on delete set null;

do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.leave_requests'::regclass
    and contype = 'f'
    and pg_get_constraintdef(oid) like '%reviewer_id%';
  if c_name is not null then
    execute format('alter table public.leave_requests drop constraint %I', c_name);
  end if;
end $$;

alter table public.leave_requests
  add constraint fk_leave_requests_reviewer
  foreign key (reviewer_id) references public.profiles(id) on delete set null;

-- 4. Jadikan relasi ke evidence aman saat penghapusan data peserta
do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.attendance_events'::regclass
    and contype = 'f'
    and pg_get_constraintdef(oid) like '%evidence_id%';
  if c_name is not null then
    execute format('alter table public.attendance_events drop constraint %I', c_name);
  end if;
end $$;

alter table public.attendance_events
  add constraint fk_attendance_events_evidence
  foreign key (evidence_id) references public.evidence(id) on delete set null;

do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.leave_requests'::regclass
    and contype = 'f'
    and pg_get_constraintdef(oid) like '%attachment_evidence_id%';
  if c_name is not null then
    execute format('alter table public.leave_requests drop constraint %I', c_name);
  end if;
end $$;

alter table public.leave_requests
  add constraint fk_leave_requests_attachment
  foreign key (attachment_evidence_id) references public.evidence(id) on delete cascade;

do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.evidence'::regclass
    and contype = 'f'
    and pg_get_constraintdef(oid) like '%owner_id%';
  if c_name is not null then
    execute format('alter table public.evidence drop constraint %I', c_name);
  end if;
end $$;

alter table public.evidence
  add constraint fk_evidence_owner
  foreign key (owner_id) references public.profiles(id) on delete cascade;

-- 5. Jadikan face_enrollments.enrolled_by nullable + ON DELETE SET NULL
alter table public.face_enrollments
  alter column enrolled_by drop not null;

do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'public.face_enrollments'::regclass
    and contype = 'f'
    and pg_get_constraintdef(oid) like '%enrolled_by%';
  if c_name is not null then
    execute format('alter table public.face_enrollments drop constraint %I', c_name);
  end if;
end $$;

alter table public.face_enrollments
  add constraint fk_face_enrollments_enroller
  foreign key (enrolled_by) references public.profiles(id) on delete set null;
