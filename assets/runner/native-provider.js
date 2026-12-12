/* Native tracking adapter — fails closed when the bridge is absent or invalid.
   The native developer supplies window.JetroNativeTracking; this file never
   invents GPS points or pretends background tracking works. */
(function (root, factory) {
  const Core = root && root.JetroRunnerCore
    ? root.JetroRunnerCore
    : (typeof require === "function" ? require("./runner-core.js") : null);
  const Contract = root && root.JetroRunnerTracking
    ? root.JetroRunnerTracking
    : (typeof require === "function" ? require("./tracking-contract.js") : null);
  const api = factory(Core, Contract, root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && Contract) Contract._NativeTrackingProvider = api.NativeTrackingProvider;
})(typeof window !== "undefined" ? window : globalThis, function (Core, Contract, root) {
  "use strict";

  const {
    STATUS, GPS_STATE, PROVIDER, EVENT, nowIso, normalizePoint,
    paceFromMs, currentPace, uid,
  } = Core;
  const {
    TrackingProvider, ERROR_CODES, RunnerError, makeSession,
    validateNativeBridge, getProviderCapabilities,
  } = Contract;

  function mapStatus(value) {
    const status = String(value || "").toLowerCase();
    if (status === "recording" || status === "running") return STATUS.RECORDING;
    if (status === "paused") return STATUS.PAUSED;
    if (status === "finished" || status === "completed") return STATUS.FINISHED;
    if (status === "preparing" || status === "starting") return STATUS.PREPARING;
    if (status === "error") return STATUS.ERROR;
    return STATUS.IDLE;
  }

  function mapGps(value) {
    const state = String(value || "").toLowerCase();
    return Object.values(GPS_STATE).includes(state) ? state : GPS_STATE.ACQUIRING;
  }

  function mapPoint(raw, index = 0) {
    if (!raw) return null;
    const point = normalizePoint({
      seq: raw.seq != null ? raw.seq : index,
      lat: raw.lat,
      lng: raw.lng,
      altitudeM: raw.altitudeM ?? raw.altitude_m,
      accuracyM: raw.accuracyM ?? raw.accuracy_m,
      speedMps: raw.speedMps ?? raw.speed_mps,
      heading: raw.heading,
      recordedAt: raw.recordedAt || raw.recorded_at,
      t: raw.t ?? raw.t_ms,
    });
    return point;
  }

  function normalizeError(error, fallbackCode = ERROR_CODES.NATIVE_ERROR) {
    if (!error) return new RunnerError(fallbackCode, "Native bridge error.");
    if (error instanceof RunnerError) return error;
    const code = error.code || error.errorCode || fallbackCode;
    const message = error.message || error.msg || String(error);
    return new RunnerError(code, message, !!error.recoverable, error.detail || null);
  }

  class NativeTrackingProvider extends TrackingProvider {
    constructor() {
      super(PROVIDER.NATIVE);
      this.capabilities = getProviderCapabilities(PROVIDER.NATIVE);
      this._bridge = null;
      this._poll = null;
      this._domListener = null;
      this._lastSeq = -1;
      this._userId = "";
      this._finalized = null;
      this._statusRaw = null;
      this._installed = false;
    }

    async _getBridge() {
      const bridge = root ? root.JetroNativeTracking : null;
      const validation = validateNativeBridge(bridge);
      if (!validation.valid) {
        throw new RunnerError(ERROR_CODES.BRIDGE_INVALID, validation.reason);
      }
      this._bridge = bridge;
      return bridge;
    }

    async isAvailable() {
      try {
        const bridge = await this._getBridge();
        const status = await bridge.getStatus();
        if (!status || status.nativeTracking === false) {
          return {
            available: false,
            code: ERROR_CODES.BRIDGE_INVALID,
            reason: "Bridge ada tetapi nativeTracking tidak aktif.",
            capabilities: { ...this.capabilities },
          };
        }
        this._statusRaw = status;
        this.capabilities = {
          ...this.capabilities,
          ...(status.capabilities || {}),
        };
        return {
          available: true,
          permission: status.permission || "unknown",
          capabilities: { ...this.capabilities },
          platform: status.platform || "native",
          appVersion: status.appVersion || "",
          bridgeVersion: status.bridgeVersion || 1,
          activeSession: status.activeSession || null,
          reason: "",
        };
      } catch (error) {
        const err = normalizeError(error, ERROR_CODES.BRIDGE_INVALID);
        return {
          available: false,
          code: err.code,
          reason: err.message,
          capabilities: { ...this.capabilities },
        };
      }
    }

    _sessionFromNative(raw, options = {}) {
      const session = makeSession({
        clientId: raw.clientId || raw.client_id || options.clientId,
        userId: raw.userId || raw.user_id || options.userId || this._userId,
        provider: PROVIDER.NATIVE,
        providerVersion: raw.providerVersion || raw.provider_version || `native-${Core.VERSION}`,
        activityType: raw.activityType || raw.activity_type || options.activityType,
        title: raw.title || options.title,
        visibility: raw.visibility || options.visibility,
        startedAt: raw.startedAt || raw.started_at || nowIso(),
      });
      session.id = raw.sessionId || raw.session_id || session.id;
      session.nativeSessionId = session.id;
      session.status = mapStatus(raw.status);
      session.finishedAt = raw.finishedAt || raw.finished_at || null;
      session.pausedAt = raw.pausedAt || raw.paused_at || null;
      session.activeMs = Math.max(0, Number(raw.activeMs ?? raw.active_ms) || 0);
      session.elapsedMs = Math.max(0, Number(raw.elapsedMs ?? raw.elapsed_ms) || 0);
      session.distanceM = Math.max(0, Number(raw.distanceM ?? raw.distance_m) || 0);
      session.gpsState = mapGps(raw.gpsState || raw.gps_state);
      session.accuracyM = Number.isFinite(Number(raw.accuracyM ?? raw.accuracy_m))
        ? Number(raw.accuracyM ?? raw.accuracy_m)
        : null;
      session.lastPointAt = raw.lastPointAt || raw.last_point_at || null;
      session.points = [];
      session.nextSeq = 0;
      if (Array.isArray(raw.points)) this._mergePoints(raw.points);
      return session;
    }

    _mergePoints(list) {
      if (!this.session || !Array.isArray(list)) return 0;
      const bySeq = new Map();
      for (const p of this.session.points) bySeq.set(Number(p.seq), p);
      let added = 0;
      list.forEach((raw, index) => {
        const point = mapPoint(raw, index);
        if (!point) return;
        const existing = bySeq.get(point.seq);
        if (!existing) added += 1;
        bySeq.set(point.seq, point);
      });
      this.session.points = [...bySeq.values()].sort((a, b) => a.seq - b.seq);
      this.session.nextSeq = this.session.points.length
        ? this.session.points[this.session.points.length - 1].seq + 1
        : 0;
      this._lastSeq = this.session.points.length
        ? this.session.points[this.session.points.length - 1].seq
        : -1;
      return added;
    }

    _installEvents() {
      if (this._installed) return;
      this._installed = true;
      const handler = (detail) => this._handleEvent(detail);
      const prior = root.JetroRunnerNativeEvents;
      root.JetroRunnerNativeEvents = {
        emit: (detail) => {
          try { if (prior && typeof prior.emit === "function") prior.emit(detail); } catch (e) { /* noop */ }
          handler(detail);
        },
      };
      this._domListener = (event) => handler(event && event.detail);
      if (typeof root.addEventListener === "function") {
        root.addEventListener("jetro:native-tracking", this._domListener);
      }
    }

    _handleEvent(detail) {
      if (!detail || typeof detail !== "object" || !this.session) return;
      const sessionId = detail.sessionId || detail.session_id;
      if (sessionId && this.session.id && sessionId !== this.session.id) return;
      const type = detail.type;
      if (type === "point" && detail.point) {
        const added = this._mergePoints([detail.point]);
        if (detail.totals) {
          if (Number.isFinite(Number(detail.totals.distanceM))) {
            this.session.distanceM = Number(detail.totals.distanceM);
          }
          if (Number.isFinite(Number(detail.totals.activeMs))) {
            this.session.activeMs = Number(detail.totals.activeMs);
          }
        }
        if (added) {
          this.emit(EVENT.POINT, {
            sessionId: this.session.id,
            point: Core.deepClone(normalizePoint(detail.point)),
            totals: {
              distanceM: this.session.distanceM,
              activeMs: this.session.activeMs,
              avgPaceSPerKm: this.session.distanceM >= 50
                ? paceFromMs(this.session.activeMs, this.session.distanceM)
                : null,
              currentPaceSPerKm: currentPace(this.session.points),
            },
          });
        }
        return;
      }
      if (type === "status") {
        const next = mapStatus(detail.status);
        if (next && next !== this.state) {
          this.state = next;
          this.session.status = next;
          this.emit(EVENT.STATUS, {
            status: next,
            sessionId: this.session.id,
            activeMs: Number(detail.activeMs) || this.session.activeMs,
            finishedAt: detail.finishedAt || null,
          });
        }
        if (Number.isFinite(Number(detail.activeMs))) this.session.activeMs = Number(detail.activeMs);
        if (Number.isFinite(Number(detail.distanceM))) this.session.distanceM = Number(detail.distanceM);
        if (detail.finishedAt) this.session.finishedAt = detail.finishedAt;
        return;
      }
      if (type === "gps") {
        this.session.gpsState = mapGps(detail.state);
        this.session.accuracyM = Number.isFinite(Number(detail.accuracyM)) ? Number(detail.accuracyM) : this.session.accuracyM;
        this.emitGps(this.session.gpsState, {
          accuracyM: this.session.accuracyM,
          message: detail.message || "",
        });
        return;
      }
      if (type === "error") {
        this.session.error = detail.message || "Native error.";
        this.emitError(
          detail.code || ERROR_CODES.NATIVE_ERROR,
          detail.message || "Native error.",
          !!detail.recoverable
        );
        return;
      }
      if (type === "sync") {
        this.emit(EVENT.SYNC, { ...detail });
        return;
      }
      if (type === "recovered") {
        this.session.activeMs = Number(detail.activeMs) || this.session.activeMs;
        this.session.distanceM = Number(detail.distanceM) || this.session.distanceM;
        this.emit(EVENT.RECOVERED, { ...detail });
      }
    }

    async _attach(status) {
      const active = status && status.activeSession;
      if (!active) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Tidak ada sesi native aktif.");
      const activeUserId = active.userId || active.user_id;
      if (this._userId && activeUserId && activeUserId !== this._userId) {
        throw new RunnerError(ERROR_CODES.USER_MISMATCH, "Sesi native milik akun lain.");
      }
      this.session = this._sessionFromNative(active, { userId: this._userId });
      this.state = this.session.status === STATUS.PAUSED ? STATUS.PAUSED : STATUS.RECORDING;
      this.session.status = this.state;
      await this._syncSession();
      this.emit(EVENT.RECOVERED, {
        sessionId: this.session.id,
        activeMs: this.session.activeMs,
        distanceM: this.session.distanceM,
        pointCount: this.session.points.length,
        message: "Sesi native dipulihkan.",
      });
      this._installEvents();
      this._startPoll();
      return this.getSnapshot();
    }

    async start(options = {}) {
      const bridge = await this._getBridge();
      this._userId = options.userId || "";
      const status = await bridge.getStatus();
      const active = status && status.activeSession;
      if (active) {
        const sameUser = !this._userId || !(active.userId || active.user_id) ||
          (active.userId || active.user_id) === this._userId;
        if (sameUser) return this._attach(status);
        throw new RunnerError(ERROR_CODES.SESSION_EXISTS, "Sudah ada sesi native untuk akun lain.");
      }

      const result = await bridge.startSession({
        clientId: options.clientId || Core.makeClientId(),
        userId: options.userId || "",
        activityType: options.activityType || "run",
        title: options.title || "",
        autoPause: !!options.autoPause,
        preferredUnit: options.preferredUnit || "km",
      });
      const raw = result && (result.session || result.activeSession || result);
      if (!raw || !(raw.sessionId || raw.session_id)) {
        throw new RunnerError(ERROR_CODES.NATIVE_ERROR, "startSession tidak mengembalikan sessionId.");
      }
      this.session = this._sessionFromNative(raw, options);
      this.session.status = this.session.status === STATUS.IDLE ? STATUS.PREPARING : this.session.status;
      this.state = this.session.status;
      this._userId = options.userId || this.session.userId || "";
      this._installEvents();
      await this._syncSession();
      if (this.state === STATUS.PREPARING) {
        this.state = STATUS.RECORDING;
        this.session.status = STATUS.RECORDING;
      }
      this.emit(EVENT.STATUS, {
        status: this.state,
        sessionId: this.session.id,
        activeMs: this.session.activeMs,
      });
      this._startPoll();
      return this.getSnapshot();
    }

    async recover(recovery = {}) {
      const bridge = await this._getBridge();
      this._userId = recovery.userId || this._userId || "";
      const status = await bridge.getStatus();
      if (!status || !status.activeSession) {
        throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Tidak ada sesi native untuk dipulihkan.");
      }
      return this._attach(status);
    }

    async _syncSession() {
      if (!this.session || !this._bridge) return;
      const bridge = this._bridge;
      const sessionId = this.session.id;
      let result = null;
      try {
        result = await bridge.getSession(sessionId);
      } catch (error) {
        // Some bridges only support incremental getPoints; fall through.
      }
      if (result && result.session) {
        const raw = result.session;
        this.session.status = mapStatus(raw.status) || this.session.status;
        if (this.state !== STATUS.FINISHED) this.state = this.session.status;
        this.session.activeMs = Number(raw.activeMs ?? raw.active_ms) || this.session.activeMs;
        this.session.distanceM = Number(raw.distanceM ?? raw.distance_m) || this.session.distanceM;
        this.session.gpsState = mapGps(raw.gpsState || raw.gps_state || this.session.gpsState);
        this.session.accuracyM = Number.isFinite(Number(raw.accuracyM ?? raw.accuracy_m))
          ? Number(raw.accuracyM ?? raw.accuracy_m)
          : this.session.accuracyM;
        if (raw.finishedAt || raw.finished_at) this.session.finishedAt = raw.finishedAt || raw.finished_at;
      }
      if (result && Array.isArray(result.points)) {
        this._mergePoints(result.points);
      } else if (typeof bridge.getPoints === "function") {
        for (let page = 0; page < 6; page += 1) {
          const chunk = await bridge.getPoints(sessionId, this._lastSeq, 500);
          if (!chunk || !Array.isArray(chunk.points) || !chunk.points.length) break;
          this._mergePoints(chunk.points);
          if (!chunk.hasMore) break;
        }
      }
      if (!this.session.distanceM && this.session.points.length > 1) {
        const summary = Core.summarizePoints(this.session.points, {
          activityType: this.session.activityType,
          durationMs: this.session.activeMs,
        });
        this.session.distanceM = summary.distanceM;
      }
    }

    _startPoll() {
      this._stopPoll();
      this._poll = setInterval(async () => {
        if (!this.session || this._destroyed) return;
        if (this.state === STATUS.FINISHED || this.state === STATUS.IDLE) return;
        try {
          const status = await this._bridge.getStatus();
          const active = status && status.activeSession;
          if (!active) {
            if (this.state !== STATUS.FINISHED) {
              this.state = STATUS.FINISHED;
              this.session.status = STATUS.FINISHED;
              this.session.finishedAt = this.session.finishedAt || nowIso();
              this.emit(EVENT.STATUS, {
                status: STATUS.FINISHED,
                sessionId: this.session.id,
                activeMs: this.session.activeMs,
              });
            }
            return;
          }
          const activeUserId = active.userId || active.user_id;
          if (this._userId && activeUserId && activeUserId !== this._userId) {
            this.emitError(ERROR_CODES.USER_MISMATCH, "Sesi native dimiliki akun lain.", false);
            return;
          }
          this.session.activeMs = Number(active.activeMs ?? active.active_ms) || this.session.activeMs;
          this.session.distanceM = Number(active.distanceM ?? active.distance_m) || this.session.distanceM;
          this.session.gpsState = mapGps(active.gpsState || active.gps_state || this.session.gpsState);
          if (active.lastPointAt || active.last_point_at) {
            this.session.lastPointAt = active.lastPointAt || active.last_point_at;
          }
          const nextState = mapStatus(active.status);
          if (nextState && nextState !== this.state && nextState !== STATUS.IDLE) {
            this.state = nextState;
            this.session.status = nextState;
            this.emit(EVENT.STATUS, {
              status: nextState,
              sessionId: this.session.id,
              activeMs: this.session.activeMs,
            });
          }
          await this._syncSession();
        } catch (error) {
          this.emitError(ERROR_CODES.NATIVE_ERROR, error.message || "Gagal menyinkronkan sesi native.", true);
        }
      }, 2000);
    }

    _stopPoll() {
      if (this._poll) clearInterval(this._poll);
      this._poll = null;
    }

    async pause() {
      if (!this.session) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi native.");
      try {
        const result = await this._bridge.pauseSession(this.session.id);
        if (result) this._applySessionResult(result);
        this.state = STATUS.PAUSED;
        this.session.status = STATUS.PAUSED;
        this.session.pausedAt = this.session.pausedAt || nowIso();
        this.emit(EVENT.STATUS, { status: STATUS.PAUSED, sessionId: this.session.id, activeMs: this.session.activeMs });
      } catch (error) {
        throw normalizeError(error);
      }
      return this.getSnapshot();
    }

    async resume() {
      if (!this.session) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi native.");
      try {
        const result = await this._bridge.resumeSession(this.session.id);
        if (result) this._applySessionResult(result);
        this.state = STATUS.RECORDING;
        this.session.status = STATUS.RECORDING;
        this.session.pausedAt = null;
        this.emit(EVENT.STATUS, { status: STATUS.RECORDING, sessionId: this.session.id, activeMs: this.session.activeMs });
      } catch (error) {
        throw normalizeError(error);
      }
      return this.getSnapshot();
    }

    _applySessionResult(result) {
      const raw = result && (result.session || result.activeSession || result);
      if (!raw) return;
      if (Number.isFinite(Number(raw.activeMs ?? raw.active_ms))) {
        this.session.activeMs = Number(raw.activeMs ?? raw.active_ms);
      }
      if (Number.isFinite(Number(raw.distanceM ?? raw.distance_m))) {
        this.session.distanceM = Number(raw.distanceM ?? raw.distance_m);
      }
      if (raw.gpsState) this.session.gpsState = mapGps(raw.gpsState);
    }

    async finish() {
      if (!this.session) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi native.");
      this.setState(STATUS.FINISHING);
      let result;
      try {
        result = await this._bridge.finishSession(this.session.id);
      } catch (error) {
        this.state = STATUS.RECORDING;
        this.session.status = STATUS.RECORDING;
        throw normalizeError(error);
      }
      this._stopPoll();
      const activity = result && result.activity ? result.activity : null;
      const points = result && Array.isArray(result.points) ? result.points : [];
      if (points.length) {
        this._mergePoints(points);
      }
      if (activity) {
        if (Number.isFinite(Number(activity.duration_s))) {
          this.session.activeMs = Number(activity.duration_s) * 1000;
        }
        if (Number.isFinite(Number(activity.distance_m))) {
          this.session.distanceM = Number(activity.distance_m);
        }
        this.session.finishedAt = activity.finished_at || this.session.finishedAt || nowIso();
        this.session.title = activity.title || this.session.title;
        this.session.caption = activity.caption || this.session.caption;
        this.session.visibility = activity.visibility || this.session.visibility;
      } else {
        this.session.finishedAt = nowIso();
      }
      this._finalized = {
        activity,
        points: points.map((p, i) => mapPoint(p, i)).filter(Boolean),
        syncOwner: result && result.syncOwner === "native" ? "native" : "web",
      };
      this.session.syncOwner = this._finalized.syncOwner;
      this.session.finalizedActivity = activity;
      this.session.finalizedPoints = this._finalized.points;
      this.session.gpsState = GPS_STATE.UNAVAILABLE;
      this.state = STATUS.FINISHED;
      this.session.status = STATUS.FINISHED;
      this.emit(EVENT.STATUS, { status: STATUS.FINISHED, sessionId: this.session.id, activeMs: this.session.activeMs });
      this.emit(EVENT.SYNC, {
        clientId: this.session.clientId,
        status: this._finalized.syncOwner === "native" ? "native" : "pending",
      });
      return this.getSnapshot();
    }

    async cancel() {
      if (this.session) {
        try { await this._bridge.cancelSession(this.session.id); } catch (e) { /* best effort */ }
      }
      this._stopPoll();
      if (this.session) {
        this.session.finishedAt = nowIso();
        this.session.cancelled = true;
      }
      this.state = STATUS.IDLE;
      if (this.session) this.session.status = STATUS.IDLE;
      const snapshot = this.getSnapshot();
      this.session = null;
      return snapshot;
    }

    async acknowledgeActivitySync(clientId, cloudId, syncedAt) {
      let bridge = this._bridge;
      if (!bridge) {
        try { bridge = await this._getBridge(); }
        catch (error) {
          this.emit(EVENT.SYNC, {
            clientId,
            status: "failed",
            cloudId,
            error: error.message || "Bridge native tidak tersedia.",
          });
          return false;
        }
      }
      if (typeof bridge.acknowledgeActivitySync !== "function") return false;
      try {
        await bridge.acknowledgeActivitySync(clientId, cloudId, syncedAt || nowIso());
        this.emit(EVENT.SYNC, { clientId, status: "synced", cloudId });
        return true;
      } catch (error) {
        this.emit(EVENT.SYNC, {
          clientId,
          status: "failed",
          cloudId,
          error: error.message || "Acknowledge gagal.",
        });
        return false;
      }
    }

    async getPendingActivities() {
      let bridge = this._bridge;
      if (!bridge) {
        try { bridge = await this._getBridge(); } catch (error) { return []; }
      }
      try {
        const result = await bridge.getPendingActivities();
        const rows = result && Array.isArray(result.activities) ? result.activities : [];
        return rows.map((row) => ({
          clientId: row.clientId || row.client_id,
          activity: row.activity || null,
          points: Array.isArray(row.points)
            ? row.points.map((p, i) => mapPoint(p, i)).filter(Boolean)
            : [],
          syncOwner: row.syncOwner === "native" ? "native" : "web",
          attempts: Number(row.attempts) || 0,
        }));
      } catch (error) {
        return [];
      }
    }

    getSnapshot() {
      if (!this.session) return null;
      const snapshot = Core.deepClone(this.session);
      snapshot.status = this.state;
      snapshot.avgPaceSPerKm = snapshot.distanceM >= 50
        ? paceFromMs(snapshot.activeMs, snapshot.distanceM)
        : null;
      snapshot.currentPaceSPerKm = currentPace(snapshot.points);
      snapshot.updatedAt = nowIso();
      snapshot.bridgeCapabilities = { ...this.capabilities };
      snapshot.nativeSyncOwner = this._finalized ? this._finalized.syncOwner : (this.session.syncOwner || "web");
      return snapshot;
    }

    destroy() {
      this._stopPoll();
      if (this._domListener && root) {
        if (typeof root.removeEventListener === "function") {
          root.removeEventListener("jetro:native-tracking", this._domListener);
        }
      }
      this._domListener = null;
      this._installed = false;
      super.destroy();
    }
  }

  if (Contract && Contract.register) {
    Contract.register(PROVIDER.NATIVE, () => new NativeTrackingProvider());
  }

  return { NativeTrackingProvider };
});
