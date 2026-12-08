# Jasa Marga Knowledge Hub

A single-file, offline-capable knowledge platform built from the Kejasamargaan training notes (Day 1–Day 5).

- **26 sessions**, **209 topics**, **105 subtopics**, **23 source files**, ~18,700 words.
- Search, mind map, learning paths, glossary, editable blocks (paragraphs, lists, tables, org charts, flows), JSON import/export, light/dark theme.
- `index.html` is standalone: CSS, JavaScript, data, and the Jasa Marga logo are embedded. It works when opened directly in a browser.

## Quick start

1. Open `index.html` in Chrome/Edge/Firefox.
2. Use the sidebar to browse sessions, the mind map, topics, search, and learning paths.
3. Edits are saved automatically to **this browser's localStorage**. This is not a server sync.

## Access lock

The portal opens with a passphrase gate. Only a SHA-256 hash is stored in `app.js`; the passphrase itself is not in the repository. This is a **UI gate**, not encryption: the knowledge data is embedded in the HTML, so anyone with the file can read it. Do not use this as a substitute for real access control.

## Learning flow

- **Dashboard:** one button (`Mulai belajar` / `Lanjutkan`) opens the session you are reading, or the next unfinished one.
- **Learning path:** sessions opened from a path keep that context (`?path=<id>`): step n/N, previous/next in path order, and the next step highlighted on the path page. Without a path, order is day then session number.
- **Reading:** a progress bar in the top bar, and `Lanjut dari: <topic>` when you reopen an unfinished session. The page never scrolls there by itself.
- **Closing a session:** `Cek pemahaman` asks you to recall before opening the key takeaways, then `Tandai selesai & lanjut ke: …`.
- **Status:** `Belum` / `Dibaca` / `Selesai`, filterable on `Semua sesi`.

Progress, reading position, and preferences stay in this browser's localStorage.

## Cheat sheets

The **Cheat sheet** page has a compact learning sheet for every session. The Microsoft Office Intermediate sheet is extended: Excel formulas, lookup, data cleaning, Pivot Table, forecasting, dashboard, Word features, Mail Merge, collaboration, shortcuts, guided practice, and common mistakes. It is print/PDF friendly and deliberately stops before VBA.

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
2. Run the SQL migrations in order: `migration/1_schema.sql`, `migration/2_analytics.sql`, `migration/3_auth_devices.sql`, then `migration/4_seed_owner.sql`.
3. Set the public config at build time with repository variables `SUPABASE_URL` and `SUPABASE_ANON_KEY`. The site embeds only the publishable key.
4. Owner account: `pepsimanps4@gmail.com`. Login supports **magic link** and **password**. A session lasts **24 hours**; the access token refreshes automatically each hour, so the user only needs a magic link once per 24 hours. Device ID is remembered; IP/user-agent are stored in `devices`. Set the Supabase **Site URL** and redirect allowlist to `https://mobs3288.github.io/jm-knowledge-hub/` or magic links fall back to `localhost:3000`.
5. Only authenticated users can edit and push to the shared row. Visitors can read.
6. The app pulls the remote row on load, polls every 8 seconds, and pushes after local saves. Conflicts are last-write-wins.

**No quiz feature is implemented here.** Contributors will create quizzes elsewhere, for other people.

### Security rules

- **Never** put the `service_role` / secret key in `index.html`, `app.js`, `knowledge.json`, Git, or the browser. It bypasses RLS.
- Only the publishable/anon key is allowed client-side.
- MAC address cannot be read by a browser; device identity is a generated UUID plus IP/user-agent metadata. IP/MAC are not authentication factors.
- Editing is restricted to authenticated users and the `hub_state` insert/update policies require the authenticated role.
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

## Deploy to GitHub Pages

The included workflow `.github/workflows/pages.yml` builds and deploys on every push to `main`.

```bash
git init
git add .
git commit -m "Build Jasa Marga Knowledge Hub"
gh repo create jm-knowledge-hub --public --source . --push
gh api -X POST repos/<owner>/jm-knowledge-hub/pages -f build_type=workflow
```

Then push again (or run the workflow) and open:

`https://<owner>.github.io/jm-knowledge-hub/`

Optional repository variables (Settings → Secrets and variables → Actions → Variables):

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`

The build embeds these public values into `index.html`. Do **not** add the secret key as a public variable.

## Rebuild locally

```bash
python build.py
```

`build.py` reads `sources/*.txt`, regenerates `knowledge.json`, `data.js`, and the standalone `index.html` using `template.html`, `app.css`, and `app.js`. The logo lives in `assets/logo.png`.

## Source inventory

22 text files from `C:\Users\Yan\Downloads\M`, copied into `sources/`:

- Day 1: 1 file, split into 4 sessions (STO, Dirut, CCO, CPP).
- Day 2: 6 sessions (Concession, JTT, TPD, JMRB, NCB, IT).
- Day 3: 6 sessions (JMLI, Operasi, ATA, OMM, JMTO, JMTM).
- Day 4: 5 sessions (Keuangan/Risiko, RQHSE, HC & 7 Habits, CX, CFI).
- Day 5: 4 sessions (HCD, HCS, PFA, Legal & Compliance).
- Program tambahan: Microsoft Office Intermediate (Excel & Word, tanpa VBA).

## Known limitations

- The Day 1 source was one raw file with multiple speakers; it is split by speaker/section, not by an official session number. Verify numbering against the original agenda.
- Some source details are marked as needing confirmation (e.g. 0,33 mm pavement friction, the fourth ICOFR step, Riksa Prakoso's attribution, AJP/JRB names).
- Dates exist only where the source stated them.
- Local edits are per browser. Shared editing requires Supabase or a future backend.
- The app has no server-side search index; search runs in the browser over ~18k words.
