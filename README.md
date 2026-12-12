# Jetro Knowledge Hub

Internal learning platform built from the Kejasamargaan training notes. The
repository contains only the public application shell. **Learning content lives
in Supabase and is protected by Supabase Auth + Row Level Security (RLS).**

## Architecture

- `src/pages/index.html` is the Knowledge Hub shell. `build.py` inlines
  `src/css/app.css` and `src/js/app.js`, then writes `dist/index.html`. It
  contains the login screen and the app shell, but **no learning content**.
- `src/pages/jh.html` is the Jetro Hub Angkatan experience. It uses the same
  Supabase Auth session as the Knowledge Hub.
- Reusable sidebar/navbar fragments live in `src/components/` and are expanded
  while building. No page has to copy the sidebar shell by hand.
- Supabase stores the shared knowledge row in `public.hub_state` and the quiz
  bank in the quiz tables. Direct table access is revoked; data is reached
  through RLS-protected tables and scoped RPCs.
- The browser only uses the **publishable/anon key**. The `service_role` key is
  never shipped to the browser.
- GitHub Pages publishes only `dist/` (`index.html`, `jh.html`, `admin.html`,
  the Whistle pages, and `assets/`). The HTML is public by nature; the data is
  not.

### Jetro Hub Angkatan

`jh.html` is a data-driven archive. The searchable angkatan picker switches
between cohorts present in `DATA.cohorts`; the bundled and verified cohort is
**Angkatan 2026 — Batch 2 (2026–2027)**. Owners can add another angkatan from
the picker or **Kelola angkatan**, then switch to it instantly.

- `assets/angkatan-data.js` — seed/fallback data, one object per cohort.
- `assets/angkatan.js` — 3D canvas map, 2D hierarchy, division inspector,
  directory and profile modal.
- `assets/jetro-hero.js` / `.css` — the "Jetro in Motion" hero; the nine
  division cards form a wheel that can be dragged or stepped left/right, and
  each card opens its division.
- `assets/leaders-story.js` / `.css` — the **Meet Our Leaders** cinematic
  section immediately after Jetro in Motion. It opens with the group cutout on
  a half-height panel, then scroll-reveals Ketua Angkatan and the two Wakil
  Ketua through a soft directional wipe. The four-stage progress rail includes
  GROUP, 01, 02, and 03. Everyone sees the current archive state live (15s
  polling); owner/admin can edit names, roles, quotes, biodata, and group/
  portrait images directly from the page. Edits are stored in
  `angkatan_state.leadershipPresentation`; uploaded images go to the private
  `jetro-angkatan` bucket. Mobile keeps the same four-stage cinematic sequence
  with full-width portraits and a tappable progress pill; very short screens
  use a compact portrait-first layout. Reduced motion shows a static version.
  A **Leaders** item in both navigations jumps directly to the section.
- `assets/division-hall.js` / `.css` and `assets/three.module.min.js` — the
  per-division gallery overlay (`#divisi/<id>`): a curved WebGL corridor of
  member portraits with a list view fallback. Loaded on first open.
- `assets/angkatan.css` / `assets/angkatan-editor.css` — presentation.
- `assets/agenda-calendar.js` - Agenda & Kalender tab. Shared events live in
  `public.agenda_events` (migration 22, extended by migrations 28 and 32),
  update live through Supabase Realtime, and fall back to polling when the
  socket is unavailable. Every approved member can create an event and manage
  their own entries; editors manage all entries. Events support structured
  start/end times, a separate **lokasi agenda** and **titik temu** with its own
  meeting time, organizer, status (`upcoming`/`ongoing`/`completed`/
  `cancelled`), recurrence (`daily`/`weekly`/`monthly`/`yearly`), an optional
  recurrence end date, and birthday styling. Members can RSVP **attending** or
  **not attending** (one row per member per event) and see live counts plus an
  organizer-only attendee list. A separate `member_availability` table lets
  members mark all-day or time-range unavailability; the calendar shows the
  actual unavailable member names, and an attending RSVP that overlaps an
  unavailable slot raises a reviewable warning without changing the RSVP.
  RSVP and availability writes go through security-definer RPCs that derive
  the member from `auth.uid()`; direct table access is revoked. National
  holidays and cuti bersama are fetched from the public `rust.am` JSON API
  instead of being hardcoded in the repository.
  **The agenda is private:** RLS only allows approved authenticated members to
  read it, and birthdays/unavailable dates are never exposed on public pages.
