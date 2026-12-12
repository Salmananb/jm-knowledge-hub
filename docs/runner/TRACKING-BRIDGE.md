# Jetro Runner — Native Tracking Bridge Specification

Version: **1.0** · Applies to: Android / iOS Capacitor WebView wrapper
Status: **contract only** — the native side is not implemented in this
repository. The web adapter fails closed when the bridge is absent or invalid.

This document is the integration contract. If the native implementation
matches it, `NativeTrackingProvider` selects itself automatically and produces
the same activity data as browser GPS.

---

## 1. Why the bridge exists

A WebView loses reliable geolocation when the screen is off or the app is
backgrounded. The native app must own the **active GPS recording lifecycle**:

- foreground service (Android) / background location (iOS);
- sensor sampling, filtering, pause/resume;
- durable storage of raw points while recording;
- session survival across WebView reload/recreation;
- optional background sync.

The web app only renders state and finalizes/synchronizes the activity. It never
starts a competing browser `watchPosition` session while a native session is
active.

---

## 2. Injection

The native application must inject a single global object **before**
`runner.html` scripts execute:

```js
window.JetroNativeTracking = {
  bridgeVersion: 1,
  nativeTracking: true,
  platform: "android" | "ios",
  appVersion: "1.0.0",
  // methods below…
};
```

Recommended injection points:

- **Android**: `WebView.evaluateJavascript(...)` in `onPageStarted` or via a
  Capacitor plugin proxy.
- **iOS**: `WKUserScript` at `.atDocumentStart` or a Capacitor plugin.

Do **not** inject on unrelated pages. The adapter only activates when the
object validates.

### 2.1 Event channel

The native side can deliver events in either (or both) of these ways:

```js
// Preferred: a global emitter installed by the web adapter
window.JetroRunnerNativeEvents.emit({
  type: "point",
  sessionId: "…",
  point: { … },
  totals: { … }
});
```

```js
// Alternative: DOM CustomEvent
window.dispatchEvent(new CustomEvent("jetro:native-tracking", {
  detail: { type: "status", sessionId: "…", status: "paused" }
}));
```

The adapter listens to both and also polls `getStatus()` every 2 seconds while a
session is active. Events are hints; the durable truth is always retrieved with
`getSession()` / `getPoints()`.

---

## 3. Required methods

All methods may return a value or a Promise. The adapter `await`s every call.
Errors should reject with `{ code, message }` or throw an `Error` with a `.code`
property.

### 3.1 `getStatus()`

```json
{
  "bridgeVersion": 1,
  "nativeTracking": true,
  "platform": "android",
  "appVersion": "1.0.0",
  "capabilities": {
    "backgroundGps": true,
    "screenOff": true,
    "offlinePersistence": true,
    "nativeSessionRecovery": true,
    "pauseResume": true,
    "foregroundService": true
  },
  "activeSession": null
}
```

`activeSession` when a session is running/recoverable:

```json
{
  "sessionId": "native_01J…",
  "clientId": "run_01J…",
  "userId": "supabase-auth-uuid",
  "status": "recording",
  "startedAt": "2026-12-12T06:00:00.000Z",
  "activeMs": 931000,
  "distanceM": 4120.5,
  "lastPointAt": "2026-12-12T06:15:35.000Z",
  "gpsState": "active",
  "accuracyM": 6.4
}
```

If `nativeSessionRecovery` is false, `activeSession` must be `null` after the
WebView reloads; the web app will show the limitation instead of inventing a
session.

### 3.2 `startSession(options)`

Options (sent by the web app):

```json
{
  "clientId": "run_01J9Z…",
  "userId": "supabase-auth-uuid",
  "activityType": "run",
  "title": "Morning Run",
  "autoPause": false,
  "preferredUnit": "km"
}
```

Returns a session snapshot:

```json
{
  "sessionId": "native_01J…",
  "clientId": "run_01J9Z…",
  "userId": "supabase-auth-uuid",
  "status": "recording",
  "startedAt": "2026-12-12T06:00:00.000Z",
  "activeMs": 0,
  "distanceM": 0,
  "gpsState": "acquiring",
  "pointCount": 0
}
```

Rules:

