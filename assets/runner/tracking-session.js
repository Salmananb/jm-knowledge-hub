/* Tracking session manager — one active session, provider events, persistence,
   finalization, outbox, and recovery. The app talks only to this class. */
(function (root, factory) {
  const Core = root && root.JetroRunnerCore
    ? root.JetroRunnerCore
    : (typeof require === "function" ? require("./runner-core.js") : null);
  const Contract = root && root.JetroRunnerTracking
    ? root.JetroRunnerTracking
    : (typeof require === "function" ? require("./tracking-contract.js") : null);
  const Store = root && root.JetroRunnerStore
    ? root.JetroRunnerStore
    : (typeof require === "function" ? require("./runner-store.js") : null);
  const api = factory(Core, Contract, Store, root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.JetroRunnerSession = api;
})(typeof window !== "undefined" ? window : globalThis, function (Core, Contract, StoreModule, root) {
  "use strict";

  const { STATUS, EVENT, PROVIDER } = Core;
  const { RunnerError, ERROR_CODES } = Contract;

  class TrackingSessionManager extends Core.Emitter {
    constructor(options = {}) {
      super();
      this.userId = options.userId || "";
      this.store = options.store || StoreModule.createStore(this.userId);
      this.provider = null;
      this.snapshot = null;
      this.selection = null;
      this.pendingLocal = null;
      this.lastFinished = null;
      this.syncing = false;
      this._unsubs = [];
      this._persistTimer = null;
      this._ackProvider = null;
      this._ackUnsub = null;
      this._destroyed = false;
    }

    setUser(userId) {
      if (this.userId === userId) return;
      this.userId = userId;
      this.store = StoreModule.createStore(userId);
    }

    async select(preferMock = false) {
      this.selection = await Contract.selectProvider({ preferMock: !!preferMock });
      return this.selection;
    }

    async _nativeStatus() {
      try {
        const result = await Contract.probe(PROVIDER.NATIVE);
        return result && result.available ? result : null;
      } catch (error) {
        return null;
      }
    }

    _nativeActive(status) {
      return !!(status && status.activeSession);
    }

    async _checkNativeConflict() {
      const status = await this._nativeStatus();
      if (this._nativeActive(status)) {
        throw new RunnerError(
          ERROR_CODES.SESSION_EXISTS,
          "Sesi native sedang aktif. Selesaikan atau lanjutkan sesi itu terlebih dahulu.",
          true,
          { activeSession: status.activeSession }
        );
      }
    }

    async start(options = {}) {
      if (this.snapshot && [STATUS.RECORDING, STATUS.PAUSED, STATUS.PREPARING, STATUS.FINISHING].includes(this.snapshot.status)) {
        throw new RunnerError(ERROR_CODES.SESSION_EXISTS, "Sudah ada sesi aktif di tab ini.");
      }
      const providerId = options.providerId || (this.selection && this.selection.providerId);
      if (!providerId) {
        throw new RunnerError(ERROR_CODES.PROVIDER_UNAVAILABLE, "Provider GPS belum dipilih.");
      }
      if (providerId !== PROVIDER.NATIVE) {
        await this._checkNativeConflict();
      }
      const provider = Contract.createProvider(providerId);
      if (!provider) {
        throw new RunnerError(ERROR_CODES.PROVIDER_UNAVAILABLE, "Provider GPS tidak terdaftar.");
      }
      const availability = await provider.isAvailable();
      if (!availability.available) {
        provider.destroy();
        throw new RunnerError(
          availability.code || ERROR_CODES.PROVIDER_UNAVAILABLE,
          availability.reason || "Provider GPS tidak tersedia."
        );
      }
      this._attachProvider(provider);
      try {
        const snapshot = await provider.start({
          ...options,
          userId: options.userId || this.userId,
          providerId,
        });
        this.snapshot = snapshot;
        this.pendingLocal = null;
        this._persistSoon(true);
        this.emit("snapshot", snapshot);
        this.emit(EVENT.STATUS, { status: snapshot.status, sessionId: snapshot.id, activeMs: snapshot.activeMs });
        return snapshot;
      } catch (error) {
        this._detachProvider();
        throw error;
      }
    }

    async restore(options = {}) {
      this.setUser(options.userId || this.userId);
      const nativeStatus = await this._nativeStatus();
      if (this._nativeActive(nativeStatus)) {
        const provider = Contract.createProvider(PROVIDER.NATIVE);
        if (!provider) return { kind: "none", selection: this.selection };
        this._attachProvider(provider);
        try {
          const snapshot = await provider.recover({ userId: this.userId });
          this.snapshot = snapshot;
          this.selection = {
            providerId: PROVIDER.NATIVE,
            mode: "native",
            probe: nativeStatus,
            environment: Contract.detectEnvironment(),
            requiresFallbackConsent: false,
          };
          this.emit("snapshot", snapshot);
          return { kind: "native", snapshot, selection: this.selection };
        } catch (error) {
          this._detachProvider();
          if (error.code !== ERROR_CODES.SESSION_NOT_FOUND) {
            this.emit(EVENT.ERROR, {
              code: error.code || ERROR_CODES.NATIVE_ERROR,
              message: error.message,
              recoverable: !!error.recoverable,
            });
          }
        }
      }

      const local = this.store.loadSession();
      if (local) {
        this.pendingLocal = local;
        return {
          kind: "local",
          snapshot: local,
          selection: this.selection,
          staleNative: !!nativeStatus && !this._nativeActive(nativeStatus),
        };
      }

      return { kind: "none", selection: this.selection };
    }

    async resumeLocal(snapshot = this.pendingLocal) {
      if (!snapshot) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Tidak ada sesi lokal untuk dilanjutkan.");
      const providerId = snapshot.provider === PROVIDER.MOCK ? PROVIDER.MOCK : PROVIDER.BROWSER;
      const provider = Contract.createProvider(providerId);
      if (!provider) throw new RunnerError(ERROR_CODES.PROVIDER_UNAVAILABLE, "Provider tidak tersedia.");
      const availability = await provider.isAvailable();
      if (!availability.available) {
        provider.destroy();
        throw new RunnerError(availability.code || ERROR_CODES.PROVIDER_UNAVAILABLE, availability.reason);
      }
      this._attachProvider(provider);
      const restored = await provider.recover({ snapshot });
      this.snapshot = restored;
      this.pendingLocal = null;
      this._persistSoon(true);
      this.emit("snapshot", restored);
      return restored;
    }

    async discardLocal(snapshot = this.pendingLocal) {
      if (!snapshot) {
        this.store.clearSession();
        this.pendingLocal = null;
        return true;
      }
      const providerId = snapshot.provider === PROVIDER.MOCK ? PROVIDER.MOCK : PROVIDER.BROWSER;
      const provider = Contract.createProvider(providerId);
      if (provider) {
        try { await provider.cancel(); } catch (e) { /* best effort */ }
        provider.destroy();
      }
      this.store.clearSession();
      this.store.clearPendingBanner();
      this.pendingLocal = null;
      return true;
    }

    _attachProvider(provider) {
      this._detachProvider(false);
      this.provider = provider;
      const refresh = () => {
        if (!this.provider || this.provider !== provider) return;
        this.snapshot = provider.getSnapshot();
        this._persistSoon();
        this.emit("snapshot", this.snapshot);
      };
      const on = (event) => {
        const off = provider.on(event, (payload) => {
          refresh();
          this.emit(event, payload);
        });
        this._unsubs.push(off);
      };
      on(EVENT.STATUS);
      on(EVENT.POINT);
      on(EVENT.GPS);
      on(EVENT.ERROR);
      on(EVENT.RECOVERED);
      on(EVENT.SYNC);
      on("tick");
    }

    _bindNativeSync(provider) {
      if (!provider) return;
      if (this._ackUnsub) {
        try { this._ackUnsub(); } catch (e) { /* noop */ }
      }
      const off = provider.on(EVENT.SYNC, (payload) => {
        if (!payload || !payload.clientId) return;
        if (payload.status === "synced") {
          this.store.markSynced(payload.clientId, payload.cloudId || null);
          this.store.removeOutbox(payload.clientId);
          if (!this.store.listOutbox().length) this.store.clearPendingBanner();
        }
        this.emit(EVENT.SYNC, payload);
      });
      this._ackUnsub = off;
    }

    _detachProvider(destroy = true) {
      for (const off of this._unsubs) {
        try { off(); } catch (e) { /* noop */ }
      }
      this._unsubs = [];
      if (destroy && this.provider) {
        try { this.provider.destroy(); } catch (e) { /* noop */ }
      }
      this.provider = null;
    }

    _persistSoon(immediate = false) {
      if (!this.snapshot) return;
      if (this.snapshot.provider === PROVIDER.NATIVE) {
        // Native owns active-state persistence.
        return;
      }
      if (immediate) {
        this.persistNow();
        return;
      }
      if (this._persistTimer) return;
      this._persistTimer = setTimeout(() => {
        this._persistTimer = null;
        this.persistNow();
      }, 3000);
    }

    persistNow() {
      if (!this.snapshot) return false;
      if (this.snapshot.provider === PROVIDER.NATIVE) return false;
      return this.store.saveSession(this.snapshot);
    }

    getSnapshot() {
      if (this.provider) {
        const live = this.provider.getSnapshot();
        if (live) this.snapshot = live;
      }
      return this.snapshot ? Core.deepClone(this.snapshot) : null;
    }

    async pause() {
      if (!this.provider) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi aktif.");
      const snapshot = await this.provider.pause();
      this.snapshot = snapshot;
      this.persistNow();
      return snapshot;
    }

    async resume() {
      if (!this.provider) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi aktif.");
      const snapshot = await this.provider.resume();
      this.snapshot = snapshot;
      this.persistNow();
      return snapshot;
    }

    async finish(options = {}) {
      if (!this.provider) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi aktif.");
      const snapshot = await this.provider.finish();
      this.snapshot = snapshot;
      const provider = this.provider;
      const providerId = snapshot.provider;

      const finalized = snapshot.finalizedActivity || null;
      const activity = finalized
        ? {
            ...finalized,
            client_id: finalized.client_id || snapshot.clientId,
            source: finalized.source || providerId,
            provider_version: finalized.provider_version || snapshot.providerVersion,
            title: options.title || finalized.title || snapshot.title,
            caption: options.caption != null ? options.caption : (finalized.caption || snapshot.caption || ""),
            visibility: options.visibility || finalized.visibility || snapshot.visibility,
            gps_point_count: Number(finalized.gps_point_count || (snapshot.finalizedPoints || snapshot.points || []).length),
          }
        : Contract.buildActivityPayload(
            { ...snapshot, title: options.title || snapshot.title, caption: options.caption || "", visibility: options.visibility || snapshot.visibility },
            options
          );
      const rawPoints = snapshot.finalizedPoints && snapshot.finalizedPoints.length
        ? snapshot.finalizedPoints
        : snapshot.points;
      const points = Contract.pointsForUpload(rawPoints);
      const syncOwner = snapshot.syncOwner === "native" || snapshot.nativeSyncOwner === "native" ? "native" : "web";
      const item = {
        clientId: activity.client_id,
        activity,
        points,
        createdAt: new Date().toISOString(),
        attempts: 0,
        source: activity.source || providerId,
        syncOwner,
      };
      this.store.enqueueActivity(item);
      this.store.clearSession();
      this.store.setPendingBanner({
        clientId: item.clientId,
        source: item.source,
        syncOwner,
        savedAt: item.createdAt,
      });
      this.lastFinished = item;
      this.snapshot = null;
      this.pendingLocal = null;

      if (providerId === PROVIDER.NATIVE) {
        this._ackProvider = provider;
        this._bindNativeSync(provider);
      } else {
        provider.destroy();
      }
      this._detachProvider(false);
      this.emit("finished", item);
      return item;
    }

    async cancel() {
      if (!this.provider) {
        this.store.clearSession();
        this.store.clearPendingBanner();
        this.snapshot = null;
        this.pendingLocal = null;
        return true;
      }
      try { await this.provider.cancel(); } catch (e) { /* best effort */ }
      this.store.clearSession();
      this.store.clearPendingBanner();
      this.snapshot = null;
      this.pendingLocal = null;
      this.lastFinished = null;
      this._detachProvider();
      this.emit("cancelled", {});
      return true;
    }

    async recoverNativePending() {
      const provider = Contract.createProvider(PROVIDER.NATIVE);
      if (!provider) return 0;
      try {
        const availability = await provider.isAvailable();
        if (!availability.available) return 0;
        const rows = await provider.getPendingActivities();
        let count = 0;
        for (const row of rows) {
          if (!row.clientId || !row.activity) continue;
          this.store.enqueueActivity({
            clientId: row.clientId,
            activity: row.activity,
            points: row.points || [],
            createdAt: row.activity.finished_at || new Date().toISOString(),
            attempts: row.attempts || 0,
            source: row.activity.source || PROVIDER.NATIVE,
            syncOwner: row.syncOwner || "web",
          });
          count += 1;
        }
        return count;
      } catch (error) {
        return 0;
      } finally {
        provider.destroy();
      }
    }

    async syncOutbox(api) {
      if (this.syncing || !api) return { synced: 0, failed: 0, skipped: 0, remaining: 0 };
      this.syncing = true;
      let synced = 0;
      let failed = 0;
      let skipped = 0;
      try {
        const rows = this.store.listOutbox();
        for (const row of rows) {
          if (row.syncOwner === "native") {
            skipped += 1;
            continue;
          }
          try {
            const saved = await api.activities.save(row.activity, row.points);
            const activityId = saved && (saved.activity_id || saved.id);
            this.store.markSynced(row.clientId, activityId);
            this.store.removeOutbox(row.clientId);
            if (row.source === PROVIDER.NATIVE) {
              try {
                if (!this._ackProvider) this._ackProvider = Contract.createProvider(PROVIDER.NATIVE);
                await this._ackProvider.acknowledgeActivitySync(
                  row.clientId,
                  activityId,
                  new Date().toISOString()
                );
              } catch (e) { /* ack retry is safe */ }
            }
            synced += 1;
            this.emit(EVENT.SYNC, { clientId: row.clientId, status: "synced", cloudId: activityId });
          } catch (error) {
            failed += 1;
            this.store.updateOutboxAttempt(row.clientId, error.message || "Sinkronisasi gagal.");
            this.emit(EVENT.SYNC, {
              clientId: row.clientId,
              status: "failed",
              error: error.message || "Sinkronisasi gagal.",
            });
            break;
          }
        }
        const remaining = this.store.listOutbox().length;
        if (!remaining) this.store.clearPendingBanner();
        else {
          const first = this.store.listOutbox()[0];
          this.store.setPendingBanner({
            clientId: first.clientId,
            source: first.source,
            syncOwner: first.syncOwner,
            savedAt: first.createdAt,
            error: first.lastError || null,
          });
        }
        return { synced, failed, skipped, remaining };
      } finally {
        this.syncing = false;
        if (this._ackProvider && this.store.listOutbox().every((r) => r.source !== PROVIDER.NATIVE)) {
          if (this._ackUnsub) {
            try { this._ackUnsub(); } catch (e) { /* noop */ }
            this._ackUnsub = null;
          }
          this._ackProvider.destroy();
          this._ackProvider = null;
        }
      }
    }

    destroy() {
      this._destroyed = true;
      if (this._persistTimer) clearTimeout(this._persistTimer);
      this._persistTimer = null;
      this.persistNow();
      this._detachProvider();
      if (this._ackUnsub) {
        try { this._ackUnsub(); } catch (e) { /* noop */ }
        this._ackUnsub = null;
      }
      if (this._ackProvider) {
        this._ackProvider.destroy();
        this._ackProvider = null;
      }
      this.clear();
    }
  }

  return {
    TrackingSessionManager,
    createSessionManager(userId, store) {
      return new TrackingSessionManager({ userId, store });
    },
  };
});
