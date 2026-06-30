# Centre — Tuition Centre Management (MVP)

A clean React + Supabase app to manage students, teachers, classes, enrollments,
attendance, and billing for a tuition centre.

- **Frontend:** React (Vite) + React Router
- **Backend:** Supabase (PostgreSQL + Auth + auto-generated REST API)
- **Hosting:** Vercel (frontend) + Supabase (managed backend)

---

## 1. Set up Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and run it.
   This creates all tables, foreign keys, the `profiles`/role system, and Row
   Level Security policies.
3. Create your first user under **Authentication → Users → Add user**
   (set a password; "Auto Confirm User" on). A `profiles` row is created
   automatically by a trigger.
4. To make that user an **admin**, run in SQL Editor:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'you@centre.com');
   ```
5. Copy your **Project URL** and **anon public key** from
   **Project Settings → API**.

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
    Teachers.jsx            # CRUD + subject assignment
    Classes.jsx             # CRUD + teacher assign + view roster
    Enrollments.jsx         # student <-> class join management
    Attendance.jsx          # mark present/absent per session
    Billing.jsx             # invoices + record payments
supabase/schema.sql         # run this once in Supabase
```

---

## After-MVP improvements

- **Toasts instead of `alert()`** and inline form validation.
- **Partial payments:** sum `payments.amount` per invoice and mark `paid` only
  when the total covers the invoice; show a running balance.
- **Role-based UI + policies:** hide Billing edits from teachers and tighten the
  RLS policies (e.g. teachers can only read classes they're assigned to).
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
