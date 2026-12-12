---
name: jm-click-learning-diary
description: Automate JM-Click (jm-click.jasamarga.co.id) learning diary entries from local .md/.txt notes in the user's logged-in Chrome session. Use whenever the user asks to create learning diary entries, search videos and screenshot them, post video reactions with "1 Hour Learning" topic, tag atasan, or mentions JM-Click / JMLI / learning diary / dashboard / video detail. Enforces preflight checks, correct video-title selection, page-load verification, screenshot hygiene, deduplication, and hard stops. Never creates duplicates and never assumes a page has loaded.
---

# JM-Click learning diary automation

Post one learning diary entry per source note, using the real video found on JM-Click. This skill exists because naive automation produced wrong titles, wrong screenshots, duplicates, and logout failures. Follow the verification rules literally.

## Golden rules

1. **Never trust page state.** Verify the URL and the expected text before reading anything from the DOM.
2. **Never use `document.querySelector('h2')` to get a video title.** The first `h2` can be the dashboard widget `122.92 Jam` while a React route change is still settling.
3. **The diary title is the first non-empty line of the matching `.txt` file** — the title the user already wrote at the very top of the note. Do not derive it from the DOM, the search result, or `document.title`.
4. **Never create duplicates.** Check existing diary titles through the API first and skip anything already present.
5. **The user's Chrome session is the only valid session.** Use the `browse` MCP server, not the in-app browser.
6. **If the session logs out or the browser detaches, stop.** Hand off to the user. Do not continue or retry blindly.

## Preflight (must pass before any entry)

- `browse.status`: extension connected, a Chrome browser present. If `paired-offline`, retry once; if still offline, stop and ask the user.
- Open two tabs with stable IDs, for example `jm-dashboard` and `jm-diary`, both in the connected Chrome browser. Keep them open until the run finishes.
- Confirm the diary page is logged in: a `Title` textbox and `Menampilkan ... dari ... hasil` text are present. If a login form appears, call `browse.handoff` and wait.
- Read the existing diary list via the API (`references/api.md`) and build a set of existing titles. Every video already in that set is skipped.
- Read the local note files. Code Mode cannot read files directly; serve the workspace over a local HTTP server and `fetch` the `.txt` contents. Stop that server when done.

## Finding the right video

- Derive the query from the note filename: strip the leading number/underscore, strip punctuation, take the **first 2–3 meaningful words**.
  - `6_Perubahan Iklim dan dampaknnya bagi kehidupan.txt` → `Perubahan Iklim`
  - `4.Pajak Penghasilan Badan_Rekonsiliasi Fiskal.md` → `Pajak Penghasilan`
- Fill the dashboard search box and press Enter. Read results from an **aria** snapshot (`generic [ref=aNN]: TITLE` lines under the `VIDEO` paragraph).
- Pick the result whose text best overlaps the note filename. If a query returns no results, shorten it to one distinctive word. Never invent a match.
- Click the chosen result, then wait for the video detail page to actually render:
  - the URL contains `/jmli/video-detail/`, and
  - the `Kembali` button and the video player/thumbnail are present, and
  - the clicked result title appears in `document.body.innerText`.
- The diary title is **not** read from the page. Take the first non-empty line of the matching `.txt` file. That line is the user's own cleaned title and is the only valid title source.
- If any verification fails, skip the video and report it. Never fall back to `document.title` (`JMCLICK`) or an arbitrary heading such as `122.92 Jam`.

## Screenshot (stealth and clean)

- Press `Escape` to close a `Rate your experience` modal if present; verify the text is gone.
- Capture only the page viewport region, e.g. `clip: { x: 400, y: 90, width: 1130, height: 560 }`, as JPEG (`quality: 88`). Never use an OS/desktop screenshot: Chrome's debugging banner is browser chrome and is not included in a page capture.
- Save to a unique temp path such as `C:\Users\Yan\AppData\Local\Temp\jm_ss_<n>.jpg`. The site file input accepts only `.jpg` / `.jpeg`.

## Posting the diary entry

Detailed selectors and the full working sequence are in `references/workflow.md`.

In order:

1. Reload the diary page and wait for the form controls to be present.
2. Fill `Title` with the **first non-empty line of the matching `.txt` file** (top of the note).
3. Fill the body textarea with the remaining content of that same `.txt` file (minimum 180 characters).
4. `Add Topic` → fill dialog textbox with `1 Hour Learning` → dialog `Simpan`.
5. `Tag Atasan` → the supervisor chip appears automatically (`DWI AYU DESTININGTIAS` for this user).
6. Upload the JPEG to `input[type=file] >> nth=0`.
7. Form `Simpan` → confirmation dialog `Simpan`.
8. Verify by reloading: total count increased by one and the new title is visible. If not, report failure; do not assume success.

## Guardrails

- Respect scope. If the user says Day 3, do not touch Day 1 or Day 2 notes.
- If the user says stop: stop immediately, delete only entries created in this run, close the agent tabs, stop the local server.
- Never delete the user's pre-existing entries. The baseline count is the count before the run.
- Never guess a title, a number, a name, or an image. Skip and report.
- Process in small batches (3–4 videos) and verify the diary count after each batch.
- `references/failures.md` documents every mistake made so far and its fix. Read it before a full run.

## References

- `references/workflow.md` — exact tool sequence, selectors, and code patterns.
- `references/api.md` — endpoints, auth extraction, delete procedure.
- `references/failures.md` — known failure modes and their fixes.
