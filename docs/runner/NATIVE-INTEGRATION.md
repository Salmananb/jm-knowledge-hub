# Jetro Runner — Native Integration Guide

Audience: the developer building the Capacitor/WebView wrapper, Android
foreground GPS service, and iOS Core Location tracking.

The web app is finished and deployed. Your job is to supply a valid
`window.JetroNativeTracking` bridge. When it validates, `runner.html`
automatically selects native GPS; without it, native is not offered and the UI
never pretends background tracking works.

Contract reference: [`TRACKING-BRIDGE.md`](TRACKING-BRIDGE.md).
Payload reference: [`API-CONTRACTS.md`](API-CONTRACTS.md).

---

## 1. Integration checklist

- [ ] Build a Capacitor shell that loads `https://<jetro-site>/runner.html`.
- [ ] Inject `window.JetroNativeTracking` before page scripts (Android
      `evaluateJavascript` in `onPageStarted`; iOS `WKUserScript` at
      `.atDocumentStart`).
- [ ] Implement the 10 required methods from the bridge spec.
- [ ] Report capabilities honestly. Only set `backgroundGps: true` and
      `screenOff: true` after device testing.
- [ ] Persist active session + accepted points natively.
- [ ] Implement session recovery (`getStatus().activeSession`, `getSession`).
- [ ] Implement finalized-activity outbox and `acknowledgeActivitySync`.
- [ ] Verify user-scoped attachment: never attach a session to a different
      Supabase user.
- [ ] Test the 10-point acceptance checklist in the bridge spec on a physical
      device.
- [ ] Do not add a fake browser GPS fallback that claims to run in background.

---

## 2. WebView configuration

### Android (Capacitor)

- Enable geolocation permission in the WebView:
  `webView.getSettings().setGeolocationEnabled(true)` and handle
  `onGeolocationPermissionsShowPrompt`.
- Request `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION`,
  `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION`, and (if required)
  `POST_NOTIFICATIONS`.
- Create a foreground service with `android:foregroundServiceType="location"`.
- Keep the WebView URL on HTTPS. `http://localhost` is only acceptable in
  development.
- Capacitor's `Capacitor.getPlatform()` returns `android`; the web adapter also
  checks `window.JetroNativeTracking`.
- Use a persistent notification while recording.

### iOS

- Add `NSLocationWhenInUseUsageDescription`,
  `NSLocationAlwaysAndWhenInUseUsageDescription`, and `UIBackgroundModes →
  location`.
- Use `CLLocationManager` with `allowsBackgroundLocationUpdates = true`,
  `pausesLocationUpdatesAutomatically = false`.
- Handle `authorizationStatus` changes and forward them as `gps` / `error`
  events.
- Keep the session alive while the WKWebView is recreated.

### Both

- Inject the bridge on **every** relevant page load, before scripts run. A
  bridge injected late is invisible to the adapter.
- Do not inject `window.JetroNativeTracking` on pages other than Runner.
- Do not expose filesystem, clipboard, or arbitrary JS bridges through this
  object.

---

## 3. Suggested native architecture

```text
Capacitor shell
├── WebView -> runner.html
├── JetroNativeTracking bridge (methods)
├── TrackingService
│   ├── permission manager
│   ├── location provider (FusedLocation / CLLocationManager)
│   ├── point filter (accuracy, noise, impossible jumps)
│   ├── active session state machine (recording/paused/finished)
│   ├── durable store (SQLite/Room/GRDB)
│   └── event emitter -> window.JetroRunnerNativeEvents
└── Finalized outbox
    ├── syncOwner=web  -> web uploads, then acknowledge
    └── syncOwner=native -> native uploads with same client_id/RPC
```

### State machine

```text
idle -> preparing -> recording <-> paused -> finishing -> finished
                               \-> error (recoverable)
```

Persist every transition before returning from the bridge method. The WebView
may disappear at any moment.

---

## 4. Bridge implementation notes

### 4.1 Injecting methods

Android:

```kotlin
val bridge = JetroTrackingBridge(context, sessionStore, locationClient)
webView.addJavascriptInterface(bridge, "JetroNativeTracking")
```

If using `@JavascriptInterface`, expose only the documented methods. Prefer a
Capacitor plugin proxy if you need Promise-returning methods and typed errors.

iOS:

```swift
let script = WKUserScript(
  source: "window.JetroNativeTracking = window.webkit.messageHandlers.jetroTracking.proxy;",
  injectionTime: .atDocumentStart,
  forMainFrameOnly: true
)
```

A `WKScriptMessageHandler` can implement the Promise protocol, or inject a small
JS shim that calls `webkit.messageHandlers.jetroTracking.postMessage(...)` and
resolves the matching request id.

### 4.2 Events

Install `window.JetroRunnerNativeEvents.emit` after page load. The adapter
installs it during `NativeTrackingProvider` construction, so native should
discover it lazily:

```kotlin
webView.evaluateJavascript(
  "window.JetroRunnerNativeEvents && window.JetroRunnerNativeEvents.emit($json)",
  null
)
```

The adapter also listens to DOM `jetro:native-tracking` CustomEvents and polls
`getStatus` every 2 seconds. Use events for low latency and methods for truth.

### 4.3 Errors

Reject with a JSON object:

```json
{ "code": "GPS_DENIED", "message": "Izin lokasi ditolak.", "recoverable": true }
```

Bridge method errors are surfaced in the UI. Do not reject with a generic
string; the web app needs `code` for recovery decisions.

### 4.4 Permissions

