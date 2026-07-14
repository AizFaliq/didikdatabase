-- ============================================================
--  Tuition Centre — Database Schema
--  Run this in Supabase Dashboard > SQL Editor (one shot).
-- ============================================================

-- ---------- profiles (links auth.users -> role) ----------
-- Supabase Auth stores users in auth.users. We keep app-level
-- info (role, display name) in a public profiles table.
create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  full_name  text,
  role       text not null default 'teacher' check (role in ('admin', 'teacher')),
  created_at timestamptz not null default now()
);

-- Auto-create a profile row whenever a new auth user signs up.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email), 'teacher');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- core tables ----------
create table if not exists public.students (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  age          int,
  standard     text,                   -- e.g. "Darjah 5", "Tingkatan 2" (see lib/standards.js)
  school       text,
  address      text,
  start_date   date,
  father_name  text,
  father_phone text,
  father_email text,
  mother_name  text,
  mother_phone text,
  mother_email text,
  -- Legacy columns kept so older views/reports still show a contact even
  -- when only father_*/mother_* are filled in — see Students.jsx's save().
  parent_name  text,
  parent_phone text,
  created_at   timestamptz not null default now()
);

create table if not exists public.teachers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  email      text,
  phone      text,
  subjects   text[] default '{}',      -- assigned subjects, e.g. {Math, Physics}
  created_at timestamptz not null default now()
);

-- Which staff record a login belongs to, so a teacher account's visibility
-- can be scoped to only the classes they teach (see RLS below).
alter table public.profiles
  add column if not exists teacher_id uuid unique references public.teachers (id) on delete set null;

-- administrators: a contact directory for office/admin staff (Pentadbiran) —
-- not tied to app logins at all, just names/contacts for the centre's own
-- reference. `role` is free text (not a fixed enum) since the admin defines
-- their own titles as needed (e.g. "Manager", "Accountant", "Receptionist").
create table if not exists public.administrators (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  email      text not null,
  phone      text not null,
  role       text not null,
  created_at timestamptz not null default now()
);

-- teacher_subject_rates: the hourly rate privately agreed between the
-- centre and a teacher for a given subject — pay varies per teacher and
-- per subject, not a single flat rate. A teacher+subject with no row here
-- is "rate not set" in Kelas Bulanan (RM0, flagged), not a guessed default.
create table if not exists public.teacher_subject_rates (
  id            uuid primary key default gen_random_uuid(),
  teacher_id    uuid not null references public.teachers (id) on delete cascade,
  subject       text not null,
  rate_per_hour numeric not null check (rate_per_hour >= 0),
  created_at    timestamptz not null default now(),
  unique (teacher_id, subject)
);

create table if not exists public.classes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  subject     text,
  level       text,                    -- e.g. "Form 4", "Year 6"
  class_type  text not null default 'group' check (class_type in ('group', 'personal')),
  day_of_week text,                    -- e.g. "Monday"
  start_time  time,
  end_time    time,
  teacher_id  uuid references public.teachers (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- enrollments: the student <-> class many-to-many join table
create table if not exists public.enrollments (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
  class_id    uuid not null references public.classes (id) on delete cascade,
  enrolled_at timestamptz not null default now(),
  unique (student_id, class_id)        -- a student can't be enrolled twice
);

create table if not exists public.attendance (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes (id) on delete cascade,
  student_id   uuid not null references public.students (id) on delete cascade,
  session_date date not null default current_date,
  status       text not null default 'present' check (status in ('present', 'absent')),
  created_at   timestamptz not null default now(),
  unique (class_id, student_id, session_date)
);

-- teacher_attendance: one row per class session tracking whether the
-- assigned teacher showed up, and who covered if not. replacement_teacher_id
-- is a real link (not free text) so Kelas Bulanan can attribute that
-- session's pay to whoever actually covered it. replacement_note is for the
-- opposite case: an ad-hoc cover who isn't a teacher record at all (a
-- stranger, or paid in cash on the spot) — recorded as plain text so
-- attendance history stays accurate without that person's hours/pay ever
-- being attributed to any real teacher in Kelas Bulanan.
create table if not exists public.teacher_attendance (
  id                     uuid primary key default gen_random_uuid(),
  class_id               uuid not null references public.classes (id) on delete cascade,
  session_date           date not null default current_date,
  status                 text not null default 'present' check (status in ('present', 'absent')),
  replacement_teacher_id uuid references public.teachers (id) on delete set null,
  replacement_note       text,
  created_at             timestamptz not null default now(),
  unique (class_id, session_date)
);

