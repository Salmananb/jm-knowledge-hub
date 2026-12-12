/* Real browser GPS provider using navigator.geolocation.watchPosition().
   Honest limitation: ordinary browsers may suspend GPS when the tab is hidden,
   the screen is locked, or the app is backgrounded. */
(function (root, factory) {
  const Core = root && root.JetroRunnerCore
    ? root.JetroRunnerCore
    : (typeof require === "function" ? require("./runner-core.js") : null);
  const Contract = root && root.JetroRunnerTracking
    ? root.JetroRunnerTracking
    : (typeof require === "function" ? require("./tracking-contract.js") : null);
  const api = factory(Core, Contract, root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && Contract) Contract._BrowserTrackingProvider = api.BrowserTrackingProvider;
})(typeof window !== "undefined" ? window : globalThis, function (Core, Contract, root) {
  "use strict";

  const {
    STATUS, GPS_STATE, PROVIDER, EVENT,
    nowIso, haversineM, normalizePoint, acceptedSegment,
    paceFromMs, currentPace, uid,
  } = Core;
  const { TrackingProvider, ERROR_CODES, RunnerError, makeSession } = Contract;

  const ACCURACY_ACCEPT_M = 100;
  const ACCURACY_WEAK_M = 35;
  const GPS_LOST_AFTER_MS = 20000;
  const MAX_POINTS = 30000;

  class BrowserTrackingProvider extends TrackingProvider {
    constructor() {
      super(PROVIDER.BROWSER);
      this.capabilities = {
        backgroundGps: false,
        screenOff: false,
        nativeSessionRecovery: false,
        offlinePersistence: true,
        pauseResume: true,
        foregroundService: false,
        mock: false,
      };
      this._watchId = null;
      this._lastFixAt = 0;
      this._activeSince = 0;
      this._lastAccepted = null;
      this._timer = null;
      this._pausedAt = null;
      this._permission = "unknown";
      this._startedAtMs = 0;
    }

    async isAvailable() {
      const geolocation = root.navigator && root.navigator.geolocation;
      if (!geolocation) {
        return {
          available: false,
          code: ERROR_CODES.GPS_UNAVAILABLE,
          reason: "Perangkat/browser ini tidak menyediakan Geolocation API.",
          capabilities: { ...this.capabilities },
        };
      }
      const secure = typeof root.isSecureContext === "boolean"
        ? root.isSecureContext
        : String(root.location ? root.location.protocol : "").startsWith("https:");
      const localhost = root.location && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(root.location.hostname || "");
      if (!secure && !localhost) {
        return {
          available: false,
          code: ERROR_CODES.INSECURE_CONTEXT,
          reason: "GPS browser membutuhkan HTTPS (atau localhost).",
          capabilities: { ...this.capabilities },
        };
      }
      let permission = "unknown";
      if (root.navigator.permissions && typeof root.navigator.permissions.query === "function") {
        try {
          const status = await root.navigator.permissions.query({ name: "geolocation" });
          permission = status.state || "unknown";
        } catch (e) { /* Safari may not support geolocation permission queries. */ }
      }
      this._permission = permission;
      return {
        available: true,
        permission,
        warning: permission === "denied"
          ? "Izin lokasi ditolak di browser. Aktifkan lewat pengaturan situs."
          : "",
        capabilities: { ...this.capabilities },
        reason: "",
      };
    }

    async start(options = {}) {
      const availability = await this.isAvailable();
      if (!availability.available) {
        throw new RunnerError(
          availability.code || ERROR_CODES.GPS_UNAVAILABLE,
          availability.reason || "GPS browser tidak tersedia."
        );
      }
      this.session = makeSession({
        clientId: options.clientId,
        userId: options.userId,
        provider: PROVIDER.BROWSER,
        providerVersion: `browser-${Core.VERSION}`,
        activityType: options.activityType,
        title: options.title,
        visibility: options.visibility,
        startedAt: options.startedAt || nowIso(),
      });
      this.session.gpsState = GPS_STATE.ACQUIRING;
      this._startedAtMs = Date.now();
      this._activeSince = Date.now();
      this._lastFixAt = 0;
      this._lastAccepted = null;
      this._pausedAt = null;
      this.session.points = [];
      this.session.nextSeq = 0;
      this.session.activeMs = 0;
      this.session.distanceM = 0;
      this.session.gpsPermission = this._permission;
      this.setState(STATUS.RECORDING);
      this.emitGps(GPS_STATE.ACQUIRING, {
        message: availability.warning || "Menunggu sinyal GPS pertama…",
        accuracyM: null,
      });
      this._startWatch();
      this._startTimer();
      return this.getSnapshot();
    }

    async recover(recovery = {}) {
      const snapshot = recovery.snapshot || recovery;
      if (!snapshot || !snapshot.points) {
        throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Snapshot sesi browser tidak ditemukan.");
      }
      this.session = Core.deepClone(snapshot);
      this.session.provider = PROVIDER.BROWSER;
      this.session.points = (this.session.points || []).map(normalizePoint).filter(Boolean);
      this.session.activeMs = Math.max(0, Number(this.session.activeMs) || 0);
      this.session.nextSeq = this.session.points.length
        ? Math.max(...this.session.points.map((p) => Number(p.seq) || 0)) + 1
        : 0;
      this._lastAccepted = this.session.points.length
        ? this.session.points[this.session.points.length - 1]
        : null;
      this._startedAtMs = new Date(this.session.startedAt).getTime() || Date.now();
      const paused = this.session.status === STATUS.PAUSED;
      if (paused) {
        this._activeSince = 0;
        this._pausedAt = this.session.pausedAt || nowIso();
      } else {
        this._activeSince = Date.now();
        this._pausedAt = null;
      }
      this._lastFixAt = 0;
      this.setState(paused ? STATUS.PAUSED : STATUS.RECORDING, { recovered: true });
      this.emit(EVENT.RECOVERED, {
        sessionId: this.session.id,
        activeMs: this.session.activeMs,
        distanceM: this.session.distanceM,
        pointCount: this.session.points.length,
        message: "Sesi browser dipulihkan. GPS akan disambungkan ulang.",
      });
      this.emitGps(GPS_STATE.ACQUIRING, {
        message: "Menyambungkan ulang GPS browser…",
        accuracyM: null,
      });
      this._startWatch();
      this._startTimer();
      return this.getSnapshot();
    }

    _startWatch() {
      this._stopWatch();
      const geolocation = root.navigator && root.navigator.geolocation;
      if (!geolocation) {
        this.emitError(ERROR_CODES.GPS_UNAVAILABLE, "Geolocation API tidak tersedia.", false);
        return;
      }
      this._watchId = geolocation.watchPosition(
        (position) => this._onPosition(position),
        (error) => this._onPositionError(error),
        {
          enableHighAccuracy: true,
          maximumAge: 1500,
          timeout: 20000,
        }
      );
    }

    _stopWatch() {
      if (this._watchId != null && root.navigator && root.navigator.geolocation) {
        try { root.navigator.geolocation.clearWatch(this._watchId); } catch (e) { /* noop */ }
      }
      this._watchId = null;
    }

    _startTimer() {
      this._stopTimer();
      this._timer = setInterval(() => {
        if (!this.session) return;
        if (this.state === STATUS.FINISHED || this.state === STATUS.IDLE) return;
        const activeMs = this._currentActiveMs();
        if (this.state === STATUS.RECORDING && this._lastFixAt) {
          const gap = Date.now() - this._lastFixAt;
          if (gap > GPS_LOST_AFTER_MS && this.session.gpsState !== GPS_STATE.LOST) {
            this.session.gpsState = GPS_STATE.LOST;
            this.emitGps(GPS_STATE.LOST, {
              message: "Sinyal GPS hilang. Jarak tidak bertambah sampai sinyal kembali.",
              accuracyM: this.session.accuracyM,
            });
          }
        }
        this.emit("tick", {
          sessionId: this.session.id,
          status: this.state,
          activeMs,
          distanceM: this.session.distanceM,
          avgPaceSPerKm: this.session.distanceM >= 50 ? paceFromMs(activeMs, this.session.distanceM) : null,
          currentPaceSPerKm: currentPace(this.session.points),
          gpsState: this.session.gpsState,
          accuracyM: this.session.accuracyM,
        });
      }, 1000);
    }

    _stopTimer() {
      if (this._timer) clearInterval(this._timer);
      this._timer = null;
    }

    _currentActiveMs() {
      const base = Math.max(0, Number(this.session && this.session.activeMs) || 0);
      if (this.state === STATUS.RECORDING && this._activeSince) {
        return base + Math.max(0, Date.now() - this._activeSince);
      }
      return base;
    }

    _onPosition(position) {
      if (!this.session || this._destroyed) return;
      if (!position || !position.coords) return;
      const coords = position.coords;
      const accuracy = Number.isFinite(coords.accuracy) ? coords.accuracy : null;
      const t = this._currentActiveMs();

      this._lastFixAt = Date.now();
      this.session.lastPointAt = nowIso();
      this.session.accuracyM = accuracy;

      if (accuracy != null && accuracy > ACCURACY_ACCEPT_M) {
        this.session.gpsState = accuracy > 100 ? GPS_STATE.LOST : GPS_STATE.WEAK;
        this.emitGps(this.session.gpsState, {
          accuracyM: accuracy,
          message: "Akurasi GPS rendah. Titik ini tidak dihitung.",
        });
        return;
      }

      if (this.state === STATUS.PAUSED) {
        this.session.gpsState = accuracy != null && accuracy > ACCURACY_WEAK_M
          ? GPS_STATE.WEAK
          : GPS_STATE.ACTIVE;
        this.emitGps(this.session.gpsState, { accuracyM: accuracy, paused: true });
        return;
      }
      if (this.state !== STATUS.RECORDING) return;

      const raw = {
        seq: this.session.nextSeq,
        lat: coords.latitude,
        lng: coords.longitude,
        altitudeM: Number.isFinite(coords.altitude) ? coords.altitude : null,
        accuracyM: accuracy,
        speedMps: Number.isFinite(coords.speed) ? coords.speed : null,
        heading: Number.isFinite(coords.heading) ? coords.heading : null,
        recordedAt: new Date(position.timestamp || Date.now()).toISOString(),
        t,
      };
      const point = normalizePoint(raw);
      if (!point) return;

      let segment = 0;
      let accepted = false;
      if (!this.session.points.length || !this._lastAccepted) {
        accepted = true;
      } else {
        const check = acceptedSegment(this.session.activityType, this._lastAccepted, point);
        accepted = check.accepted;
        segment = check.distance;
        if (!accepted) {
          this.session.gpsState = accuracy != null && accuracy > ACCURACY_WEAK_M
            ? GPS_STATE.WEAK
            : GPS_STATE.ACTIVE;
          this.emitGps(this.session.gpsState, {
            accuracyM: accuracy,
            message: check.reason === "noise" ? "Diam di tempat atau pergerakan terlalu kecil." : "",
          });
          return;
        }
      }

      this.session.gpsState = accuracy != null && accuracy > ACCURACY_WEAK_M
        ? GPS_STATE.WEAK
        : GPS_STATE.ACTIVE;
      point.seq = this.session.nextSeq;
      point.t = t;
      this.session.points.push(point);
      this.session.nextSeq += 1;
      this.session.distanceM = Math.round((this.session.distanceM + segment) * 10) / 10;
      this.session.lastPointAt = point.recordedAt;
      this.session.accuracyM = accuracy;
      this._lastAccepted = point;
      if (this.session.points.length > MAX_POINTS) {
        this.session.points = this.session.points.slice(-MAX_POINTS);
        this.session.nextSeq = this.session.points.length;
        this.session.points = this.session.points.map((p, i) => ({ ...p, seq: i }));
        this._lastAccepted = this.session.points[this.session.points.length - 1];
      }

      const activeMs = this._currentActiveMs();
      this.emit(EVENT.POINT, {
        sessionId: this.session.id,
        point: Core.deepClone(point),
        totals: {
          distanceM: this.session.distanceM,
          activeMs,
          avgPaceSPerKm: this.session.distanceM >= 50 ? paceFromMs(activeMs, this.session.distanceM) : null,
          currentPaceSPerKm: currentPace(this.session.points),
          elevationGainM: this.session.elevationGainM || 0,
        },
      });
      this.emitGps(this.session.gpsState, { accuracyM: accuracy, message: "" });
    }

    _onPositionError(error) {
      if (!this.session || this._destroyed) return;
      const code = error && Number(error.code);
      this.session.gpsState = code === 1
        ? GPS_STATE.DENIED
        : code === 2
          ? GPS_STATE.UNAVAILABLE
          : GPS_STATE.LOST;
      if (code === 1) {
        this.session.error = "Izin lokasi ditolak.";
        this._pauseInternal("GPS_DENIED");
        this.emitError(ERROR_CODES.GPS_DENIED, "Izin lokasi ditolak. Aktifkan izin lalu lanjutkan sesi.", true);
      } else if (code === 2) {
        this.session.error = "Lokasi tidak tersedia.";
        this.emitError(ERROR_CODES.GPS_UNAVAILABLE, "Lokasi tidak tersedia di perangkat ini.", true);
      } else {
        this.emitError(ERROR_CODES.GPS_TIMEOUT, "GPS belum memberi sinyal. Tetap mencoba…", true);
      }
      this.emitGps(this.session.gpsState, {
        accuracyM: this.session.accuracyM,
        message: (error && error.message) || "GPS error.",
      });
    }

    async pause() {
      if (!this.session) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi aktif.");
      if (this.state !== STATUS.RECORDING) return this.getSnapshot();
      this._pauseInternal();
      return this.getSnapshot();
    }

    _pauseInternal(reason = "") {
      if (this.state !== STATUS.RECORDING) return;
      this.session.activeMs = this._currentActiveMs();
      this._activeSince = 0;
      this._pausedAt = nowIso();
      this.session.pausedAt = this._pausedAt;
      this._lastAccepted = null;
      this.setState(STATUS.PAUSED, { reason });
      if (this.session.gpsState !== GPS_STATE.DENIED) {
        this.emitGps(this.session.gpsState, { accuracyM: this.session.accuracyM, paused: true });
      }
    }

    async resume() {
      if (!this.session) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi aktif.");
      if (this.state === STATUS.RECORDING) return this.getSnapshot();
      this._activeSince = Date.now();
      this._pausedAt = null;
      this.session.pausedAt = null;
      this.session.error = null;
      this.setState(STATUS.RECORDING);
      this.emitGps(GPS_STATE.ACQUIRING, {
        accuracyM: this.session.accuracyM,
        message: "Melanjutkan sesi. Menunggu titik GPS berikutnya…",
      });
      this._startWatch();
      this._startTimer();
      return this.getSnapshot();
    }

    async finish() {
      if (!this.session) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi aktif.");
      const finalActiveMs = this._currentActiveMs();
      this.setState(STATUS.FINISHING);
      const now = Date.now();
      this.session.activeMs = finalActiveMs;
      this.session.elapsedMs = Math.max(0, now - this._startedAtMs);
      this.session.finishedAt = nowIso();
      this._activeSince = 0;
      this._stopWatch();
      this._stopTimer();
      this.session.gpsState = GPS_STATE.UNAVAILABLE;
      this.setState(STATUS.FINISHED, { finishedAt: this.session.finishedAt });
      return this.getSnapshot();
    }

    async cancel() {
      this._stopWatch();
      this._stopTimer();
      this._activeSince = 0;
      if (this.session) {
        this.session.finishedAt = nowIso();
        this.session.status = STATUS.IDLE;
        this.session.cancelled = true;
      }
      this.setState(STATUS.IDLE, { cancelled: true });
      const snapshot = this.getSnapshot();
      this.session = null;
      return snapshot;
    }

    getSnapshot() {
      if (!this.session) return null;
      const snapshot = Core.deepClone(this.session);
      snapshot.activeMs = this._currentActiveMs();
      snapshot.distanceM = this.session.distanceM;
      snapshot.elapsedMs = Math.max(
        snapshot.activeMs,
        Date.now() - (new Date(this.session.startedAt).getTime() || Date.now())
      );
      snapshot.avgPaceSPerKm = snapshot.distanceM >= 50
        ? paceFromMs(snapshot.activeMs, snapshot.distanceM)
        : null;
      snapshot.currentPaceSPerKm = currentPace(snapshot.points);
      snapshot.gpsState = this.session.gpsState;
      snapshot.status = this.state;
      snapshot.updatedAt = nowIso();
      return snapshot;
    }

    destroy() {
      this._stopWatch();
      this._stopTimer();
      this._activeSince = 0;
      super.destroy();
    }
  }

  // Register at load time, but keep Node tests explicit.
  if (Contract && Contract.register) {
    Contract.register(PROVIDER.BROWSER, () => new BrowserTrackingProvider());
  }

  return { BrowserTrackingProvider };
});