Do not report `recording` until permission is granted and the service starts.
On denial:

1. emit `gps` with `state: "denied"`;
2. reject `startSession` with `GPS_DENIED`;
3. do not record points.

When permission is granted later, `resumeSession` may restart the service.

### 4.5 Point filtering

The web contract accepts a point only when:

- accuracy ≤ 100 m;
- segment ≥ 2 m;
- implied speed ≤ 12 m/s (run/walk) or 25 m/s (ride), except after a long gap;
- `seq` strictly increasing;
- `t` active milliseconds monotonically increasing.

Native can filter more aggressively, but must not inflate distance or produce
`t` that includes pauses. Use a monotonic clock for `t`.

### 4.6 Session recovery

`getStatus()` must return the active session after WebView reload, app
foreground, or process recreation. The minimum recovery fields:

```json
{
  "sessionId": "native_01J…",
  "clientId": "run_01J…",
  "userId": "supabase-uuid",
  "status": "recording",
  "startedAt": "2026-12-12T06:00:00.000Z",
  "activeMs": 931000,
  "distanceM": 4120.5,
  "lastPointAt": "…",
  "gpsState": "active",
  "accuracyM": 6.4
}
```

`getSession(sessionId)` returns the complete session and point set. The web app
attaches read-only; it never starts its own GPS while native is active.

### 4.7 Finish and outbox

`finishSession` returns:

```json
{
  "activity": { "…": "finalized activity" },
  "points": [ "…" ],
  "syncOwner": "web"
}
```

If `syncOwner` is `web`:

1. web saves via `runner_activity_save`;
2. web calls `acknowledgeActivitySync(clientId, cloudId, syncedAt)`;
3. native removes its copy after acknowledgement.

If `syncOwner` is `native`, native uploads with the same `client_id` and the same
RPC, then emits a `sync` event. The web app will not duplicate the upload.

`getPendingActivities()` must return unacknowledged finalized activities after a
crash so the web app can retry.

---

---

## 4.8 Optional share bridge

The web share card and public share page first try Web Share
(`navigator.share`). Android WebView/iOS WKWebView support varies. You may
inject an optional global to route sharing through the native share sheet:

```js
window.JetroNativeShare = {
  // PNG card from the activity detail "Bagikan" flow
  async shareFile({ base64, fileName, mimeType, title, text, url }) {
    // write base64 to a cache file, then open the OS share sheet
    // return { ok: true } / true, or false
  },
  // Public share page "Bagikan" button
  async shareUrl({ url, title, text }) {
    // return { ok: true } / true, or false
  }
};
```

Recommended implementation: `@capacitor/share` for URLs; for files, write the
PNG to `Cache/` and share its `file://`/`content://` URI (or use a small custom
plugin). Instagram can be chosen in the OS share sheet. Never silently fail:
return `false` so the web fallback (download PNG / copy link) runs.

This hook is optional. Browser behavior remains: download PNG + copy link.

---

## 5. Data ownership rules (must follow)
- **Native owns active session state and raw points.** Never write them into
  WebView `localStorage`.
- **Web owns browser/mock active state.** Native must not read those keys.
- A finalized activity is uploaded by exactly one side (`syncOwner`).
- `client_id` is the only deduplication key. Reusing it is safe; using a new one
  creates a duplicate activity.
- The database rejects a `client_id` owned by another user.

---

## 6. Testing with the web app

### Without a native app

Use `Mock GPS` in the local build to exercise the UI. It is clearly labelled and
the production SQL rejects `source = "mock"`.

### With a bridge stub

For adapter-level testing, inject an object that implements the contract but
returns synthetic points. Keep it out of production builds and label it as a
test harness. Unit tests in `tests/unit/runner.test.mjs` show the expected
method shapes.

### Physical device acceptance

Use the 10-point checklist in
[`TRACKING-BRIDGE.md § 12`](TRACKING-BRIDGE.md#12-manual-acceptance-test-for-the-native-developer):

1. screen on;
2. 5 minutes screen off;
3. process kill + relaunch recovery;
4. WebView reload;
5. airplane mode finish/sync;
6. denied permission;
7. permission revoked mid-run;
8. duplicate session prevention;
9. payload parity with Supabase;
10. idempotent finish/upload.

Also verify:

- the app shows **Native GPS** (not Browser GPS);
- `getStatus().capabilities.backgroundGps` is honest;
- after a WebView reload, the session is reattached with no duplicate points;
- after a native upload, the web outbox does not upload again.

---

## 7. Troubleshooting

| Web UI shows | Cause | Fix |
| --- | --- | --- |
| Native GPS disabled + “Bridge native belum tersedia” | Object missing/invalid | Inject before scripts; implement all required methods |
| Native GPS current but background warning | `capabilities.backgroundGps = false` | Complete service implementation and report true |
| Session not recovered | `getStatus().activeSession` null | Persist and return the active session |
| Duplicate activity | New `client_id` per sync | Reuse the session `clientId` |
| Points missing after reload | `getSession`/`getPoints` return nothing | Restore from native durable storage |
| Paces wrong after pause | `t` includes paused time | Use active milliseconds |
| “Sesi native milik akun lain” | userId mismatch | Attach only for the signed-in Supabase user |

---

## 8. Deliverables from the native developer

1. Capacitor project/configuration and build instructions.
2. Bridge implementation matching version 1.0.
3. Background service code and permission flows.
4. Native storage/outbox implementation.
5. A device test report using the acceptance checklist.
6. Any contract deviations, with `bridgeVersion` bumped and documented.