- `assets/bingo.js` / `assets/bingo.css` - Bingo Perkenalan modal with 4x4 and
  6x6 boards. Correct answers earn 10 base points plus up to 20 speed points;
  a completed line adds 50. Points are stored per logged-in user in
  `public.game_scores` (migration 25) and shown on the leaderboard; admins can
  adjust them from the **Poin Game** tab.
- `assets/angkatan-editor.js` — owner/admin/maintainer editor: add/edit cohort,
  divisions, members, leadership, positions, searchable selects, and photo
  upload (single or bulk by filename).
- `migration/20_angkatan_storage.sql` — private Storage bucket
  `jetro-angkatan` plus RLS policies.
- `migration/21_angkatan_state.sql` — editable `public.angkatan_state` JSON row
  with editor-only writes.

Member photographs are **Supabase Storage objects**, not files in Git. The
bucket is private; the page requests short-lived signed URLs after login. The
`assets/angkatan/` working folder is gitignored and must never be committed.

#### Editing

1. Sign in as `owner`, `admin`, or `maintainer`.
2. Open **Kelola angkatan**.
3. Edit any cohort field, add divisions/members, set the Ketua/Wakil, assign a
   division coordinator, or upload photos.
4. Bulk upload matches each filename to a member by normalized full name or
   member id (for example `Rafi Kamil Arief.webp` or `rafi-kamil-arief.jpg`).
   Unmatched files can be assigned manually.

All editor dropdowns are searchable. Changes are saved to
`public.angkatan_state`; photos are uploaded to the private bucket. The
Knowledge Hub quiz system is intentionally untouched — the new Jetro Hub games
module is a separate future integration.

#### Roadster numbers

Every member has a verified `JETRO Roadster` number from the source deck. The
number remains visible in the member profile and in `activityScope()`; the old
directory quick-search bar has been removed. Numbers are never reassigned
automatically.

#### Future games isolation

`window.JetroAngkatan.activityScope()` returns the active `angkatanId`, member
ids, full names, and Roadster numbers. The games developer must persist the same
`angkatanId` on activities, attempts, and leaderboards, and enforce it in
Supabase RLS/RPCs — not only in the browser. The current UI exposes only
`2026-b2` and labels the games section with that scope.

### Whistle — public message wall + private inbox

Whistle adds two surfaces:

- **`whistle.html`** — public, no login. It shows the one active recipient
  campaign and every published message on that campaign's wall. Visitors can
  send anonymous or named messages through a multi-step dialog. The page is
  **link-only**: it is intentionally absent from the app picker and from every
  other app UI. Its link is surfaced only inside the Admin Module (**Tautan**
  and the **Whistle** tab) for owner/admin.
- **`whistle-app.html`** — the logged-in inbox. Approved users can read and
  search messages; owner/admin can moderate, delete, manage campaigns, upload
  the recipient photo, and choose the single active campaign.

The initial active campaign is **Jemmy Darusman — Persuasive Communicative
Training for Jet Roadster 2026 Batch 2 PT Jasamarga (Persero) Tbk**. It is
seeded by `migration/27_whistle.sql` without a photo; an admin uploads the photo
once from the campaign editor.

Storage and privacy:

- Recipient photos live in the public Supabase Storage bucket `jetro-whistle`
  (required because the public wall is anonymous). Upload/update/delete are
  owner/admin only; images are never committed to Git.
- Messages, contacts, and IP hashes live in `public.whistle_messages`. The
  tables have RLS enabled and no direct PostgREST grants; all access goes
  through security-definer RPCs.
- `get_whistle_public()` returns only the active campaign's safe fields and
  published messages. It masks named senders to `First L.` and never returns
  contact details or raw IPs.
- `submit_whistle_message()` is the only anonymous write path. It validates the
  active campaign, length, category, a honeypot field, and a hashed-IP flood
  guard. New messages are `pending` when the campaign enables moderation,
  otherwise `published`.
- `get_whistle_inbox()` requires an approved active profile. Contact details
  are returned only to owner/admin.

Moderation and campaigns:

