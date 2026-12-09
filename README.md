# Jasa Marga Knowledge Hub

A single-file, offline-capable knowledge platform built from the Kejasamargaan training notes (Day 1–Day 5).

- **26 sessions**, **209 topics**, **105 subtopics**, **23 source files**, ~18,700 words.
- Search, mind map, learning paths, glossary, editable blocks (paragraphs, lists, tables, org charts, flows), JSON import/export, light/dark theme.
- `index.html` is standalone: CSS, JavaScript, data, and the Jasa Marga logo are embedded. It works when opened directly in a browser.

## Quick start

1. Open `index.html` in Chrome/Edge/Firefox.
2. Use the sidebar to browse sessions, the mind map, topics, search, and learning paths.
3. Edits are saved automatically to **this browser's localStorage**. This is not a server sync.

## Access lock and app picker

The entry screen is now an **app picker** with two choices:

- **JM Knowledge Hub** — still protected by the passphrase. The passphrase gives full read + edit access for 24 hours; email login (magic link/password) is optional. Only a SHA-256 hash of the passphrase is stored in `app.js`.
- **Jetro Hub (JH)** — open scaffold at `jh.html`, no password for now. It currently stops at the dashboard shell; program, peserta, modul, and auth are marked as next steps.

The public HTML is a shell; learning content is fetched from Supabase after the passphrase. `knowledge.json` in the repo is still public by choice. This is a UI gate, not encryption — anyone with the passphrase can edit. Re-enable authenticated-only writes with the policies described below when email login is stable.

## Jetro Hub scaffold

`jh.html` is a standalone, password-free scaffold for the new Jetro Hub. Its focus is **pengenalan angkatan**:

- Sidebar + topbar shell, responsive layout, logo, and JH monogram.
- Batch picker for Batch 1 / 2 / 3 with sample dashboard context (stats, progress, agenda).
- Full organizational-structure preview: Ketua, Wakil, Sekretaris, Bendahara, and six coordinator roles.
- Bidang & anggota summary plus per-angkatan agenda.
- Games area is **scaffold only**: four game cards (Bingo Perkenalan, Tebak Angkatan, Siapa Pengurusnya?, Cross-Batch Trivia) and a static ice-breaker preview. There is no gameplay yet.
- Nav items outside Dashboard are intentionally non-functional (`Soon`) until the next phase.
- “Pilih aplikasi” / “Kembali ke pemilih aplikasi” returns to the app picker at `index.html?apps=1`.

`jh.html` is copied to `dist/` by the Pages workflow alongside `index.html` and `assets/`.

## Learning flow

- **Beranda:** one button (`Mulai belajar` / `Lanjutkan`) opens the session you are reading, or the next unfinished one.
- **Jalur belajar:** sessions opened from a path keep that context (`?path=<id>`): step n/N, previous/next in path order, and the next step highlighted on the path page. Without a path, order is day then session number.
- **Reading:** a progress bar in the top bar, and `Lanjut dari: <topic>` when you reopen an unfinished session. The page never scrolls there by itself.
- **Closing a session:** `Cek pemahaman` asks you to recall before opening the key takeaways, then `Tandai selesai & lanjut ke: …`.
- **Status:** `Belum` / `Dibaca` / `Selesai`, filterable on `Semua sesi`.

Progress, reading position, and preferences stay in this browser's localStorage.

## Cheat sheets

The **Cheat sheet** page has a learning sheet for every session. The Microsoft Office Intermediate sheet is extended: Excel formulas, lookup, data cleaning, Pivot Table, forecasting, dashboard, Word features, Mail Merge, collaboration, shortcuts, guided practice, and common mistakes. It is print/PDF friendly and deliberately stops before VBA.

Cheat sheets are editable from the web: **Edit cheat sheet** lets you change the title, subtitle, every section, add/remove/reorder sections, and edit lists, paragraphs, and tables. Changes sync through `hub_state` like other content.

## Editing content

Session pages open in reading mode. Turn on `Mode edit` (remembered per browser) to show the editing controls below. Anyone can turn it on.

