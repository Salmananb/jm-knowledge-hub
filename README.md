# Jasa Marga Knowledge Hub

A single-file, offline-capable knowledge platform built from the Kejasamargaan training notes (Day 1–Day 5).

- **25 sessions**, **199 topics**, **92 subtopics**, **22 source files**, ~17,900 words.
- Search, mind map, learning paths, glossary, editable blocks (paragraphs, lists, tables, org charts, flows), JSON import/export, light/dark theme.
- `index.html` is standalone: CSS, JavaScript, data, and the Jasa Marga logo are embedded. It works when opened directly in a browser.

## Quick start

1. Open `index.html` in Chrome/Edge/Firefox.
2. Use the sidebar to browse sessions, the mind map, topics, search, and learning paths.
3. Edits are saved automatically to **this browser's localStorage**. This is not a server sync.

## Access lock

The portal opens with a passphrase gate. Only a SHA-256 hash is stored in `app.js`; the passphrase itself is not in the repository. This is a **UI gate**, not encryption: the knowledge data is embedded in the HTML, so anyone with the file can read it. Do not use this as a substitute for real access control.

## Editing content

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

## Supabase shared editing (optional)

GitHub Pages alone is static: edits are local per browser. For shared updates, connect Supabase.

1. Create a Supabase project.
2. Run `supabase_schema.sql` in **SQL Editor**. It creates `public.hub_state`, enables RLS, allows public read, and allows writes only to authenticated users.
3. In **Authentication → Users**, create an editor account (email + password).
4. Open the site → **Data & pengaturan** → **Sinkronisasi Supabase**:
   - URL: `https://YOUR-PROJECT.supabase.co`
   - Publishable/anon key: safe to expose in a browser.
   - Editor email/password: used to obtain a session; the password is not stored.
5. Click **Simpan config & tarik**, then **Login editor**, then **Kirim sekarang**.
6. The app polls the remote row every 8 seconds and pushes after local saves. This is near-real-time, not a WebSocket feed. Conflicts are last-write-wins.

### Security rules

- **Never** put the `service_role` / secret key in `index.html`, `app.js`, `knowledge.json`, Git, or the browser. It bypasses RLS.
- Only the publishable/anon key is allowed client-side.
- Keep the secret key in a server or GitHub Actions secret if a future admin job needs it.
- If a secret key has been shared in chat or a screenshot, **rotate it** in Supabase → Project Settings → API.
- RLS must stay enabled. Public read + authenticated write is the intended policy.
- The static site cannot provide true real-time collaboration without a backend. Polling (8 s) is the current implementation.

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

## Known limitations

- The Day 1 source was one raw file with multiple speakers; it is split by speaker/section, not by an official session number. Verify numbering against the original agenda.
- Some source details are marked as needing confirmation (e.g. 0,33 mm pavement friction, the fourth ICOFR step, Riksa Prakoso's attribution, AJP/JRB names).
- Dates exist only where the source stated them.
- Local edits are per browser. Shared editing requires Supabase or a future backend.
- The app has no server-side search index; search runs in the browser over ~18k words.