- **Inbox** — search and filter by category, status, and campaign; open a
  message to publish, hide, or delete it; export CSV/JSON (admin).
- **Kampanye** — create/edit a recipient, event, description, photo,
  public-wall visibility, anonymous policy, moderation, and open/closed state.
  Campaigns are intentionally open-ended: the old close-date field is removed,
  migration 30 clears any legacy deadline, and migration 31 reopens the active
  campaign once. Only one campaign can be active at a time; the manual
  **Buka pengiriman pesan** switch still lets an admin close it deliberately.
- **Admin → Tautan** — lists every app entry point, including the existing
  Knowledge Hub, Jetro Hub, Admin, the Whistle inbox, the public Whistle link,
  and certificate verification. It has copy buttons and a QR code for the
  public Whistle link.

App access is controlled by the `whistle_app` flag (enabled / WIP / allowed
roles) in **Admin → Apps**. The owner role is always retained for Whistle
Inbox, so an admin cannot accidentally lock the recovery account out. Local
development adds a simulated storage bucket under `.local-storage/`
(gitignored) so photo upload can be tested offline.

## Access model

| Role | Capabilities |
| --- | --- |
| `owner` | Everything, including appointing admins. Cannot be edited by admins. |
| `admin` | Approve/reject signups, manage maintainer/viewer roles, analytics, content, quiz. |
| `maintainer` | Read and edit content/quiz. |
| `viewer` | Read material and take quizzes. No edits. |

New signups are **pending** by default. Pending and rejected accounts can log in
but cannot read any hub data: `can_access_hub()` returns false, RLS blocks the
row, and every quiz/analytics RPC starts with `assert_hub_member()` or
`assert_hub_editor()`.

The owner account is `pepsimanps4@gmail.com` (change it in
`migration/13_roles_signup.sql` if needed).

## Admin app (`admin.html`)

Admin functions live in a separate app, not inside every menu. It is the
**Admin** card in the app picker and uses the same `jmhub.auth` Supabase session
as the Knowledge Hub.

Tabs:

- **Ringkasan** — active users now and visit totals.
- **Pengguna** — approve/reject, roles, activate/deactivate, send password
  reset, and **Tambah akun** (name/email/temporary password/role).
- **Poin Game** — per-player game points (currently Bingo Perkenalan):
  add a custom positive/negative amount with a reason (no 100k cap), reset
  one player, or reset all. Changes are audited in
  `public.game_point_adjustments`.
- **Modul berubah** — recent content edits with editor name.
- **Analitik** — account, name, role, page, device, and masked IP history.
- **Data** — export a JSON backup.
- **Apps** — Jetro Hub **WIP** toggle and role access list. If WIP is on, only
  the selected roles can open Jetro Hub; if off, all approved roles can. The
  picker card shows **WIP** and is disabled for roles without access.

Only `owner`/`admin` can open it; maintainers keep contextual edit controls in
the Knowledge Hub, and viewers have neither. `admin.html` is statically public
like every GitHub Pages file, but every RPC and RLS policy re-checks the role
server-side. The main Knowledge Hub nav no longer carries the old `Data &
pengaturan` and `Kelola pengguna` menus.

## Public signup and approval

1. A user opens the site and clicks **Daftar akun**.
2. Supabase Auth creates the account. The `handle_new_user()` trigger inserts a
   `public.profiles` row with `role='viewer'`, `status='pending'`.
3. The user confirms their email if email confirmation is enabled, then logs in.
   They see **Menunggu persetujuan**.
4. An owner/admin opens **Kelola pengguna** (`#/users`), approves or rejects the
   account, and sets the role.
5. Approval flips `profiles.status` to `approved`; the next request passes RLS.

### Creating the owner / first admin

The owner account must exist in Supabase Auth. Either:

- **Dashboard:** Authentication → Users → Add user. Use
  `pepsimanps4@gmail.com`, set a strong password, and enable auto-confirm.
  The trigger makes that email `owner/approved`.