- **Session metadata:** `Edit sesi` on a session page.
- **Topic content:** click `✎` or `✎ Edit konten` under a topic.
- **Blocks:** each topic is made of blocks — paragraph, bullet/numbered list, table, org structure, flow, quote, or callout.
  - Tables: edit cells, add/remove rows and columns.
  - Org structure: set each node's parent to build the hierarchy.
  - Flow: one step per row.
- **Add topic/subtopic:** `Tambah topik` or the `+` button on a topic.
- **Reorder:** `↑` / `↓` on a topic.
- **Delete:** inside the edit dialog.

If browser storage is blocked (private mode / policy), the app still runs but changes last only for the open tab. Export JSON before closing.

## Contributors

The **Kontributor** page (`#/contributors`) reads the GitHub contributors and stats APIs for `mobs3288/jm-knowledge-hub`, shows a dynamic avatar wall and a leaderboard by lines changed or commits, and links to the GitHub contributors graph. AI/bot accounts such as Claude, Gemini, OpenCode, Copilot, and dependabot are filtered out. Data is cached for 15 minutes; if GitHub is unavailable, the last embedded snapshot is shown.

## Data, backup, and distribution

- `Export JSON` downloads the full knowledge base.
- `Backup` downloads a timestamped copy.
- `Import JSON` validates the file and replaces the current data after confirmation.
- `Reset ke data awal` restores the data embedded in `index.html`.
- `knowledge.json` is the source of truth for rebuilds. Edit it, then run `python build.py` to regenerate `index.html`.
- `data.js` is a browser-loadable copy of the same data.

## Supabase auth and shared editing

GitHub Pages alone is static. Supabase is used for real email auth, remembered devices, and the shared knowledge row (`public.hub_state.id = 'main'`).

1. Create a Supabase project.
2. Run the SQL migrations in order: `migration/1_schema.sql` through `migration/12_certificate_candidates.sql` (or use the migration workflow).
3. `9_quiz.sql`, `10_quiz_upgrade.sql`, `11_certificates.sql`, and `12_certificate_candidates.sql` create the quiz bank, exam upgrades, certificate/verification RPCs, and the eligible-exam list. No SQL file should live outside `migration/`.
4. Set the public config at build time with repository variables `SUPABASE_URL` and `SUPABASE_ANON_KEY`. The site embeds only the publishable key.
5. Owner account: `pepsimanps4@gmail.com`. Login supports **magic link** and **password**. A session lasts **24 hours**; the access token refreshes automatically each hour, so the user only needs a magic link once per 24 hours. Device ID is remembered; IP/user-agent are stored in `devices`. Set the Supabase **Site URL** and redirect allowlist to `https://mobs3288.github.io/jm-knowledge-hub/` or magic links fall back to `localhost:3000`.
6. **Temporary mode:** passphrase grants full edit; `hub_state` insert/update currently allow the publishable key (migration 8). Email login is optional. To re-enable authenticated-only editing, apply a new migration that restores `to authenticated` policies and revoke anon writes.
7. The app pulls the remote row after the passphrase, polls every 8 seconds, and pushes after local saves. Conflicts are last-write-wins.

### Quiz

The **Quiz** page loads questions from Supabase. The bank holds 490 questions in 26 sessions. The overall quiz picks one random question from each Day 1–5 session (25 questions); a session quiz picks 10, including the Microsoft Office session. Each session page ends with a `Latihan quiz sesi ini` button.

There are two modes:

- **Latihan** (practice): no JET number. Each answer is checked on its own and shows the correct answer, an explanation, the source, and a `Pelajari lagi` link to the material. Nothing is stored.
- **Ujian** (exam): answer keys are not sent until you submit. Blank answers are allowed after a confirmation and count as wrong. Every attempt is saved with its score and review. Users register a JET number with a separate 10–72 character password on their first attempt, then use both values to view all attempts for that number. The database stores a bcrypt hash of the password, not the password itself. Forgotten passwords cannot currently be reset.

