# Centre — Tuition Centre Management (MVP)

A clean React + Supabase app to manage students, teachers, classes, enrollments,
attendance, and billing for a tuition centre.

- **Frontend:** React (Vite) + React Router
- **Backend:** Supabase (PostgreSQL + Auth + auto-generated REST API)
- **Hosting:** Vercel (frontend) + Supabase (managed backend)

---

## 1. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run
   it once, top-to-bottom. This creates all tables, foreign keys, the
   `profiles`/role system, and Row Level Security policies. It's written as a
   one-shot fresh-install script — **do not re-run it on a database that's
   already been provisioned**, since its `create policy` statements aren't
   idempotent (they'll fail with "policy already exists"). Schema changes to
   an existing database should be applied as individual, idempotent SQL
   snippets instead.
3. Create your first user under **Authentication → Users → Add user**. The
   email doesn't need to be real/deliverable — just check **"Auto Confirm
   User"** so no confirmation email is required. A `profiles` row is created
   automatically by a trigger, defaulting to `role = 'teacher'`.
4. To make that user an **admin**, run in SQL Editor:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@centre.com');
   ```
5. Copy your **Project URL** and **anon public key** from
   **Project Settings → API**.
6. Optional: `schema.sql` ends with a seed-data block inserting two
   placeholder teachers — remove it first if you don't want example data.

### Roles

- **admin** — full access to every section.
- **teacher** (referred to as "user" in the UI) — restricted in the UI to
  Attendance and Kelas Bulanan (Monthly Classes) only (`Layout.jsx` hides/
  redirects other routes). Within those two pages:
  - **Attendance**: any teacher can see and mark attendance for *any* class,
    not just their own — this is deliberate, so a substitute can cover an
    absent colleague's session without needing an admin in the loop. When the
    assigned teacher is marked absent, the person marking attendance picks a
    **Guru ganti** (replacement teacher) from a dropdown of real teacher
    records (`teacher_attendance.replacement_teacher_id`).
  - **Kelas Bulanan**: still only shows a teacher their *own* summary
    (matched via `profiles.teacher_id`), even though the underlying data is
    now broadly readable — this is a UI-level filter, not RLS. A session's
    hours/pay follow whoever actually taught it: the replacement teacher gets
    full credit for a session they covered, the absent teacher gets none.
  - Billing and all admin-only tables remain fully locked to admin via RLS,
    same as before.

There is no self-signup. To add a teacher login after initial setup:
1. Create the user the same way as step 3 above (defaults to `role = 'teacher'`).
2. Go to the **Guru** (Teachers) page → edit the relevant teacher → pick their
   login from the **Login account** dropdown. This sets `profiles.teacher_id`,
   which is what lets Kelas Bulanan find "their own" summary. Until linked,
   that login's Kelas Bulanan page shows nothing (their Attendance access
   works regardless, since that's open to every teacher).

## 2. Run locally

```bash
cp .env.example .env.local      # then paste your Supabase URL + anon key
npm install
npm run dev                     # http://localhost:5173
```

## 3. Deploy to Vercel

1. Push this folder to a GitHub repo.
2. In Vercel: **New Project → Import** the repo (framework auto-detected as Vite).
3. Add Environment Variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Deploy. `vercel.json` already routes all paths to `index.html` for the SPA.

---

## Project structure

```
src/
  lib/supabaseClient.js     # single Supabase client
  context/AuthContext.jsx   # session + role state, signIn / signOut
  components/
    Layout.jsx              # sidebar + main shell
    ProtectedRoute.jsx      # redirects unauthenticated users to /login
    Modal.jsx               # reusable modal (Esc to close)
    DataTable.jsx           # consistent table with empty states
    StatCard.jsx            # dashboard stat
    StatusPill.jsx          # paid/unpaid, present/absent badge
  pages/
    Login.jsx
    Dashboard.jsx           # stat cards + 6-month payments chart
    Students.jsx            # full CRUD example
    StudentProfile.jsx      # profile + enrolled classes + invoices
    Teachers.jsx            # CRUD + subject assignment + login-account linking
    Classes.jsx             # CRUD + teacher assign + view roster
    Enrollments.jsx         # student <-> class join management
    Attendance.jsx          # mark present/absent per session (role-scoped)
    MonthlyClasses.jsx      # Kelas Bulanan: hours/payment/materials per teacher per month
    Billing.jsx             # invoices + record payments (admin only)
supabase/schema.sql         # run this once in Supabase
```

---

## After-MVP improvements

- **Toasts instead of `alert()`** and inline form validation.
- **Partial payments:** sum `payments.amount` per invoice and mark `paid` only
  when the total covers the invoice; show a running balance.
- **Real pay rates:** Kelas Bulanan currently uses one flat `RATE_PER_HOUR`
  placeholder (`MonthlyClasses.jsx`) for every teacher/subject — swap for a
  real per-teacher or per-subject rate once the actual pay structure is decided.
- **Search, sorting, and pagination** on the tables once data grows.
- **Attendance history** view per student, and attendance-rate stats.
- **Soft deletes** (`deleted_at`) so records can be restored.
- **Code-split** the bundle (lazy-load routes / the chart) to cut initial JS.

## Scaling ideas

- Move revenue/unpaid aggregates into **Postgres views or RPC functions** so the
  dashboard does one round-trip instead of computing in the browser.
- Add **database indexes** on foreign keys (`enrollments.class_id`,
  `attendance.session_date`, `invoices.status`) for faster lookups.
- **Realtime** subscriptions for live attendance across devices.
- **Supabase Storage** for student documents / receipts.
- Scheduled **Edge Functions** to auto-generate monthly invoices and send
  payment reminders.
- Multi-branch support via a `branches` table and a `branch_id` on each record.