- **Local script:** `node scripts/create_admin.mjs` with
  `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set in the environment. The
  password is typed locally and is never written to disk. The service-role key
  is used only by this local script, never by the website.

### Signup confirmation and admin-created accounts

- Keep **email signup enabled**; the approval gate is `profiles.status='pending'`.
- To make signup instant (no confirmation email), turn off
  **Confirm email** in Supabase → Authentication → Sign In / Providers → Email.
  New accounts then receive a session immediately, still show the pending
  screen, and cannot read data until an admin approves them.
- If confirmation stays on, the user must confirm before logging in; Supabase's
  built-in mailer has strict rate limits. Configure custom SMTP for volume.
- **Admin add account:** open the **Kelola pengguna** page and use
  **Tambah akun baru di Supabase Auth**. Creating Auth users requires the
  service-role/Admin API, so it must happen in the Supabase dashboard (or a
  server-side Edge Function), never in the static browser app. Add the user,
  then approve/set their role on the same admin page.

### Profile, lock, and live users

- Users edit **Nama lengkap**, **Nama panggilan**, and **Bidang** from the
  account dialog (top-right name). The name is shown in the top bar, the app
  picker, and the admin list.
- The **🔒 Kunci** button locks the tab and clears rendered content; reopening
  requires the account password. The separate **⎋ Keluar** button logs out and
  clears the Supabase session.
- Admins see **Aktif sekarang** and **Riwayat kunjungan** with the account,
  name, nickname, role, path, and masked IP. This is admin-only via
  `get_hub_live_users()` / `get_hub_recent_users()`.

### Password reset

The login screen has **Lupa password?**. It calls Supabase's recovery endpoint
and the reset link returns to the current origin; the app detects
`type=recovery` and opens the change-password dialog. Add both
`https://jetro.site/` and `https://mobs3288.github.io/jm-knowledge-hub/` to
Supabase Authentication → URL Configuration → Redirect URLs (and set the Site URL
to the domain you actually use) or the link falls back to localhost. Signup
confirmation emails use the same Site URL.

## Setup

1. Create a Supabase project.
2. Run the SQL migrations in order. The included
   `.github/workflows/migrate.yml` applies new/changed files on `main` when the
   `SUPABASE_DB_URL` secret is configured.
3. Set the GitHub repository variables `SUPABASE_URL` and
   `SUPABASE_ANON_KEY` (publishable key only).
4. Create the owner account (see above).
5. Deploy. The build fails closed if the Supabase variables are missing, so
   content cannot be embedded in the public HTML by accident.

The quiz bank and knowledge content were migrated into Supabase. There are no
`knowledge.json`, `data.js`, or `sources/` files in the repository; keep local
backups outside Git.

## Editing content

- `owner`, `admin`, and `maintainer` accounts can turn on **Mode edit** and edit
  sessions, topics, blocks, cheat sheets, paths, and the quiz bank.
- `viewer` accounts do not see edit controls and the action handlers reject
  edits even if called manually.
- Writes go to `public.hub_state` through PostgREST with the user's JWT; RLS
  requires an approved profile.
- Local data is kept in memory only. Reloading the page requires a valid session
  and fetches fresh data. Use **Export JSON** for backups.
- The Data page (`#/data`) is admin-only and shows masked analytics.

## Jetro Hub Bingo photos

- Bingo uses the current Angkatan roster and photos from the private
  `jetro-angkatan` bucket created by `migration/20_angkatan_storage.sql`.
  The existing Angkatan media loader requests short-lived signed URLs for
  approved users; no second bucket, photo upload, or roster table is needed.
- The game uses each member's Roadster ID and first two name tokens for answer
  choices, for example `Jet00251_Grace Mutiara`.
- Source photos under `assets/games/participants/` are local-only and ignored
  by Git; Bingo does not read or deploy that folder.

## Security rules

- **Never** put the `service_role`/secret key in the frontend, `dist/index.html`,
  `src/js/app.js`, Git, or a screenshot. It bypasses RLS.
- Only the publishable/anon key may be embedded in the static shell.
- RLS must stay enabled on `hub_state`, `profiles`, `devices`, `hub_visits`,
  `hub_presence`, `jm_flags`, and the quiz tables.
- `verify_quiz_certificate` is the only intentionally public RPC (QR
  verification). It returns masked NK and no sensitive internal fields.
- Public HTML cannot be made secret on GitHub Pages. `robots.txt` and the
  `noindex` meta tag discourage search engines, but a determined person can still
  fetch the HTML. Confidential data is protected by RLS, not by hiding the file.