In both modes: question numbers show what is answered, keys `1`–`4` pick an option, `Enter` continues, and the result page lists the score per session.

### Sertifikat

The **Sertifikat** page (`#/certificates`) opens certificates with a JET number and password. A certificate is issued automatically after an **Ujian** attempt reaches the KKM of **75**, once per exam per JET number. If an exam passed before the certificate form existed, or automatic issuance failed, the page lists it under **Ujian siap diterbitkan** and lets the participant complete the identity fields and issue it manually. It contains the participant name, **NK (Nomor Karyawan)**, **Bidang**, exam name, score, predicate (`Cukup` / `Baik` / `Sangat Baik`), certificate number, issue date, and a QR code. A better retake updates the score; a lower retake never lowers a certificate score.

Each certificate has a random verification code. The QR opens `#/verify/<code>` on the same domain, which calls `verify_quiz_certificate` and shows only safe fields; NK is masked on the public verification page. The full certificate is available from the Sertifikat page after entering the JET credentials and can be printed to PDF from the browser.

If the score is below 75, **no certificate is created**; the result page shows an absurd failure meme instead.

Database:

- `migration/11_certificates.sql` adds participant identity fields, `quiz_sessions.exam_name`, `quiz_certificates`, and the issue/list/verify RPCs.
- `migration/12_certificate_candidates.sql` lists exams that passed KKM 75 but do not have a certificate yet, so an older attempt can still be issued.
- A failed exam (<75) cannot create a certificate because `issue_quiz_certificate` checks the best score for that exam.

Database:

- `migration/9_quiz.sql` creates the tables, the first 375 questions, and the quiz, history, and editor RPC functions.
- `migration/10_quiz_upgrade.sql` adds curated wrong answers (`quiz_questions.distractors`), scenario and Office questions, `check_quiz_answer` for practice mode, distractor support in the editor, and corrects the BX and MX answer keys. It adds to the schema without removing anything and can be run again.
- **Merging to `main` applies new migration files to the production database automatically** (`.github/workflows/migrate.yml`). The Pages deploy runs in parallel, so until the migration finishes, practice mode reports that it is not available and the Office quiz is refused.
- After `10_quiz_upgrade.sql` has been applied, put further changes in a new file. Rerunning it brings back seed questions deleted in the editor and refills distractors that were emptied. Rerunning `9_quiz.sql` restores the older `get_quiz_questions`; run `10` again afterwards.

Using it:

1. Configure `SUPABASE_URL` and `SUPABASE_ANON_KEY` as for the shared knowledge base. The local app reads the same saved Supabase connection from **Data & pengaturan**.
2. Open **Quiz**, choose a mode and a scope, and start. Use **Riwayat** to view saved exam attempts after re-entering the JET number and password.
3. **Edit Quiz** is intentionally public, as requested: any visitor can add, edit, deactivate, or delete questions, and can view the answer keys in the editor. Wrong answers can be edited (3–6, one per line, or empty to reuse other answers of the session); changing the correct answer without new ones clears them. Edits affect the shared bank immediately. RPC validation prevents reducing a session below 10 active questions or 4 distinct correct answers, but it does not prevent vandalism or preserve quiz secrecy. If public editing is no longer desired, restrict the editor RPCs to authenticated users before deployment.

The browser only sends and receives quiz data through scoped RPC functions; direct table access is revoked and RLS remains enabled. A JET number is not independently verified, so the first successful quiz submission claims that number and sets its password. Use only a JET number you are authorized to use. Never use a `service_role` or secret key in this static app.

### Security rules

- **Never** put the `service_role` / secret key in `index.html`, `app.js`, `knowledge.json`, Git, or the browser. It bypasses RLS.
- Only the publishable/anon key is allowed client-side.
- MAC address cannot be read by a browser; device identity is a generated UUID plus IP/user-agent metadata. IP/MAC are not authentication factors.
- **Temporary mode:** anyone with the passphrase can edit; `hub_state` writes are open to the publishable key. Do not treat this as secure access control. Email login is optional and may hit Supabase email rate limits; use password login for the owner.
- If a secret key has been shared in chat or a screenshot, **rotate it** in Supabase → Project Settings → API.
- RLS must stay enabled.
- The static site cannot provide true WebSocket real-time collaboration without a backend. Polling (8 s) is the current implementation.

