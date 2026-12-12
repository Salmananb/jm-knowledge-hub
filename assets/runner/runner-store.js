/* User-scoped local persistence for Jetro Runner.
   - Active snapshots are stored only for browser/mock sessions.
   - Native active sessions are owned by the native service and never mirrored here.
   - Finished uploads live in an idempotent outbox keyed by clientId. */
(function (root, factory) {
  const Core = root && root.JetroRunnerCore
    ? root.JetroRunnerCore
    : (typeof require === "function" ? require("./runner-core.js") : null);
  const api = factory(Core);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.JetroRunnerStore = api;
})(typeof window !== "undefined" ? window : globalThis, function (Core) {
  "use strict";

  const STORAGE_PREFIX = "jetro.runner";
  const MAX_OUTBOX = 30;
  const MAX_SYNCED = 80;
  const MAX_SESSION_POINTS = 30000;

  class RunnerStore {
    constructor(userId) {
      this.userId = String(userId || "anon");
      this.storage = Core.createStorage(STORAGE_PREFIX);
      this.prefix = this.userId;
    }

    _key(suffix) {
      return `${suffix}.${this.prefix}`;
    }

    saveSession(snapshot) {
      if (!snapshot) return false;
      if (snapshot.provider === "native") {
        // Native owns the active recording + raw points.
        this.storage.remove(this._key("session"));
        return false;
      }
      const copy = Core.deepClone(snapshot);
      if (Array.isArray(copy.points) && copy.points.length > MAX_SESSION_POINTS) {
        copy.points = copy.points.slice(-MAX_SESSION_POINTS);
        copy.points = copy.points.map((p, i) => ({ ...p, seq: i }));
      }
      copy.savedAt = new Date().toISOString();
      copy.storeVersion = 1;
      this.storage.set(this._key("session"), copy);
      return true;
    }

    loadSession() {
      const raw = this.storage.get(this._key("session"), null);
      if (!raw || typeof raw !== "object" || !raw.clientId) return null;
      if (!Array.isArray(raw.points)) raw.points = [];
      const status = raw.status;
      if (status === "finished" || status === "idle" || raw.cancelled) {
        this.storage.remove(this._key("session"));
        return null;
      }
      return raw;
    }

    clearSession() {
      this.storage.remove(this._key("session"));
    }

    hasSession() {
      return !!this.loadSession();
    }

    listOutbox() {
      const rows = this.storage.get(this._key("outbox"), []);
      return Array.isArray(rows) ? rows.filter((row) => row && row.clientId && row.activity) : [];
    }

    enqueueActivity(item) {
      if (!item || !item.clientId || !item.activity) return false;
      const rows = this.listOutbox();
      const index = rows.findIndex((row) => row.clientId === item.clientId);
      const record = {
        clientId: item.clientId,
        activity: item.activity,
        points: Array.isArray(item.points) ? item.points : [],
        createdAt: item.createdAt || new Date().toISOString(),
        attempts: item.attempts || 0,
        lastError: item.lastError || null,
        source: item.source || item.activity.source || "browser",
        syncOwner: item.syncOwner || "web",
      };
      if (index >= 0) rows[index] = record;
      else rows.unshift(record);
      this.storage.set(this._key("outbox"), rows.slice(0, MAX_OUTBOX));
      return true;
    }

    updateOutboxAttempt(clientId, error) {
      const rows = this.listOutbox();
      const row = rows.find((r) => r.clientId === clientId);
      if (!row) return;
      row.attempts = (row.attempts || 0) + 1;
      row.lastError = error || null;
      row.lastAttemptAt = new Date().toISOString();
      this.storage.set(this._key("outbox"), rows);
    }

    removeOutbox(clientId) {
      const rows = this.listOutbox().filter((row) => row.clientId !== clientId);
      this.storage.set(this._key("outbox"), rows);
    }

    findOutbox(clientId) {
      return this.listOutbox().find((row) => row.clientId === clientId) || null;
    }

    getSyncedMap() {
      const map = this.storage.get(this._key("synced"), {});
      return map && typeof map === "object" ? map : {};
    }

    markSynced(clientId, activityId) {
      if (!clientId) return;
      const map = this.getSyncedMap();
      map[clientId] = { activityId, syncedAt: new Date().toISOString() };
      const keys = Object.keys(map);
      if (keys.length > MAX_SYNCED) {
        for (const key of keys.slice(0, keys.length - MAX_SYNCED)) delete map[key];
      }
      this.storage.set(this._key("synced"), map);
    }

    cloudIdFor(clientId) {
      const row = this.getSyncedMap()[clientId];
      return row ? row.activityId : null;
    }

    getPrefs() {
      const prefs = this.storage.get(this._key("prefs"), {});
      return {
        preferMock: false,
        mockScenario: "monas",
        mockTimeScale: 1,
        unit: "km",
        lastProvider: "",
        ...(prefs && typeof prefs === "object" ? prefs : {}),
      };
    }

    setPrefs(patch) {
      const next = { ...this.getPrefs(), ...patch };
      this.storage.set(this._key("prefs"), next);
      return next;
    }

    saveCache(name, data) {
      this.storage.set(this._key(`cache.${name}`), {
        savedAt: new Date().toISOString(),
        data,
      });
    }

    getCache(name, maxAgeMs = 0) {
      const row = this.storage.get(this._key(`cache.${name}`), null);
      if (!row || !("data" in row)) return null;
      if (maxAgeMs > 0) {
        const age = Date.now() - new Date(row.savedAt).getTime();
        if (!Number.isFinite(age) || age > maxAgeMs) return null;
      }
      return row.data;
    }

    setPendingBanner(data) {
      this.storage.set(this._key("banner"), data || null);
    }

    getPendingBanner() {
      return this.storage.get(this._key("banner"), null);
    }

    clearPendingBanner() {
      this.storage.remove(this._key("banner"));
    }

    clearAll() {
      for (const suffix of ["session", "outbox", "synced", "prefs", "banner"]) {
        this.storage.remove(this._key(suffix));
      }
      for (const name of ["home", "feed", "activities", "routes", "events", "challenges", "leaderboard"]) {
        this.storage.remove(this._key(`cache.${name}`));
      }
    }
  }

  return {
    RunnerStore,
    STORAGE_PREFIX,
    createStore(userId) {
      return new RunnerStore(userId);
    },
  };
});