- Reject a second concurrent session with code `SESSION_EXISTS` and include the
  existing `activeSession` (or return it). Do not silently replace it.
- Persist `clientId` and `userId`; they are the idempotency and ownership keys.
- Request location permission **before** or during this call. Never report
  `recording` until permission is granted and the service is alive.

### 3.3 `pauseSession(sessionId)` / `resumeSession(sessionId)`

Return the updated session snapshot. Pause must stop accumulating distance and
active time, but may keep the GPS subscription warm. Resume creates a new
segment boundary so the gap does not become a straight-line jump.

### 3.4 `finishSession(sessionId)`

Finalize, persist, and return the complete payload:

```json
{
  "activity": { /* finalized activity, see §5 */ },
  "points": [ /* complete accepted points, see §4 */ ],
  "syncOwner": "web"
}
```

- `activity.source` must be `"native"`.
- `activity.client_id` must equal the original `clientId`.
- Return only after the final activity record is durably written.
- If the native service has not stopped yet, stop it before resolving.
- `syncOwner: "web"` means the web app uploads and then calls
  `acknowledgeActivitySync`. `syncOwner: "native"` means native handles upload;
  the web app will not duplicate it.

### 3.5 `cancelSession(sessionId)`

Stop the service and delete the active session and its unsynced raw data. Return
`{ "ok": true }`. The web app asks the user before calling this.

### 3.6 `getSession(sessionId)`

Returns `{ session, points }` for the active or recently finished session
(within the native retention window). This is the recovery source of truth:

```json
{
  "session": { "sessionId": "…", "status": "paused", "activeMs": 120000, "distanceM": 540.2, "…": "…" },
  "points": [ { "seq": 0, "…": "…" } ]
}
```

### 3.7 `getPoints(sessionId, afterSeq, limit)`

Incremental recovery:

```json
{
  "points": [ /* seq > afterSeq, ascending */ ],
  "nextAfterSeq": 142,
  "hasMore": false
}
```

`afterSeq` is exclusive. `limit` is a suggestion; the adapter tolerates fewer or
more points.

### 3.8 `getPendingActivities()`

Return finalized activities not yet acknowledged:

```json
{
  "activities": [
    {
      "clientId": "run_01J…",
      "activity": { "…": "…" },
      "points": [ "…" ],
      "syncOwner": "web",
      "attempts": 0
    }
  ]
}
```

### 3.9 `acknowledgeActivitySync(clientId, cloudId, syncedAt)`

Called by the web app after the final activity is safely in Supabase:

```json
{ "clientId": "run_01J…", "cloudId": "uuid", "syncedAt": "2026-12-12T06:42:11.000Z" }
```

Return `{ "ok": true }`. Native may then remove its local copy according to its
retention policy. If acknowledgement fails, the web app keeps the activity in
its own outbox idempotently; a later retry is safe.

### 3.10 Optional

- `getCapabilities()` — same object as `getStatus().capabilities`.
- `setUnitPreference(unit)` — optional native display preference.
- `requestPermissions()` — if permissions are requested explicitly from web.

Missing optional methods do not invalidate the bridge.

---

## 4. GPS point structure

Canonical point (JSON, also used by browser/mock providers):

```json
{
  "seq": 0,
  "lat": -6.175392,
  "lng": 106.827153,
  "altitudeM": 12.4,
  "accuracyM": 6.8,
  "speedMps": 2.81,
  "heading": 88.2,
  "recordedAt": "2026-12-12T06:00:01.000Z",
  "t": 1000
}
```

| Field | Required | Notes |
| --- | --- | --- |
| `seq` | yes | Unique, strictly increasing from 0 per session |
| `lat`, `lng` | yes | WGS-84 decimal degrees |
| `altitudeM` | no | Metres above ellipsoid/sea level |
| `accuracyM` | no | Horizontal accuracy radius, metres |
| `speedMps` | no | Ground speed from the sensor, m/s |
| `heading` | no | Degrees clockwise from north, 0–360 |
| `recordedAt` | yes | ISO-8601 UTC timestamp |
| `t` | yes | **Active** milliseconds since session start, excluding pauses |

`t` is mandatory because splits and pace are computed from active time. Do not
use wall-clock gaps across pauses.