### Visitor analytics

`Data & pengaturan → Akses & pengunjung` shows:

- active now (presence heartbeat within 2 minutes, counted per IP)
- unique visitors and unique IPs
- visits in the last 24 hours and total visits (one visit per visitor per day)
- recent visits with masked IP, device, page, language/timezone, and screen size

Raw visit/presence tables are not readable with the publishable key. The browser only reads aggregate and masked views. IP addresses and user agents are stored for internal usage analytics; inform users if that matters for your policy.

## Repository structure

```
KnowledgeHub/
├── index.html                  generated standalone app (deployed)
├── knowledge.json              built knowledge base (source of truth for content)
├── data.js                     generated browser data
├── template.html               HTML shell
├── app.css / app.js            UI and application logic
├── build.py                    build: sources -> knowledge.json -> index.html
├── sources/*.txt               original/cleaned session notes
├── assets/logo.png             embedded Jasa Marga logo
├── migration/
│   ├── 1_schema.sql            hub_state
│   ├── 2_analytics.sql         visits, presence, stats views
│   ├── 3_auth_devices.sql      profiles, devices, auth-trigger, write lock
│   ├── 4_seed_owner.sql        owner profile seed
│   ├── 5_protect_content.sql   authenticated-only content read
│   ├── 6_editor_role.sql       every non-owner is an editor
│   ├── 7_public_read.sql       passphrase-only read access
│   ├── 8_open_edit.sql         temporary open editing
│   ├── 9_quiz.sql              quiz bank, attempts, editor RPC
│   ├── 10_quiz_upgrade.sql     distractors, practice check, more questions
│   ├── 11_certificates.sql     identity, certificates, QR verification
│   └── 12_certificate_candidates.sql eligible exams without certificates
├── scripts/apply_migrations.py applies pending SQL once
├── scripts/publish_state.py    push knowledge.json into Supabase hub_state
├── scripts/publish_materi.py   owner-run, dry-run by default: merge rebuilt material into hub_state without overwriting edits
├── tests/                      dependency-free checks (XSS, editor round trip, mind map, material fidelity, publish script)
├── .github/workflows/
│   ├── pages.yml               build + deploy GitHub Pages
│   └── migrate.yml             apply new migrations automatically
└── README.md
```

**Where data is saved**
- Public HTML shell: no learning content embedded; login is required before data is fetched.
- Content source: `sources/*.txt` and `knowledge.json` in the repo (public repo is acceptable per current policy).
- Browser edits: `localStorage` (`jmhub.data.v1`) only for an authenticated session, autosaved before sync.
- Shared content: Supabase `public.hub_state` row `id='main'`, readable only by `authenticated`.
- Login session: browser `localStorage` (`jmhub.auth`), 24-hour lifetime.
- Devices: Supabase `public.devices` (UUID + IP + user-agent).
- Visits: `public.hub_visits`, `public.hub_presence`; readable only via masked/aggregate views.
- Applied migrations: `public.jm_migrations`.

## Deploy to GitHub Pages

The workflow `.github/workflows/pages.yml` builds and deploys on every push to `main` and on manual dispatch.

```bash
git init
git add .
git commit -m "Build Jasa Marga Knowledge Hub"
gh repo create jm-knowledge-hub --public --source . --push
gh api -X POST repos/<owner>/jm-knowledge-hub/pages -f build_type=workflow
```

Open `https://<owner>.github.io/jm-knowledge-hub/`.

**Repository variables** (Settings → Secrets and variables → Actions → Variables):

- `SUPABASE_URL` — public project URL.
- `SUPABASE_ANON_KEY` — publishable/anon key. Safe to expose; it is embedded in the app.

**Repository secret** (Settings → Secrets and variables → Actions → Secrets):

- `SUPABASE_DB_URL` — Postgres pooler URL used only by the migration workflow. Never commit it.

