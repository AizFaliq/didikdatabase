# Centre — Tuition Centre Management (MVP)

A clean React + Supabase app to manage students, teachers, classes, enrollments,
attendance, monthly teacher payroll, and billing for a tuition centre.

- **Frontend:** React (Vite) + React Router
- **Backend:** Supabase (PostgreSQL + Auth + Storage + auto-generated REST API)
- **Hosting:** Vercel (frontend) + Supabase (managed backend)
- **PDF generation:** jsPDF + jspdf-autotable, lazy-loaded on demand
- **Tests:** Vitest (`npm test`) — currently covers the Kelas Bulanan pay-attribution logic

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
   - No manual "Enable RLS" step needed anywhere — the script already runs
     `alter table ... enable row level security` for every table and creates
     every policy. The "Enable Row Level Security" checkbox some UIs show is
     only relevant if you create a table by hand via Table Editor, which
     this setup never does.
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
    records (`teacher_attendance.replacement_teacher_id`), or **"Lain (bukan
    guru pusat / dibayar tunai)"** for an ad-hoc/stranger cover paid in cash
    outside the app (`teacher_attendance.replacement_note`, free text —
    intentionally has no teacher record to credit, see below). Saving asks
    for confirmation, then the Save/Cancel buttons are replaced by a "saved"
    note until something changes again.
  - **Kelas Bulanan**: still only shows a teacher their *own* summary
    (matched via `profiles.teacher_id`), even though the underlying data is
    now broadly readable — this is a UI-level filter, not RLS. A session's
    hours/pay follow whoever actually taught it: the replacement teacher gets
    full credit for a session they covered, the absent teacher gets none, and
    a session covered externally (`replacement_note`, no real teacher record)
    is left uncredited entirely rather than guessing who to pay. Pay is
    computed from **`teacher_subject_rates`** — an hourly rate individually
    agreed per teacher per subject (managed on the Teachers page); a
    teacher+subject with no rate configured shows RM0 and a "Kadar belum
    ditetapkan" flag rather than a placeholder number. Generating a slip asks
    for confirmation, builds a PDF (jsPDF), opens it in a new tab, and
    uploads it to the private `slips` Storage bucket at
    `<year>/<month>/<teacher_id>-<file>.pdf` — organized by month for admin
    to browse, but a teacher's own login can still only reach objects whose
    filename starts with their own teacher id (RLS via `my_teacher_id()`).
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

Run `npm test` to run the test suite (Vitest). It currently covers
`src/lib/monthlyPay.js` — the Kelas Bulanan pay-attribution logic (who gets
credited/paid for a session, substitute handling, missing-rate handling) —
since that's the code most likely to silently mispay someone if it regresses.

## 3. Deploy to Vercel

1. Push this folder to a GitHub repo.
2. In Vercel: **New Project → Import** the repo (framework auto-detected as Vite).
3. Add Environment Variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
4. Deploy. `vercel.json` already routes all paths to `index.html` for the SPA.

---

## Project structure

```
src/
  lib/
    supabaseClient.js       # single Supabase client
    parseRegistration.js    # parses a pasted WhatsApp registration message into student form fields
    monthlyPay.js           # pure pay-attribution logic for Kelas Bulanan (unit-tested, no React/Supabase)
    monthlyPay.test.js      # Vitest suite for the above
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
    Students.jsx            # full CRUD + "Tampal dari WhatsApp" paste-to-autofill tab
    StudentProfile.jsx      # profile + enrolled classes + invoices
    Teachers.jsx            # CRUD + subject/hourly-rate assignment + login-account linking
    Classes.jsx             # CRUD + teacher assign + view roster
    Enrollments.jsx         # student <-> class join management
    Attendance.jsx          # mark present/absent per session (open to any teacher, substitute-aware)
    MonthlyClasses.jsx      # Kelas Bulanan: hours/payment/materials per teacher per month + PDF slip generation
    Billing.jsx             # invoices + record payments (admin only)
supabase/schema.sql         # run this once in Supabase (fresh install only — see below)
```

---

## After-MVP improvements

- **Toasts instead of `alert()`** and inline form validation.
- **Partial payments:** sum `payments.amount` per invoice and mark `paid` only
  when the total covers the invoice; show a running balance.
- **Teacher "paid" status:** once a teacher sends their generated slip to
  admin, payout currently happens outside the app (cash) with no in-app
  record of whether it was actually paid — deliberately deferred, not
  forgotten (see below).
- **Parent-facing payment status:** rejected for now — the admin would have
  to manually mark "payment accepted" per student potentially hundreds of
  times a month with no confirmed demand for it yet. Revisit only once the
  client actually asks for it.
- **External-cover visibility in Kelas Bulanan:** a session covered by
  someone outside the system (`replacement_note`) is correctly excluded from
  everyone's pay, but there's no on-screen count of how many such sessions
  happened this month — would be a small, purely informational addition.
- **Orphaned Storage objects:** slips generated before the `<year>/<month>/…`
  path reorg still sit at the old `<teacher_id>/<file>.pdf` path — harmless,
  only admin can reach them now, never cleaned up.
- **Search, sorting, and pagination** on the tables once data grows.
- **Attendance history** view per student, and attendance-rate stats.
- **Soft deletes** (`deleted_at`) so records can be restored.
- **Code-split** the bundle (lazy-load routes / the chart / jsPDF) to cut
  initial JS — jsPDF is already lazy-loaded on demand, but the main bundle
  itself still exceeds Vite's 500kB chunk-size warning.
- **Class-schedule conflict detection** — nothing currently stops two classes
  being created for the same teacher at overlapping times. Deliberately
  skipped for now on the assumption the admin manages scheduling carefully.
- **Broader test coverage** — only `monthlyPay.js` (Kelas Bulanan pay
  attribution) has tests so far, chosen because it's the code most likely to
  silently mispay someone if it regresses. Other business logic (billing,
  attendance) has none yet.

### A note on the Supabase free tier

This project currently runs on Supabase's free tier, which has two practical
implications worth knowing about now that it holds real attendance/payment/
payroll data:
- **No automatic backups / point-in-time recovery** — those start on the
  paid Pro tier. Consider periodically exporting the database yourself
  (`pg_dump`, or Studio's export) until/unless you upgrade.
- **Projects auto-pause after a period of inactivity** and need a manual
  "resume" click in the Supabase dashboard — could look like a mystery
  outage after a quiet week (e.g. school holidays) if nobody's aware of it.

## Scaling ideas

- Move revenue/unpaid aggregates into **Postgres views or RPC functions** so the
  dashboard does one round-trip instead of computing in the browser.
- Add **database indexes** on foreign keys (`enrollments.class_id`,
  `attendance.session_date`, `invoices.status`) for faster lookups.
- **Realtime** subscriptions for live attendance across devices.
- **Supabase Storage is already used** for generated payment slips (the
  `slips` bucket) — the same pattern (private bucket, filename/foldername
  scoped RLS) could extend to student documents/receipts.
- Scheduled **Edge Functions** to auto-generate monthly invoices and send
  payment reminders.
- Multi-branch support via a `branches` table and a `branch_id` on each record.
