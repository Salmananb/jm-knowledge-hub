/* Deterministic mock GPS provider — local development only.
   Clearly isolated: it is not offered in production and the production SQL
   rejects source='mock'. */
(function (root, factory) {
  const Core = root && root.JetroRunnerCore
    ? root.JetroRunnerCore
    : (typeof require === "function" ? require("./runner-core.js") : null);
  const Contract = root && root.JetroRunnerTracking
    ? root.JetroRunnerTracking
    : (typeof require === "function" ? require("./tracking-contract.js") : null);
  const api = factory(Core, Contract, root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root && Contract) Contract._MockTrackingProvider = api.MockTrackingProvider;
})(typeof window !== "undefined" ? window : globalThis, function (Core, Contract, root) {
  "use strict";

  const { STATUS, GPS_STATE, PROVIDER, EVENT, nowIso, haversineM, bearingDeg, normalizePoint, paceFromMs, currentPace, round, createSeededRandom, makeClientId } = Core;
  const { TrackingProvider, ERROR_CODES, RunnerError, makeSession } = Contract;

  const SCENARIOS = {
    monas: {
      label: "Monas Loop",
      center: { lat: -6.1754, lng: 106.8272 },
      rLat: 0.0062,
      rLng: 0.0082,
      baseSpeed: 2.85,
      seed: 7,
    },
    gbk: {
      label: "GBK Loop",
      center: { lat: -6.2183, lng: 106.8022 },
      rLat: 0.0055,
      rLng: 0.0078,
      baseSpeed: 2.7,
      seed: 21,
    },
    sudirman: {
      label: "Sudirman Sprint",
      center: { lat: -6.2088, lng: 106.821 },
      rLat: 0.0038,
      rLng: 0.011,
      baseSpeed: 3.35,
      seed: 33,
    },
  };

  function buildLoop(scenario) {
    const def = SCENARIOS[scenario] || SCENARIOS.monas;
    const points = [];
    const count = 240;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2;
      points.push({
        lat: def.center.lat + Math.sin(a) * def.rLat + Math.sin(a * 3) * 0.00035,
        lng: def.center.lng + Math.cos(a) * def.rLng + Math.cos(a * 2) * 0.0004,
      });
    }
    const cumulative = [0];
    for (let i = 1; i <= points.length; i += 1) {
      cumulative.push(cumulative[i - 1] + haversineM(points[i - 1], points[i % points.length]));
    }
    return { def, points, cumulative, total: cumulative[cumulative.length - 1] };
  }

  function pointAt(loop, distanceM) {
    let d = ((distanceM % loop.total) + loop.total) % loop.total;
    let idx = 0;
    while (idx < loop.points.length - 1 && loop.cumulative[idx + 1] < d) idx += 1;
    const a = loop.points[idx];
    const b = loop.points[(idx + 1) % loop.points.length];
    const segStart = loop.cumulative[idx];
    const segLen = Math.max(0.0001, loop.cumulative[idx + 1] - segStart);
    const t = Math.min(1, Math.max(0, (d - segStart) / segLen));
    return {
      lat: a.lat + (b.lat - a.lat) * t,
      lng: a.lng + (b.lng - a.lng) * t,
      heading: bearingDeg(a, b),
    };
  }

  class MockTrackingProvider extends TrackingProvider {
    constructor() {
      super(PROVIDER.MOCK);
      this.capabilities = {
        backgroundGps: false,
        screenOff: false,
        nativeSessionRecovery: true,
        offlinePersistence: true,
        pauseResume: true,
        foregroundService: false,
        mock: true,
      };
      this._timer = null;
      this._loop = null;
      this._scenario = "monas";
      this._timeScale = 1;
      this._simDistance = 0;
      this._lastAccepted = null;
      this._tickCount = 0;
      this._lossUntil = 0;
      this._pausedAt = null;
      this._rng = createSeededRandom(7);
    }

    async isAvailable() {
      const env = root && root.__JM_ENV__ ? root.__JM_ENV__.env : "";
      if (env === "production") {
        return {
          available: false,
          code: ERROR_CODES.PROVIDER_UNAVAILABLE,
          reason: "Mock GPS dinonaktifkan di production.",
          capabilities: { ...this.capabilities },
        };
      }
      return {
        available: true,
        permission: "granted",
        reason: "",
        capabilities: { ...this.capabilities },
        scenarios: Object.entries(SCENARIOS).map(([id, def]) => ({ id, label: def.label })),
      };
    }

    async start(options = {}) {
      const availability = await this.isAvailable();
      if (!availability.available) {
        throw new RunnerError(ERROR_CODES.PROVIDER_UNAVAILABLE, availability.reason);
      }
      this._scenario = SCENARIOS[options.mockScenario] ? options.mockScenario : "monas";
      this._timeScale = [1, 2, 4, 8].includes(Number(options.mockTimeScale))
        ? Number(options.mockTimeScale)
        : 1;
      this._loop = buildLoop(this._scenario);
      this._rng = createSeededRandom(this._loop.def.seed + Date.now() % 97);
      this._simDistance = 0;
      this._tickCount = 0;
      this._lossUntil = 0;
      this._lastAccepted = null;
      this.session = makeSession({
        clientId: options.clientId || makeClientId(),
        userId: options.userId,
        provider: PROVIDER.MOCK,
        providerVersion: `mock-${Core.VERSION}`,
        activityType: options.activityType,
        title: options.title || `Mock ${this._loop.def.label}`,
        visibility: options.visibility,
        startedAt: options.startedAt || nowIso(),
        mock: true,
      });
      this.session.points = [];
      this.session.nextSeq = 0;
      this.session.activeMs = 0;
      this.session.distanceM = 0;
      this.session.mockScenario = this._scenario;
      this.session.mockTimeScale = this._timeScale;
      this.session.gpsState = GPS_STATE.ACQUIRING;
      this.setState(STATUS.RECORDING);
      this.emitGps(GPS_STATE.ACQUIRING, {
        message: "Mock GPS: menunggu fix pertama…",
        accuracyM: null,
      });
      this._startTimer();
      return this.getSnapshot();
    }

    async recover(recovery = {}) {
      const snapshot = recovery.snapshot || recovery;
      if (!snapshot || !Array.isArray(snapshot.points)) {
        throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Snapshot mock tidak ditemukan.");
      }
      this.session = Core.deepClone(snapshot);
      this.session.provider = PROVIDER.MOCK;
      this._scenario = SCENARIOS[this.session.mockScenario] ? this.session.mockScenario : "monas";
      this._timeScale = [1, 2, 4, 8].includes(Number(this.session.mockTimeScale))
        ? Number(this.session.mockTimeScale)
        : 1;
      this._loop = buildLoop(this._scenario);
      this._rng = createSeededRandom(this._loop.def.seed + 5);
      this._simDistance = Number(this.session.distanceM) || 0;
      this._tickCount = this.session.points.length;
      this._lossUntil = 0;
      this._lastAccepted = this.session.points.length
        ? normalizePoint(this.session.points[this.session.points.length - 1])
        : null;
      this.setState(this.session.status === STATUS.PAUSED ? STATUS.PAUSED : STATUS.RECORDING, { recovered: true });
      this.emit(EVENT.RECOVERED, {
        sessionId: this.session.id,
        activeMs: this.session.activeMs,
        distanceM: this.session.distanceM,
        pointCount: this.session.points.length,
        message: "Sesi mock dipulihkan.",
      });
      this.emitGps(GPS_STATE.ACTIVE, { accuracyM: 8, message: "Mock GPS aktif." });
      this._startTimer();
      return this.getSnapshot();
    }

    _startTimer() {
      this._stopTimer();
      this._timer = setInterval(() => this._tick(), 1000);
    }

    _stopTimer() {
      if (this._timer) clearInterval(this._timer);
      this._timer = null;
    }

    _tick() {
      if (!this.session || this._destroyed || this.state !== STATUS.RECORDING) return;
      const simulatedMs = 1000 * this._timeScale;
      this.session.activeMs += simulatedMs;
      this._tickCount += 1;

      if (this.session.activeMs < this._lossUntil) {
        this.session.gpsState = GPS_STATE.LOST;
        this.emitGps(GPS_STATE.LOST, {
          accuracyM: null,
          message: "Mock: simulasi kehilangan sinyal GPS.",
        });
        this._advance(simulatedMs);
        this.emit("tick", this._totals());
        return;
      }

      this._advance(simulatedMs);
      const speed = this._loop.def.baseSpeed * (0.93 + this._rng() * 0.14);
      const t = this.session.activeMs;
      const pos = pointAt(this._loop, this._simDistance);
      const accuracy = this._rng() < 0.08 ? 38 + this._rng() * 18 : 4 + this._rng() * 12;
      const point = normalizePoint({
        seq: this.session.nextSeq,
        lat: pos.lat,
        lng: pos.lng,
        altitudeM: 9 + Math.sin(t / 9000) * 4,
        accuracyM: accuracy,
        speedMps: speed,
        heading: pos.heading,
        recordedAt: new Date().toISOString(),
        t,
      });
      if (!point) return;

      let segment = 0;
      if (this._lastAccepted) {
        segment = haversineM(this._lastAccepted, point);
        if (segment > 80 && segment / (simulatedMs / 1000) > 12) {
          // Never let a simulated gap inflate distance unrealistically.
          segment = Math.min(segment, speed * (simulatedMs / 1000) * 1.5);
        }
      }
      this.session.points.push(point);
      this.session.nextSeq += 1;
      this._lastAccepted = point;
      this.session.distanceM = round(this.session.distanceM + segment, 1);
      this.session.accuracyM = round(accuracy, 1);
      this.session.lastPointAt = point.recordedAt;
      this.session.gpsState = accuracy > 35 ? GPS_STATE.WEAK : GPS_STATE.ACTIVE;

      this.emit(EVENT.POINT, {
        sessionId: this.session.id,
        point: Core.deepClone(point),
        totals: this._totals(),
      });
      this.emitGps(this.session.gpsState, {
        accuracyM: this.session.accuracyM,
        message: accuracy > 35 ? "Mock: akurasi rendah." : "",
      });
      this.emit("tick", this._totals());

      if (this._tickCount > 0 && this._tickCount % 55 === 0) {
        this.injectSignalLoss(6);
      }
    }

    _advance(simulatedMs) {
      const speed = this._loop.def.baseSpeed * (0.94 + this._rng() * 0.1);
      this._simDistance += speed * (simulatedMs / 1000);
    }

    _totals() {
      const activeMs = this.session ? this.session.activeMs : 0;
      const distanceM = this.session ? this.session.distanceM : 0;
      return {
        sessionId: this.session ? this.session.id : null,
        status: this.state,
        activeMs,
        distanceM,
        avgPaceSPerKm: distanceM >= 50 ? paceFromMs(activeMs, distanceM) : null,
        currentPaceSPerKm: currentPace(this.session.points, 500),
        gpsState: this.session ? this.session.gpsState : GPS_STATE.ACQUIRING,
        accuracyM: this.session ? this.session.accuracyM : null,
      };
    }

    injectSignalLoss(seconds = 8) {
      if (!this.session) return;
      this._lossUntil = this.session.activeMs + Math.max(1, Number(seconds) || 8) * 1000;
      this.session.gpsState = GPS_STATE.LOST;
      this.emitGps(GPS_STATE.LOST, {
        accuracyM: null,
        message: `Mock: sinyal hilang ${seconds} detik.`,
      });
    }

    injectError(code = ERROR_CODES.GPS_TIMEOUT, message = "Mock: error GPS yang disimulasikan.") {
      if (!this.session) return;
      this.session.error = message;
      this.emitError(code, message, true);
    }

    async pause() {
      if (!this.session) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi mock.");
      if (this.state !== STATUS.RECORDING) return this.getSnapshot();
      this._pausedAt = nowIso();
      this.session.pausedAt = this._pausedAt;
      this.setState(STATUS.PAUSED);
      return this.getSnapshot();
    }

    async resume() {
      if (!this.session) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi mock.");
      if (this.state === STATUS.RECORDING) return this.getSnapshot();
      this._pausedAt = null;
      this.session.pausedAt = null;
      this.setState(STATUS.RECORDING);
      this.emitGps(GPS_STATE.ACTIVE, { accuracyM: 8, message: "Mock GPS dilanjutkan." });
      this._startTimer();
      return this.getSnapshot();
    }

    async finish() {
      if (!this.session) throw new RunnerError(ERROR_CODES.SESSION_NOT_FOUND, "Belum ada sesi mock.");
      this.setState(STATUS.FINISHING);
      this._stopTimer();
      this.session.finishedAt = nowIso();
      this.session.elapsedMs = Math.max(
        this.session.activeMs,
        Date.now() - (new Date(this.session.startedAt).getTime() || Date.now())
      );
      this.session.gpsState = GPS_STATE.UNAVAILABLE;
      this.setState(STATUS.FINISHED);
      return this.getSnapshot();
    }

    async cancel() {
      this._stopTimer();
      if (this.session) {
        this.session.finishedAt = nowIso();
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
      snapshot.status = this.state;
      snapshot.avgPaceSPerKm = snapshot.distanceM >= 50
        ? paceFromMs(snapshot.activeMs, snapshot.distanceM)
        : null;
      snapshot.currentPaceSPerKm = currentPace(snapshot.points, 500);
      snapshot.updatedAt = nowIso();
      return snapshot;
    }

    destroy() {
      this._stopTimer();
      super.destroy();
    }
  }

  if (Contract && Contract.register) {
    Contract.register(PROVIDER.MOCK, () => new MockTrackingProvider());
  }

  return { MockTrackingProvider, MOCK_SCENARIOS: SCENARIOS };
});
