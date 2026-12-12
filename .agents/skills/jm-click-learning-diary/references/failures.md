# Known failures and fixes

Read before a full run. Every item here happened in a real session.

| Failure | Cause | Fix |
| --- | --- | --- |
| Diary title became `122.92 Jam` | `document.querySelector('h2')` grabbed a dashboard widget while a React route change was still settling | Title comes from the first non-empty line of the `.txt` file. Never from DOM headings. |
| Diary title became `JMCLICK` | Fallback to `document.title` | Removed. If the note has no first line, skip the video. |
| Screenshot showed the dashboard or a review modal | Clicked result navigated via SPA; no wait for detail page; "Rate your experience" overlay open | Wait for `/jmli/video-detail/` + `Kembali` button; press `Escape`; verify modal text gone before capture. |
| Browser debugging bar appeared in image | Concern about browser chrome | Use `browse.screenshot` with a page `clip`; it captures page pixels only, never Chrome UI. |
| Upload rejected | Screenshot was PNG; input accepts only `.jpg,.jpeg` | Capture as JPEG. |
| No search results for a long query | Query used 6 words; search behaves like an exact phrase | Use only the first 2–3 distinctive words, shorten to one word if needed. |
| Duplicate diary entries | No pre-check and repeated batches | Query the API first; skip existing titles; verify count after each batch. |
| Entries posted on Day 1/Day 2 when user asked Day 3 | Scope not respected | Only process the directory the user named. |
| `wait_for({url:'/jmli/video-detail/'})` reported false even though the URL changed | Its URL matcher is unreliable here | Poll `location.href` with short `wait ms` loops until it contains `/jmli/video-detail/`. |
| Some search results (e.g. `Dasar PPh Pasal 25`, `Wajib Pajak Masuk Bursa`) do not navigate on normal click | The result div has no direct click handler; only a React `onClick` exists in the fiber subtree | Use `browse.eval(world:'main', ref, ...)` to find the first `memoizedProps.onClick` in the fiber subtree and call it with a mock event. |
| "Rate your experience" modal survived `Escape` and blocked screenshots | Escape does not always close it | Hide it directly: find the heading and set its dialog ancestor `style.display='none'`. |
| Multi-word search returned no results (`Sustainable Corporate Sosial`) | Search behaves like an exact phrase | Try 3 words, then 2, then one distinctive word (e.g. `PPh`, `TOEFL`). |
| Session logged out mid-run | Browser detached / token lost | Stop, hand off for login, wait. Do not retry. |
| User had to delete everything manually | Wrong titles, duplicates, stale pages | Follow this skill's verification rules; if anything fails, skip and report rather than post. |

## Final rule

If the skill cannot verify a video page, a title, an image, or a successful save, it skips that note and reports it. A smaller honest batch is better than a full broken batch.