The pages build embeds only `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Never put the `service_role`/secret key in a public variable or in any file.

## Contributing

1. **Fork/branch.** Create a branch such as `feat/add-session` or `fix/dashboard`.
2. **Edit content, not the generated file.** Change `sources/*.txt`, `build.py`, `app.js`, `app.css`, or `template.html`. Do not hand-edit `index.html`, `knowledge.json`, or `data.js`; they are generated.
3. **Rebuild and test locally:**
   ```bash
   python build.py
   python -m http.server 8000
   ```
   Open `http://localhost:8000/`, unlock, login, and test search, mind map, editing, and print.
4. **Add a session:** add the cleaned `.txt` to `sources/`, add its metadata to `META` in `build.py` (id, day, number, title, speaker, category, objectives, takeaways, related), then rebuild. The generic cheat sheet is generated automatically.
5. **Improve the Office cheat sheet:** edit `office_sections` in `build.py`. It is intentionally detailed and stops before programming automation.
6. **Add a database change:** add a new file `migration/<next-number>_description.sql`. Never edit an already-applied migration. Use `if not exists` / `drop ... if exists` so reruns are safe.
7. **Do not commit secrets.** Use `.env` locally (ignored) and GitHub Secrets for CI. Never put the database password or service key in `index.html`, `knowledge.json`, `sources/`, or a workflow.
8. **Commit and open a PR.** The Pages workflow builds the site; the migration workflow applies new SQL. Check the Actions tab before merging.

### Adding a migration

- Files are applied in numeric order: `5_add_x.sql`, `6_add_y.sql`, etc.
- The runner records each filename and a SHA-256 checksum in `public.jm_migrations` (line endings normalized).
- New file → apply. Same checksum → skip. **Changed content on an applied file → logs `UPDATE old -> new`, re-applies it, and replaces the checksum.** This is why editing an applied migration is detected instead of silently skipped.
- The workflow triggers on any change under `migration/`, `scripts/apply_migrations.py`, or the workflow file.
- Manual run:
  ```bash
  SUPABASE_DB_URL="postgresql://..." python scripts/apply_migrations.py
  ```
- The connection string must use the **pooler** host (port `6543`), the `postgres.<project-ref>` user, and a URL-encoded password.
- If the migration workflow fails, the database transaction for that file is rolled back. Fix the SQL in a new migration; do not rewrite history.

### Testing without the production database

The committed `index.html`, `knowledge.json`, and `data.js` carry the production Supabase config. **Do not open the committed `index.html` to try changes**, and do not run `scripts/apply_migrations.py` or `scripts/publish_state.py` against production.

- Checks that need no database: `node --check app.js`, `node tests/xss-check.js`, `node tests/editor-check.js`, `node tests/mindmap-check.js`, `python tests/materi-check.py` (compares `knowledge.json` with the previous release: ids, numbers, acronyms, glossary terms, and confirmation markers must survive), `python tests/publish-materi-check.py`.
- UI without Supabase: build in a **copy** of the repository with `SUPABASE_URL` and `SUPABASE_ANON_KEY` unset (`python build.py`), then serve it (`python -m http.server 8000`). The content is embedded and nothing is sent to production. Use a private window, because a connection saved earlier in **Data & pengaturan** is reused. Do not commit the files this build rewrites.
- Quiz and migrations: use a separate Supabase test project (or any disposable Postgres for the SQL). Apply `migration/1` through `10` there, apply them a second time to check reruns, then enter the test URL and publishable key in **Data & pengaturan** of the copy above.

### Changing app code

- `app.js` handles views, search, editor, mind map, auth, analytics, and Supabase sync.
- `app.css` handles layout, themes, print, and mobile.
- `template.html` is the shell; placeholders are filled by `build.py`.
- Run `node --check app.js`, `node tests/xss-check.js`, `node tests/editor-check.js`, `node tests/mindmap-check.js`, `python tests/materi-check.py`, and `python tests/publish-materi-check.py` before committing.
- `build.py` requires Python 3 and no external packages for the static build.

### Content rules

- Preserve names, numbers, acronyms, and source references.
- Do not invent missing facts; mark uncertain items as needing confirmation.
- Keep the tone consistent with the existing notes.
- Rebuild after every content change; the Pages workflow deploys the generated `index.html`.

## Rebuild locally

```bash
python build.py
```

`build.py` reads `sources/*.txt`, regenerates `knowledge.json`, `data.js`, and the standalone `index.html` using `template.html`, `app.css`, and `app.js`. The logo lives in `assets/logo.png`.

If the app is connected to Supabase, the deployed HTML is only the shell. Publish the rebuilt content to the live `hub_state` row as well:

```bash
SUPABASE_DB_URL="postgresql://..." python scripts/publish_state.py
```

Otherwise the browser keeps showing the previous shared content even though `knowledge.json` changed.

### Publishing rewritten material (owner only)

`scripts/publish_state.py` replaces the whole row, so anything edited in the app since the last publish is lost. For a material rewrite use `scripts/publish_materi.py` instead. It lives in `scripts/`, not `migration/`, so merging does not run it. Only the Supabase owner runs it, with a key that may update `hub_state`. Neither the key nor the project URL is stored in the repository.

```bash
export SUPABASE_URL="https://<project>.supabase.co"
export SUPABASE_KEY="<key allowed to update hub_state>"
python scripts/publish_materi.py            # 1) dry-run: only prints a report
python scripts/publish_materi.py --write    # 2) after reading the report
```

- Each unit (session summary, topic, cheat sheet, learning path, glossary term, source entry) is compared with the fingerprints of the previous material in `scripts/materi-baseline.json`. A unit that still equals the old material is replaced. A unit someone already edited is skipped and listed in the report. Nothing is deleted.
- `--write` first saves the row it read to `backup-hub-state/` (git-ignored), then writes only if `updated_at` has not changed since the read. If it changed, the script stops without writing; run the dry-run again.
- `meta`, including the Supabase config in the row, is never touched.
- `python scripts/publish_materi.py --make-baseline old-knowledge.json` rebuilds the baseline file from an earlier `knowledge.json`.
- `tests/publish-materi-check.py` exercises all of this against local JSON files and a fake server on `127.0.0.1`. It never contacts Supabase.

## Source inventory

24 text files in `sources/` (22 Kejasamargaan + 1 Microsoft Office + 1 Modul JET Roadster 2026):

- Day 1: 1 file, split into 4 sessions (STO, Dirut, CCO, CPP).
- Day 2: 6 sessions (Concession, JTT, TPD, JMRB, NCB, IT).
- Day 3: 6 sessions (JMLI, Operasi, ATA, OMM, JMTO, JMTM).
- Day 4: 5 sessions (Keuangan/Risiko, RQHSE, HC & 7 Habits, CX, CFI).
- Day 5: 4 sessions (HCD, HCS, PFA, Legal & Compliance).
- Program tambahan: Microsoft Office Intermediate (Excel & Word, tanpa VBA).
- Pengayaan: Modul Kejasamargaan JET Roadster 2026 (116 halaman, 25 bab + sintesis). Bagian B–G (penjelasan tambahan, studi kasus, latihan, visualisasi, panduan praktik, laboratorium visual) ditempelkan sebagai topik **Pendalaman Modul JET 2026** di sesi yang sesuai; tidak membuat sesi/modul terpisah dan tidak menggandakan materi inti. Sel tabel indikator tiap bab disimpan di `sources/modul_indikator.json` karena batas kolom hilang di berkas `.txt`.

## Known limitations

- The Day 1 source was one raw file with multiple speakers; it is split by speaker/section, not by an official session number. Verify numbering against the original agenda.
- Some source details are marked as needing confirmation (e.g. 0,33 mm pavement friction, the fourth ICOFR step, Riksa Prakoso's attribution, AJP/JRB names).
- Dates exist only where the source stated them.
- Local edits are per browser. Shared editing requires Supabase or a future backend.
- The app has no server-side search index; search runs in the browser over ~42k words.
