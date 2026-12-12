# Working sequence

Use `browse` MCP tools from Code Mode (`tools.browse.*`). Do not use the in-app `browser` tools: they do not have the user's JM-Click session.

## 1. Session and tabs

```js
const status = await tools.browse.status({});
// connected must be true, extension connected, a Chrome browser listed.
const tabs = await tools.browse.tabs({});
```

Open two tabs with chosen IDs and keep them open:

```js
await tools.browse.tabs({ action:'new', id:'jm-dashboard',
  url:'https://jm-click.jasamarga.co.id/jmli/dashboard',
  browser:'chrome-this-computer', group:'JM Learning Diary' });
await tools.browse.tabs({ action:'new', id:'jm-diary',
  url:'https://jm-click.jasamarga.co.id/jmli/learning-diary',
  browser:'chrome-this-computer', group:'JM Learning Diary' });
```

If the diary tab shows a login form, call `tools.browse.handoff` and wait. Never try to log in yourself.

## 2. Read the notes

Code Mode has no filesystem. Start a local server for the workspace:

```
py -m http.server 8765 --directory "C:\Users\Yan\Documents\Default Project"
```

Then in Code Mode:

```js
const txt = await (await fetch('http://127.0.0.1:8765/Day%203/'+encodeURIComponent(file))).text();
const lines = txt.split(/\r?\n/);
const title = lines.find(l => l.trim())?.trim(); // FIRST non-empty line = diary title
const body  = txt; // whole note, or text after the title; must be >= 180 chars
```

Stop the server when the run ends.

## 3. Search and open the video

Query = first 2–3 meaningful words of the filename after stripping the leading number and punctuation.

```js
await tools.browse.navigate({ tab:'jm-dashboard', url:DASH, waitUntil:'settle' });
let s = await tools.browse.snapshot({ tab:'jm-dashboard', interactive:true, maxItems:20 });
const searchRef = s.match(/textbox "search" \[ref=(e\d+)\]/)[1];
await tools.browse.fill({ tab:'jm-dashboard', ref:searchRef, value:query });
await tools.browse.press({ tab:'jm-dashboard', ref:searchRef, key:'Enter' });
await tools.browse.wait_for({ tab:'jm-dashboard', ms:800 });
const aria = await tools.browse.snapshot({ tab:'jm-dashboard', mode:'aria',
  find:firstWord, context:2, maxItems:120 });
const results = [...aria.matchAll(/generic \[ref=(a\d+)\]: ["“]?([^"”\n]+)/g)]
  .map(m => ({ ref:m[1], text:m[2].trim() }));
```

Pick the result with the highest word overlap with the filename. If a multi-word query returns nothing, retry with 2 words then 1 distinctive word (`PPh`, `TOEFL`, `Wajib`). Click it, then poll `location.href` with short waits until it contains `/jmli/video-detail/` — do not rely on `wait_for({url:...})`, which can report false after the URL already changed.

Some results do not navigate on a normal click. Call their React handler from the main world:

```js
await tools.browse.eval({ tab:'jm-dashboard', world:'main', ref:resultRef,
  expression:"(el) => { const k=Object.keys(el).find(x=>x.startsWith('__react')); let f=el[k],q=[f],c=0,h=null; while(q.length&&c<30){const n=q.shift(); if(n.memoizedProps?.onClick&&typeof n.memoizedProps.onClick==='function'){h=n.memoizedProps.onClick;break;} if(n.child)q.push(n.child); if(n.sibling)q.push(n.sibling); c++;} if(h) h({preventDefault(){},stopPropagation(){}}); return !!h; }" });
```

Then verify the video page really loaded:

```js
const ready = await tools.browse.eval({ tab:'jm-dashboard', expression:
  "() => ({ url: location.href, back: !!document.body.innerText.includes('Kembali'), body: document.body.innerText })" });
// require ready.url.includes('/jmli/video-detail/') && ready.back && ready.body.includes(resultText)
```

Do **not** read a title from `h2` or `document.title`. The title is already known from the `.txt` file.

## 4. Screenshot

`Escape` does not always close the "Rate your experience" modal. Hide it directly instead:

```js
await tools.browse.eval({ tab:'jm-dashboard', expression:
  "() => { const h=[...document.querySelectorAll('h1,h2,h3,h6')].find(e=>e.textContent.trim()==='Rate your experience'); if(h){ const r=h.closest('div[role=dialog]')||h.parentElement?.parentElement?.parentElement; if(r) r.style.display='none'; } }" });
await tools.browse.screenshot({ tab:'jm-dashboard', format:'jpeg', quality:88,
  clip:{ x:400, y:90, width:1130, height:560 },
  path:'C:\\Users\\Yan\\AppData\\Local\\Temp\\jm_ss_<n>.jpg' });
```

Page-only capture excludes Chrome's debugging banner. Never use a desktop screenshot.

## 5. Diary form

Reload the diary tab, wait ~900 ms, then take a fresh `within:'body'` snapshot. Resolve refs by accessible name each time; refs go stale after every DOM change.

1. Fill `textbox "Title"` with the first line of the `.txt`.
2. Fill `textbox "Tuliskan sesuatu disini..."` with the note body.
3. Click `Add Topic` → fill dialog `textbox "textbox"` with `1 Hour Learning` → click dialog `Simpan`.
4. Click `Tag Atasan` (auto-adds the supervisor chip).
5. `tools.browse.upload({ tab:'jm-diary', selector:'input[type=file] >> nth=0', files:jpgPath })`.
6. Click form `Simpan`, then click the confirmation dialog's `Simpan` (the last `Simpan` button).
7. Reload and confirm the total count increased by one and the new title is present.

## 6. Batches and verification

Process 3–4 videos per batch. After each batch, check the API total. If a batch did not increase the count, stop and diagnose instead of repeating blindly.

## 7. Cleanup

Close only the agent's own tab group: `tools.browse.tabs({ action:'close', group:'JM Learning Diary' })`. Stop the local HTTP server.