- **Direct API calls:** a static SPA cannot prevent someone from calling the
  Supabase URL directly. What it *can* do, and does, is make the anonymous key
  useless for data: RLS returns 401/0 rows, pending accounts are blocked by
  `can_access_hub()`, viewers cannot write, and quiz/analytics RPCs start with
  `assert_hub_member()`/`assert_hub_editor()`. An **approved** user can still
  call APIs that their role allows; that is inherent to a browser app. To stop
  even that, you would need a server-side proxy/BFF and rate limiting, which is a
  different architecture.
- Search engines may already have cached the old public site. After deploying,
  use Google Search Console → Removals if you need to request removal.
- Revoke access by setting `profiles.active=false` or deleting the Auth user.
  `can_access_hub()` checks `active`.
- The owner can appoint admins. Admins cannot modify owners or other admins, and
  nobody can change their own role/status through the UI.

## Repo structure

```
KnowledgeHub/
├─ src/
│  ├─ pages/                 HTML apps: index, jh, admin, whistle, whistle-app
│  ├─ components/            reusable sidebar, topbar/navbar, env badge, app switcher
│  ├─ css/                   app.css, admin.css, jh.css (page-shell styles)
│  └─ js/                    app.js, admin.js, jh.js (page-shell scripts)
├─ assets/                   feature modules, fonts, images, vendor files
│  ├─ logo.png / fonts / qrcode.js
│  ├─ leaders/               optimized group + three leadership portraits
│  ├─ leaders-story.js / .css   Meet Our Leaders cinematic section + editor
│  ├─ whistle-core.js        shared env guard, RPC/auth, storage, formatting
│  ├─ whistle-public.js / .css   public wall, shader background, compose flow
│  └─ whistle-app.js / .css      inbox, moderation, campaign editor
├─ build.py                  composes src/ into dist/ (fails without prod config)
├─ scripts/
│  ├─ site_build.py          renderer: includes, components, inlining, dist copy
│  ├─ local_server.mjs       local Supabase simulation; serves dist/
│  ├─ apply_migrations.py    applies pending SQL once
│  └─ create_admin.mjs       local owner-account creator (service key stays local)
├─ tests/
│  ├─ unit/                  build-engine and site-structure unit tests
│  └─ *-check.*              feature/security regression checks
├─ dist/                     generated deployable site (gitignored)
├─ robots.txt                disallow indexing
├─ migration/                1..34 SQL migrations
└─ .github/workflows/        pages.yml, migrate.yml
```

### Source to deployment

- Edit pages in `src/pages/`, not in `dist/`.
- Edit shared chrome in `src/components/`. Use `<!-- @component ... -->` for
  slot-based fragments and `<!-- @include ... -->` for small token fragments.
- Keep page-shell CSS/JS in `src/css/` and `src/js/`; keep reusable feature
  modules in `assets/`.
- Run `python build.py --env local` (or start the local server) to regenerate
  `dist/`. `dist/` is disposable and must never be edited by hand.

## Threat model notes

Protected: knowledge content, quiz bank/answer keys, participant results,
certificates (except public QR verification), analytics, user list, role
changes, Whistle contacts, unpublished/hidden Whistle messages, and the private
Jetro Hub agenda (including birthdays and unavailable dates).

Not protected: the fact that the site exists, the application JavaScript, the
logo, the login/registration UI, and the Whistle campaign fields/messages that
an admin explicitly published to the public wall. GitHub Pages always serves
these publicly.

If you need the **page itself** hidden (not just the data), put the site behind
an identity-aware proxy such as Cloudflare Access, or host it on a platform with
built-in SSO. The Supabase login gate remains mandatory in every case.

---

## Local Development vs Production Environment Separation

This project enforces strict isolation between **local development (`local`)** and **production (`production`)**.

### How Local Mode Works