-- class_cancellations: marks a class + date as not running (holiday, etc.)
-- so it isn't confused with a session nobody has taken attendance for yet.
create table if not exists public.class_cancellations (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes (id) on delete cascade,
  session_date date not null default current_date,
  reason       text,
  created_at   timestamptz not null default now(),
  unique (class_id, session_date)
);

-- class_expenses: materials a teacher bought for a class (paper, markers,
-- etc.), logged per class per month so it can be added on top of the
-- hours-based payment in the Kelas Bulanan payroll view.
create table if not exists public.class_expenses (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references public.classes (id) on delete cascade,
  month       date not null,           -- first day of the month this expense belongs to
  amount      numeric(10, 2) not null,
  description text,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Deliberately NOT "on delete cascade": billing history matters even after a
-- student leaves. Deleting a student with existing invoices is blocked by
-- this foreign key rather than silently wiping their payment history —
-- Students.jsx surfaces that as a clear message instead of a raw DB error.
create table if not exists public.invoices (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id),
  amount      numeric(10, 2) not null,
  description text,
  due_date    date,
  status      text not null default 'unpaid' check (status in ('paid', 'unpaid')),
  created_at  timestamptz not null default now()
);

create table if not exists public.payments (
  id         uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  amount     numeric(10, 2) not null,
  method     text,                     -- e.g. "cash", "transfer"
  paid_at    timestamptz not null default now()
);

-- ---------- Row Level Security ----------
-- Admins (profiles.role = 'admin') can read/write everything below.
-- Teacher logins can read every class/roster and mark attendance for ANY
-- class (not just their own) — needed so a substitute teacher can cover an
-- absent colleague's session. profiles.teacher_id still exists to identify
-- which staff record a login is, e.g. for Kelas Bulanan's "my own summary"
-- view, but it's no longer used to restrict what a teacher can see/write.
-- Billing stays admin-only throughout.
alter table public.profiles    enable row level security;
alter table public.students    enable row level security;
alter table public.teachers    enable row level security;
alter table public.classes     enable row level security;
alter table public.enrollments enable row level security;
alter table public.attendance  enable row level security;
alter table public.teacher_attendance enable row level security;
alter table public.class_cancellations enable row level security;
alter table public.class_expenses enable row level security;
alter table public.invoices    enable row level security;
alter table public.payments    enable row level security;
alter table public.teacher_subject_rates enable row level security;
alter table public.administrators enable row level security;

-- Role check used by the policies below. A plain (non security-definer)
-- function is fine here because profiles_read (below) already lets any
-- authenticated user read the profiles table, including their own row.
-- Must be defined before any policy references it.
create or replace function public.is_admin()
returns boolean
language sql
stable
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

-- The staff record (teachers.id) linked to the current login, if any. No
-- longer used to scope table RLS (any teacher can touch any class — see
-- above), but still used to scope the "slips" Storage bucket below, so a
-- teacher can only read/write their own generated PDF slips.
create or replace function public.my_teacher_id()
returns uuid
language sql
stable
as $$
  select teacher_id from public.profiles where id = auth.uid();
$$;

-- profiles: a user can read all profiles but only update their own;
-- admins can additionally update any profile (needed to link a login to a
-- teacher record from the Teachers page).
create policy "profiles_read"         on public.profiles for select to authenticated using (true);
create policy "profiles_update"       on public.profiles for update to authenticated using (auth.uid() = id);
create policy "profiles_admin_update" on public.profiles for update to authenticated using (public.is_admin());

-- Attendance-section tables: any authenticated user (admin or teacher) has
-- full access to any class's attendance/cancellations/expenses — a teacher
-- covering someone else's session needs to reach it the same as their own.
do $$
declare t text;
begin
  foreach t in array array['attendance', 'teacher_attendance', 'class_cancellations', 'class_expenses'] loop
    execute format('create policy "%1$s_all" on public.%1$s for all to authenticated using (true) with check (true);', t);
  end loop;
end $$;

