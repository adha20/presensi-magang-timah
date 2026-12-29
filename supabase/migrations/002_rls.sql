-- ============================================================================
-- 002_rls.sql — Row Level Security (RLS), Hak Akses Eksplisit & Pencabutan Tulis Klien (S-01)
-- ============================================================================

-- Pastikan schema & seluruh tabel dapat diakses Data API sesuai peran meski opsi
-- "Grant API access to new tables automatically" pada Supabase tidak dicentang.
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Fungsi pembantu hak akses user aktif
create or replace function public.app_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid() and is_active = true;
$$;

create or replace function public.app_user_unit()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select unit_id from public.profiles where id = auth.uid() and is_active = true;
$$;

-- Aktifkan RLS di semua tabel
alter table public.units enable row level security;
alter table public.profiles enable row level security;
alter table public.locations enable row level security;
alter table public.internships enable row level security;
alter table public.schedules enable row level security;
alter table public.holidays enable row level security;
alter table public.location_assignments enable row level security;
alter table public.evidence enable row level security;
alter table public.attendance_days enable row level security;
alter table public.attendance_events enable row level security;
alter table public.daily_logs enable row level security;
alter table public.log_comments enable row level security;
alter table public.review_requests enable row level security;
alter table public.leave_requests enable row level security;
alter table public.request_keys enable row level security;
alter table public.audit_logs enable row level security;

-- S-01: Cabut seluruh hak tulis langsung klien (semua mutasi lewat API Route Handlers server)
revoke all on
  public.units,
  public.profiles,
  public.locations,
  public.internships,
  public.schedules,
  public.holidays,
  public.location_assignments,
  public.evidence,
  public.attendance_days,
  public.attendance_events,
  public.daily_logs,
  public.log_comments,
  public.review_requests,
  public.leave_requests,
  public.request_keys,
  public.audit_logs
from anon, authenticated;

-- Berikan hak SELECT khusus role authenticated (dibatasi ketat oleh kebijakan RLS di bawah)
grant select on
  public.units,
  public.profiles,
  public.locations,
  public.internships,
  public.schedules,
  public.holidays,
  public.location_assignments,
  public.evidence,
  public.attendance_days,
  public.attendance_events,
  public.daily_logs,
  public.log_comments,
  public.review_requests,
  public.leave_requests,
  public.audit_logs
to authenticated;

-- Kebijakan SELECT aman sesuai cakupan peran
create policy "units_select_authenticated" on public.units
  for select to authenticated
  using (id = public.app_user_unit() or public.app_user_role() = 'admin');

create policy "profiles_select_scope" on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or (public.app_user_role() = 'admin' and unit_id = public.app_user_unit())
    or (
      public.app_user_role() = 'mentor'
      and exists (
        select 1 from public.internships i
        where i.mentor_id = auth.uid() and i.intern_id = profiles.id
      )
    )
  );

create policy "locations_select_unit" on public.locations
  for select to authenticated
  using (unit_id = public.app_user_unit());

create policy "schedules_select_unit" on public.schedules
  for select to authenticated
  using (unit_id = public.app_user_unit());

create policy "holidays_select_unit" on public.holidays
  for select to authenticated
  using (unit_id = public.app_user_unit());

create policy "internships_select_scope" on public.internships
  for select to authenticated
  using (
    intern_id = auth.uid()
    or mentor_id = auth.uid()
    or (public.app_user_role() = 'admin' and unit_id = public.app_user_unit())
  );

create policy "loc_assignments_select_scope" on public.location_assignments
  for select to authenticated
  using (
    exists (
      select 1 from public.internships i
      where i.id = location_assignments.internship_id
        and (
          i.intern_id = auth.uid()
          or i.mentor_id = auth.uid()
          or (public.app_user_role() = 'admin' and i.unit_id = public.app_user_unit())
        )
    )
  );

create policy "attendance_days_select_scope" on public.attendance_days
  for select to authenticated
  using (
    exists (
      select 1 from public.internships i
      where i.id = attendance_days.internship_id
        and (
          i.intern_id = auth.uid()
          or i.mentor_id = auth.uid()
          or (public.app_user_role() = 'admin' and i.unit_id = public.app_user_unit())
        )
    )
  );

create policy "attendance_events_select_scope" on public.attendance_events
  for select to authenticated
  using (
    exists (
      select 1
      from public.attendance_days ad
      join public.internships i on i.id = ad.internship_id
      where ad.id = attendance_events.attendance_day_id
        and (
          i.intern_id = auth.uid()
          or i.mentor_id = auth.uid()
          or (public.app_user_role() = 'admin' and i.unit_id = public.app_user_unit())
        )
    )
  );

create policy "daily_logs_select_scope" on public.daily_logs
  for select to authenticated
  using (
    exists (
      select 1
      from public.attendance_days ad
      join public.internships i on i.id = ad.internship_id
      where ad.id = daily_logs.attendance_day_id
        and (
          i.intern_id = auth.uid()
          or i.mentor_id = auth.uid()
          or (public.app_user_role() = 'admin' and i.unit_id = public.app_user_unit())
        )
    )
  );

create policy "log_comments_select_scope" on public.log_comments
  for select to authenticated
  using (
    exists (
      select 1
      from public.daily_logs dl
      join public.attendance_days ad on ad.id = dl.attendance_day_id
      join public.internships i on i.id = ad.internship_id
      where dl.id = log_comments.daily_log_id
        and (
          i.intern_id = auth.uid()
          or i.mentor_id = auth.uid()
          or (public.app_user_role() = 'admin' and i.unit_id = public.app_user_unit())
        )
    )
  );

create policy "review_requests_select_scope" on public.review_requests
  for select to authenticated
  using (
    exists (
      select 1 from public.internships i
      where i.id = review_requests.internship_id
        and (
          i.intern_id = auth.uid()
          or i.mentor_id = auth.uid()
          or (public.app_user_role() = 'admin' and i.unit_id = public.app_user_unit())
        )
    )
  );

create policy "leave_requests_select_scope" on public.leave_requests
  for select to authenticated
  using (
    exists (
      select 1 from public.internships i
      where i.id = leave_requests.internship_id
        and (
          i.intern_id = auth.uid()
          or i.mentor_id = auth.uid()
          or (public.app_user_role() = 'admin' and i.unit_id = public.app_user_unit())
        )
    )
  );

-- Bukti foto hanya bisa dibaca pemilik (admin tidak otomatis melihat foto mentah)
create policy "evidence_select_owner_or_assigned_mentor" on public.evidence
  for select to authenticated
  using (
    owner_id = auth.uid()
    or (
      public.app_user_role() = 'mentor'
      and exists (
        select 1 from public.internships i
        where i.mentor_id = auth.uid() and i.intern_id = evidence.owner_id
      )
    )
  );

-- Audit log hanya dapat dilihat Admin
create policy "audit_logs_select_admin" on public.audit_logs
  for select to authenticated
  using (public.app_user_role() = 'admin');