- **Default environment:** Running `python build.py` (without `--env`) or `node scripts/local_server.mjs` always defaults to `local` mode.
- **Zero production dependencies:** Local mode does not require `.env`, production Supabase credentials, or internet access.
- **Isolated local simulation server:** `scripts/local_server.mjs` serves all static apps (`index.html`, `jh.html`, `admin.html`) on `http://127.0.0.1:4173` and simulates Supabase Auth (`/auth/v1/*`), PostgREST (`/rest/v1/*`), RLS role/status checks, and all RPCs (`/rest/v1/rpc/*`) backed by `.local-db.json` (gitignored).
- **Visual indicator:** A `LOCAL` badge is shown in the top bar of Knowledge Hub, Jetro Hub, and Admin when running in `local` mode.
- **Runtime & build guardrails:** `build.py` and the browser apps (`src/js/app.js`, `src/js/admin.js`, `src/js/jh.js`) fail loudly if a production `*.supabase.co` URL is used in `local` mode, or if a local/mock URL/key is used in `production` mode.

### Starting the Application Locally

```powershell
node scripts/local_server.mjs
```

This automatically builds the deployable site into `dist/` in `local` mode and
starts the server at `http://127.0.0.1:4173`. All app URLs are served from
`dist/`:

- **Knowledge Hub:** `http://127.0.0.1:4173/index.html`
- **Jetro Hub:** `http://127.0.0.1:4173/jh.html`
- **Admin:** `http://127.0.0.1:4173/admin.html`
- **Whistle inbox:** `http://127.0.0.1:4173/whistle-app.html`
- **Whistle public (link-only):** `http://127.0.0.1:4173/whistle.html`

### Tests

```powershell
# Fast unit tests for the component renderer and repository layout
python -m unittest discover -s tests/unit -p "test_*.py" -v
node --test tests/unit/structure.test.mjs

# Existing feature/security checks
node tests/whistle-check.mjs
node tests/leaders-check.mjs
node tests/agenda-calendar-check.mjs
node tests/local-server-check.mjs
```

The GitHub Pages workflow runs the unit tests first, then the feature/security
checks, then verifies the generated `dist/` before deploying it.

Local photo uploads are written to `.local-storage/jetro-whistle/` (gitignored)
and served through the simulated `/storage/v1/object/public/jetro-whistle/...`
endpoint. In this workspace the provided portrait is seeded there for local
testing; a fresh clone can upload it from **Admin → Whistle → Kelola kampanye**.

Seeded local test accounts (password for all: `localdev123`):

| Email | Role | Status |
| --- | --- | --- |
| `owner@local.test` | `owner` | `approved` |
| `admin@local.test` | `admin` | `approved` |
| `maintainer@local.test` | `maintainer` | `approved` |
| `viewer@local.test` | `viewer` | `approved` |
| `pending@local.test` | `viewer` | `pending` |
| `rejected@local.test` | `viewer` | `rejected` |

### Resetting Local Data

To reset `.local-db.json` back to the initial fixtures:

```powershell
node scripts/local_server.mjs --reset --only
```

Or reset and start immediately:

```powershell
node scripts/local_server.mjs --reset
```

### Switching Environments & Production Injection

- **Local build (default):** `python build.py` or `python build.py --env local`
- **Production build:** `python build.py --env production` (or `APP_ENV=production`)
  - Requires `SUPABASE_URL` and `SUPABASE_ANON_KEY` in the environment.
  - Rejects `127.0.0.1`/`localhost`, `local-dev` keys, non-HTTPS URLs, and `service_role` keys.
- **CI/CD deployment:** `.github/workflows/pages.yml` explicitly runs `python build.py --env production` using GitHub repository variables (`vars.SUPABASE_URL`, `vars.SUPABASE_ANON_KEY`) and verifies that `index.html` and `env-config.js` do not contain `local` or `127.0.0.1` configuration before deploying to GitHub Pages.

### Troubleshooting

- **"Konfigurasi environment belum dibuat" in `dist/admin.html` or `dist/jh.html`:** Run `python build.py` (or `node scripts/local_server.mjs`) to generate `dist/env-config.js`.
- **"SUPABASE_URL produksi terdeteksi saat build mode 'local'":** Unset `SUPABASE_URL` in your shell before running `python build.py`, or pass `--env production` if you intentionally want a production build.
- **Tests:** Run the environment isolation and local server suites anytime:
  ```powershell
  python tests/env-isolation-check.py
  node tests/local-server-check.mjs
  node tests/agenda-calendar-check.mjs
  node tests/bingo-check.mjs
  node tests/org-map-check.mjs
  node tests/whistle-check.mjs
  node tests/leaders-check.mjs
  node tests/xss-check.js
  python tests/publish-materi-check.py
  ```