### 4.1 Acceptance rules

Native may collect at a higher rate, but should persist the accepted stream
using the same rules as the web contract:

- drop fixes with `accuracyM > 100`;
- drop segments shorter than 2 m;
- drop impossible jumps (> 12 m/s run/walk, > 25 m/s ride) unless the previous
  fix is older than the filter window;
- retain a point even when stationary at a low cadence (for pause/auto-pause
  display), but do not add distance.

Native may apply better filtering. The activity data still must be internally
consistent: `gps_point_count == points.length`, and the route must match the
points.

---

## 5. Finalized activity structure

Canonical activity returned by `finishSession` and accepted by
`runner_activity_save`:

```json
{
  "client_id": "run_01J9Z8K2M4",
  "source": "native",
  "provider_version": "android-1.0.0",
  "activity_type": "run",
  "title": "Morning Run",
  "caption": "",
  "started_at": "2026-12-12T06:00:00.000Z",
  "finished_at": "2026-12-12T06:42:11.000Z",
  "duration_s": 2411,
  "elapsed_s": 2531,
  "distance_m": 8123.4,
  "avg_pace_s_per_km": 296.7,
  "best_pace_s_per_km": 270.1,
  "calories": 640,
  "elevation_gain_m": 42.5,
  "start_lat": -6.175392,
  "start_lng": 106.827153,
  "end_lat": -6.175511,
  "end_lng": 106.827090,
  "route_geojson": {
    "type": "LineString",
    "coordinates": [[106.827153, -6.175392], [106.827090, -6.175511]]
  },
  "splits": [
    { "km": 1, "duration_s": 292, "pace_s_per_km": 292, "elevation_m": 4.1 }
  ],
  "gps_point_count": 2411,
  "visibility": "public"
}
```

`route_geojson` uses `[longitude, latitude]` (GeoJSON standard).

---

## 6. Event types

All events have `type` and, where applicable, `sessionId`.

| `type` | Payload | Meaning |
| --- | --- | --- |
| `status` | `{status, activeMs, distanceM, startedAt, finishedAt}` | recording / paused / finished / error |
| `point` | `{point, totals:{distanceM, activeMs, avgPaceSperKm, currentPaceSperKm}}` | New accepted point |
| `gps` | `{state, accuracyM, message}` | acquiring / active / weak / lost / denied / unavailable |
| `error` | `{code, message, recoverable}` | See §7 |
| `sync` | `{clientId, status, cloudId, attempts, error}` | Native-owned sync state |
| `recovered` | `{sessionId, activeMs, distanceM, pointCount}` | Native restored after process death |

`gps.state` meanings:

- `acquiring` — permission granted, no usable fix yet.
- `active` — fix with acceptable accuracy.
- `weak` — fix but accuracy worse than 35 m; distance may still be rejected.
- `lost` — no fix for > 20 s.
- `denied` — permission denied.
- `unavailable` — provider disabled/unsupported.

---

## 7. Error codes

| Code | Recoverable | Web behavior |
| --- | --- | --- |
| `GPS_DENIED` | after settings change | Stop; show permission instructions |
| `GPS_UNAVAILABLE` | maybe | Show error; offer retry |
| `GPS_TIMEOUT` | yes | Show weak/lost state, keep session |
| `SESSION_EXISTS` | no (attach instead) | Offer recovery, never start a duplicate |
| `SESSION_NOT_FOUND` | no | Clear local attach state, show message |
| `NOT_AUTHORIZED` | no | Ask user to sign in again |
| `STORAGE_FULL` | yes | Prompt to sync/delete; keep service if possible |
| `SERVICE_STOPPED` | yes | Offer resume/recover |
| `NATIVE_ERROR` | maybe | Show message; keep local recovery data |
| `BRIDGE_INVALID` | no | Fall back to browser GPS explicitly |

---

## 8. Session recovery matrix

