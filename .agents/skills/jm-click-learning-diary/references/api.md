# JM-Click API notes

Use Code Mode `fetch`, not page `eval` fetch. The page fetch is blocked by CORS; Code Mode fetch works.

## Base

```
https://api-gateway.jasamarga.co.id/prd/jmclick-learning/learnings/diaries
```

## Auth

Get the Bearer token from the page:

```js
const creds = await tools.browse.eval({ tab:'jm-diary', world:'main',
  expression:"() => ({ token: localStorage.getItem('jwt_access_token') })" });
```

Get `x-api-key` at runtime from the app bundle instead of hardcoding it. The value lives in `static/js/main.<hash>.chunk.js`:

```js
await tools.browse.eval({ tab:'jm-diary', world:'main', expression:
  "async () => { const u=performance.getEntriesByType('resource').map(e=>e.name).find(n=>n.includes('main.')&&n.endsWith('.js')); const t=await (await fetch(u)).text(); return (t.match(/x-api-key[\"'][^,;]{0,200}/i)||[])[0] || ''; }" });
```

Extract the UUID from that string with a regex. If no token or no key is found, stop.

In Code Mode:

```js
const hdr = { Authorization:'Bearer '+token, 'x-api-key':key };
```

## List (also used for deduplication)

```
GET .../diaries?year=2026&page=1&limit=100&order=created_at:desc
```

Response: `result.data[]` with `id`, `title`, `content`, `created_at`, `collaborators_obj`, `topics`; `result.paginator.total`.

Before any posting, build a set of `title` values. Skip a note whose title already exists. Record `total` as the baseline.

## Delete

```
DELETE .../diaries/<id>
headers: Authorization, x-api-key
```

Success: `{"code":200,"message":"Data berhasil dihapus"}`.

Only delete entries created during the current run, identified by `created_at` starting with today's date **and** not present in the baseline id set. Never delete pre-existing entries.

## Logout detection

If `localStorage.jwt_access_token` is gone or the page redirects to `/login`, the session ended. Stop and call `browse.handoff`; do not continue posting.

Do not put raw tokens or keys in files or in final output.
