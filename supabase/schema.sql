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
  school       text,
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

-- Public-safe read-only view for the unauthenticated "Pembayaran Guru" page:
-- exposes only name + subjects (never email/phone). Runs with the view
-- owner's privileges, so it bypasses the teachers table's RLS by design —
-- the anon grant below is what makes it reachable without login.
create or replace view public.teacher_directory as
  select id, name, subjects from public.teachers order by name;

grant select on public.teacher_directory to anon;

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
-- assigned teacher showed up, and who covered if not.
create table if not exists public.teacher_attendance (
  id                  uuid primary key default gen_random_uuid(),
  class_id            uuid not null references public.classes (id) on delete cascade,
  session_date        date not null default current_date,
  status              text not null default 'present' check (status in ('present', 'absent')),
  replacement_teacher text,
  created_at          timestamptz not null default now(),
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

create table if not exists public.invoices (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.students (id) on delete cascade,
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
-- MVP policy: any authenticated (logged-in) user can read/write.
-- Role-based restrictions (e.g. teachers read-only on billing) are
-- listed in the README as a post-MVP hardening step.
alter table public.profiles    enable row level security;
alter table public.students    enable row level security;
alter table public.teachers    enable row level security;
alter table public.classes     enable row level security;
alter table public.enrollments enable row level security;
alter table public.attendance  enable row level security;
alter table public.teacher_attendance enable row level security;
alter table public.class_cancellations enable row level security;
alter table public.invoices    enable row level security;
alter table public.payments    enable row level security;

-- profiles: a user can read all profiles but only update their own.
create policy "profiles_read"   on public.profiles for select to authenticated using (true);
create policy "profiles_update" on public.profiles for update to authenticated using (auth.uid() = id);

-- Helper to apply the same "any authenticated user" policy to a table.
do $$
declare t text;
begin
  foreach t in array array[
    'students','teachers','classes','enrollments','attendance','teacher_attendance','class_cancellations','invoices','payments'
  ] loop
    execute format('create policy "%1$s_all" on public.%1$s for all to authenticated using (true) with check (true);', t);
  end loop;
end $$;

-- ---------- optional seed data ----------
insert into public.teachers (name, email, subjects) values
  ('Aisha Rahman', 'aisha@centre.test', '{Mathematics, Physics}'),
  ('Daniel Lee',   'daniel@centre.test', '{English, History}')
on conflict do nothing;