| Situation | Native behavior | Web behavior |
| --- | --- | --- |
| WebView reload | Service keeps running; `getStatus` returns activeSession | Attach read-only, resume rendering, call `getSession` |
| WebView recreated | Same | Same |
| Screen off | Continue recording | No UI; on wake read status/points |
| App process killed | Foreground service may survive; if not, restore from durable storage | `getStatus`/`getSession`; offer recovery |
| Phone reboot | Restore only if the native service supports boot resume | If none, offer a new run; never fabricate points |
| User logs out with active run | Keep session, mark owner | Warn; require explicit finish/cancel |
| Different user logs in | Do not attach | If userId differs, offer discard/sign-in as owner |
| Sync failed/offline | Keep native outbox | Use web outbox; retry idempotently |
| Duplicate upload | — | `client_id` unique; RPC upserts points |

Never maintain two active sessions (native + browser). If native is active, the
web app disables browser start. If browser recovery data exists while native is
active, native wins and the stale browser snapshot is kept only for diagnostics
until the user discards it.

---

## 9. Offline storage ownership

| Item | Owner | Retention |
| --- | --- | --- |
| Active native session + points | Native | Until acknowledged/cancelled |
| Native pending-finalized activity | Native | Until ack or user deletion |
| Browser/mock active snapshot | Web `localStorage` | Until finished/discarded |
| Web outbox (failed upload) | Web `localStorage` | Until synced or deleted |
| Supabase copy | Server | Normal retention |

Rules:

- Native must not write into web `localStorage` keys.
- Web must not read/write native SQLite/files directly.
- Both uploads use the same `client_id`.
- A finalized activity is uploaded by exactly one side (`syncOwner`).
- A retry is always safe; the RPC replaces points for that activity and never
  creates a second row.

---

## 10. WebView lifecycle expectations

1. Inject the bridge before page scripts.
2. The web app calls `getStatus()` on boot. If a session exists for the current
   user, it attaches.
3. Calling `startSession` must be idempotent per `clientId`; returning an
   existing session is better than throwing for duplicate start.
4. The web app may call `pause`/`resume` multiple times. Native must serialize
   them and make repeated calls idempotent.
5. The web app polls status every 2 s only while recording/paused. Native events
   remain the fast path.
6. `finishSession` must be callable even if the WebView is being destroyed; make
   it transactional before returning.
7. If the WebView is destroyed during finish, the native outbox must still hold
   the finalized activity and expose it via `getPendingActivities`.
8. The adapter unsubscribes on `destroy()` but must not cancel the native
   service.
9. Navigation inside `runner.html` must not restart the native session.
10. The app flag/login gate is web-side; native should still verify the user id
    passed with `startSession` and never cross-attach sessions between users.

---

## 11. Capability negotiation

The adapter requires:

- `bridgeVersion >= 1`;
- `nativeTracking === true`;
- functions: `getStatus`, `startSession`, `pauseSession`, `resumeSession`,
  `finishSession`, `cancelSession`, `getSession`, `getPoints`,
  `getPendingActivities`, `acknowledgeActivitySync`.

If any required method is missing, the bridge is **invalid** and native is not
selected. If `capabilities.backgroundGps` or `screenOff` is false, native may
still be selected, but the UI must show the limitation instead of promising
background tracking. `offlinePersistence` and `nativeSessionRecovery` gate the
recovery copy shown to the user.

---

## 12. Manual acceptance test for the native developer

Use a physical device and this checklist:

1. Start a run with the screen on; verify points and distance update in the web UI.
2. Lock the screen for 5 minutes; unlock; verify elapsed distance continued.
3. Kill the app process while the foreground service is active; relaunch;
   verify the web UI offers/attaches the same session (no duplicate).
4. Reload the WebView; verify reconnection and no duplicate points.
5. Toggle airplane mode; finish; verify the activity is retained and uploads
   after connectivity returns.
6. Deny location permission; verify a clear error and no fake recording.
7. Grant permission, then revoke it in system settings mid-run; verify
   `GPS_DENIED` and no distance inflation.
8. Start native, then try browser start; verify the web app blocks the second
   session.
9. Finish; verify `client_id`, point count, distance, pace, splits and route
   match the native record and the Supabase row.
10. Repeat finish/upload with the same payload; verify no duplicate row or point.

---

## 13. Contract change policy

Any change that adds, removes, or renames a method/field must:

- bump `bridgeVersion` and this document;
- keep backward compatibility for at least one native release;
- add a test in `tests/unit/runner.test.mjs` (adapter) or the native project.