-- students: any authenticated user can read, only admins can write.
-- (Not scoped by class — attendance rosters need student names regardless
-- of who teaches the class, and student records aren't otherwise sensitive
-- to a specific class assignment.)
create policy "students_read"         on public.students for select to authenticated using (true);
create policy "students_admin_insert" on public.students for insert to authenticated with check (public.is_admin());
create policy "students_admin_update" on public.students for update to authenticated using (public.is_admin());
create policy "students_admin_delete" on public.students for delete to authenticated using (public.is_admin());

-- teachers: any authenticated user can read (needed for the class picker's
-- "Guru" display), only admins can write.
create policy "teachers_read"         on public.teachers for select to authenticated using (true);
create policy "teachers_admin_insert" on public.teachers for insert to authenticated with check (public.is_admin());
create policy "teachers_admin_update" on public.teachers for update to authenticated using (public.is_admin());
create policy "teachers_admin_delete" on public.teachers for delete to authenticated using (public.is_admin());

-- teacher_subject_rates: agreed pay is sensitive — admins manage every row,
-- a teacher can only read their own (needed so their own Kelas Bulanan view
-- computes the right pay), never another teacher's rate.
create policy "teacher_subject_rates_admin_all" on public.teacher_subject_rates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "teacher_subject_rates_self_read" on public.teacher_subject_rates
  for select to authenticated using (teacher_id = public.my_teacher_id());

-- classes: any authenticated user can read every class (a substitute needs
-- to find and cover a class that isn't their own), only admins can write.
create policy "classes_read" on public.classes for select to authenticated using (true);
create policy "classes_admin_insert" on public.classes for insert to authenticated with check (public.is_admin());
create policy "classes_admin_update" on public.classes for update to authenticated using (public.is_admin());
create policy "classes_admin_delete" on public.classes for delete to authenticated using (public.is_admin());

-- enrollments: any authenticated user can read every roster (needed to mark
-- attendance for a class being covered), only admins can write.
create policy "enrollments_read" on public.enrollments for select to authenticated using (true);
create policy "enrollments_admin_insert" on public.enrollments for insert to authenticated with check (public.is_admin());
create policy "enrollments_admin_update" on public.enrollments for update to authenticated using (public.is_admin());
create policy "enrollments_admin_delete" on public.enrollments for delete to authenticated using (public.is_admin());

-- Billing and the admin-staff directory: admin only, top to bottom. Teacher
-- accounts never reach these pages and shouldn't be able to read the data
-- via the API either.
do $$
declare t text;
begin
  foreach t in array array['invoices', 'payments', 'administrators'] loop
    execute format('create policy "%1$s_admin_all" on public.%1$s for all to authenticated using (public.is_admin()) with check (public.is_admin());', t);
  end loop;
end $$;

-- ---------- storage: generated payment-claim slips (Kelas Bulanan) ----------
-- Private bucket, organized by year/month so admin can browse a whole
-- month's slips together (path: <year>/<month>/<teacher_id>-<file>.pdf).
-- Privacy is scoped by filename (not folder) instead: a teacher can only
-- reach objects whose filename starts with their own teacher id; admins
-- can reach every slip.
insert into storage.buckets (id, name, public)
values ('slips', 'slips', false)
on conflict (id) do nothing;

create policy "slips_all" on storage.objects for all to authenticated
  using (bucket_id = 'slips' and (
    public.is_admin() or storage.filename(name) like (public.my_teacher_id()::text || '-%')
  ))
  with check (bucket_id = 'slips' and (
    public.is_admin() or storage.filename(name) like (public.my_teacher_id()::text || '-%')
  ));

-- ---------- convenience views (Supabase Studio browsing, not used by the app) ----------
-- attendance_readable: eyeballing raw attendance rows in Studio is confusing
-- with just class_id/student_id — this surfaces the class and student names
-- and puts them up front instead. Read-only; a plain view (not security
-- definer) so it still respects the querying role's RLS on the base tables.
drop view if exists public.attendance_readable;
create view public.attendance_readable as
select
  c.name as class_name,
  a.session_date,
  s.name as student_name,
  a.status,
  a.id,
  a.class_id,
  a.student_id,
  a.created_at
from public.attendance a
join public.classes c on c.id = a.class_id
join public.students s on s.id = a.student_id
order by a.session_date desc, c.name;

-- ---------- optional seed data ----------
insert into public.teachers (name, email, subjects) values
  ('Aisha Rahman', 'aisha@centre.test', '{Mathematics, Physics}'),
  ('Daniel Lee',   'daniel@centre.test', '{English, History}')
on conflict do nothing;
