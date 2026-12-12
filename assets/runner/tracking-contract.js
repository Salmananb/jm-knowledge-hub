/* Jetro Runner tracking contract — one interface for browser, mock, and native. */
(function (root, factory) {
  const Core = root && root.JetroRunnerCore
    ? root.JetroRunnerCore
    : (typeof require === "function" ? require("./runner-core.js") : null);
  const api = factory(Core, root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.JetroRunnerTracking = api;
})(typeof window !== "undefined" ? window : globalThis, function (Core, root) {
  "use strict";

  if (!Core) throw new Error("JetroRunnerCore must load before tracking-contract.js");

  const {
    STATUS, GPS_STATE, PROVIDER, EVENT, Emitter,
    nowIso, makeClientId, uid, round, clamp,
    normalizePoint, summarizePoints, buildRouteGeoJSON, initials,
  } = Core;

  const CAPABILITIES = Object.freeze({
    backgroundGps: false,
    screenOff: false,
    nativeSessionRecovery: false,
    offlinePersistence: false,
    pauseResume: true,
    foregroundService: false,
    mock: false,
  });

  const ERROR_CODES = Object.freeze({
    GPS_UNAVAILABLE: "GPS_UNAVAILABLE",
    GPS_DENIED: "GPS_DENIED",
    GPS_TIMEOUT: "GPS_TIMEOUT",
    INSECURE_CONTEXT: "INSECURE_CONTEXT",
    SESSION_EXISTS: "SESSION_EXISTS",
    SESSION_NOT_FOUND: "SESSION_NOT_FOUND",
    NOT_AUTHORIZED: "NOT_AUTHORIZED",
    STORAGE_FULL: "STORAGE_FULL",
    SERVICE_STOPPED: "SERVICE_STOPPED",
    NATIVE_ERROR: "NATIVE_ERROR",
    BRIDGE_INVALID: "BRIDGE_INVALID",
    PROVIDER_UNAVAILABLE: "PROVIDER_UNAVAILABLE",
    USER_MISMATCH: "USER_MISMATCH",
  });

  class RunnerError extends Error {
    constructor(code, message, recoverable = false, detail = null) {
      super(message || code);
      this.name = "RunnerError";
      this.code = code;
      this.recoverable = recoverable;
      this.detail = detail;
    }
  }

  class TrackingProvider extends Emitter {
    constructor(id) {
      super();
      this.id = id;
      this.capabilities = { ...CAPABILITIES };
      this.state = STATUS.IDLE;
      this.session = null;
      this._destroyed = false;
    }

    async isAvailable() {
      return {
        available: false,
        reason: "Provider belum diimplementasikan.",
        code: ERROR_CODES.PROVIDER_UNAVAILABLE,
        capabilities: { ...this.capabilities },
      };
    }

    async start() {
      throw new RunnerError(ERROR_CODES.PROVIDER_UNAVAILABLE, "Provider tidak tersedia.");
    }

    async pause() {
      throw new RunnerError(ERROR_CODES.PROVIDER_UNAVAILABLE, "Provider tidak tersedia.");
    }

    async resume() {
      throw new RunnerError(ERROR_CODES.PROVIDER_UNAVAILABLE, "Provider tidak tersedia.");
    }

    async finish() {
      throw new RunnerError(ERROR_CODES.PROVIDER_UNAVAILABLE, "Provider tidak tersedia.");
    }

    async cancel() {
      throw new RunnerError(ERROR_CODES.PROVIDER_UNAVAILABLE, "Provider tidak tersedia.");
    }

    async recover() {
      return this.getSnapshot();
    }

    getSnapshot() {
      if (!this.session) return null;
      return Core.deepClone(this.session);
    }

    setState(next, payload = {}) {
      this.state = next;
      if (this.session) this.session.status = next;
      this.emit(EVENT.STATUS, {
        status: next,
        sessionId: this.session ? this.session.id : null,
        activeMs: this.session ? this.session.activeMs : 0,
        ...payload,
      });
    }

    emitGps(state, payload = {}) {
      this.emit(EVENT.GPS, { state, ...payload });
    }

    emitError(code, message, recoverable = false) {
      this.emit(EVENT.ERROR, { code, message, recoverable, provider: this.id });
    }

    destroy() {
      this._destroyed = true;
      this.clear();
    }
  }

  const registry = new Map();

  function register(id, factory) {
    registry.set(id, factory);
  }

  function hasProvider(id) {
    return registry.has(id);
  }

  function createProvider(id) {
    const factory = registry.get(id);
    return factory ? factory() : null;
  }

  function detectEnvironment() {
    const envConfig = root && root.__JM_ENV__ ? root.__JM_ENV__ : {};
    const capacitor = root && root.Capacitor ? root.Capacitor : null;
    const platform = capacitor && typeof capacitor.getPlatform === "function"
      ? capacitor.getPlatform()
      : "web";
    const isNativeShell = !!(capacitor && (
      (typeof capacitor.isNativePlatform === "function" && capacitor.isNativePlatform()) ||
      (platform && platform !== "web")
    ));
    const bridge = root ? root.JetroNativeTracking : null;
    const secure = typeof root.isSecureContext === "boolean"
      ? root.isSecureContext
      : String(root.location ? root.location.protocol : "").startsWith("https:");
    return {
      platform,
      isNativeShell,
      hasBridge: !!bridge,
      isSecure: secure,
      env: envConfig.env === "production" ? "production" : envConfig.env === "local" ? "local" : "",
      hasGeolocation: !!(root.navigator && root.navigator.geolocation),
    };
  }

  async function probe(id) {
    const provider = createProvider(id);
    if (!provider) {
      return { id, available: false, reason: "Provider tidak terdaftar.", code: ERROR_CODES.PROVIDER_UNAVAILABLE };
    }
    try {
      const result = await provider.isAvailable();
      provider.destroy();
      return { id, ...result };
    } catch (error) {
      provider.destroy();
      return {
        id,
        available: false,
        reason: error.message || "Provider gagal diperiksa.",
        code: error.code || ERROR_CODES.PROVIDER_UNAVAILABLE,
      };
    }
  }

  async function selectProvider(options = {}) {
    const env = detectEnvironment();
    const preferMock = !!options.preferMock && env.env === "local";
    const mockProbe = preferMock && env.env === "local" ? await probe(PROVIDER.MOCK) : null;
    if (mockProbe && mockProbe.available) {
      return {
        providerId: PROVIDER.MOCK,
        mode: "mock",
        environment: env,
        probe: mockProbe,
        requiresFallbackConsent: false,
      };
    }

    const nativeProbe = await probe(PROVIDER.NATIVE);
    if (nativeProbe.available) {
      return {
        providerId: PROVIDER.NATIVE,
        mode: "native",
        environment: env,
        probe: nativeProbe,
        requiresFallbackConsent: false,
      };
    }

    const browserProbe = await probe(PROVIDER.BROWSER);
    if (env.isNativeShell && env.hasBridge && !nativeProbe.available) {
      return {
        providerId: null,
        mode: "native-unavailable",
        environment: env,
        native: nativeProbe,
        fallback: browserProbe,
        requiresFallbackConsent: true,
        message: nativeProbe.reason || "Bridge native tidak valid.",
      };
    }

    if (env.isNativeShell && !env.hasBridge) {
      return {
        providerId: null,
        mode: "native-missing",
        environment: env,
        native: { available: false, reason: "Bridge native belum dipasang di WebView." },
        fallback: browserProbe,
        requiresFallbackConsent: true,
        message: "Aplikasi berjalan di WebView tanpa bridge GPS native.",
      };
    }

    if (browserProbe.available) {
      return {
        providerId: PROVIDER.BROWSER,
        mode: "browser",
        environment: env,
        probe: browserProbe,
        requiresFallbackConsent: false,
      };
    }

    return {
      providerId: null,
      mode: "unsupported",
      environment: env,
      native: nativeProbe,
      browser: browserProbe,
      requiresFallbackConsent: false,
      message: browserProbe.reason || "Tidak ada provider GPS yang tersedia.",
    };
  }

  function sessionTitle(activityType, date = new Date()) {
    const hour = date.getHours();
    const type = activityType === "walk" ? "Jalan" : activityType === "ride" ? "Bersepeda" : "Lari";
    if (hour < 11) return `${type} pagi`;
    if (hour < 15) return `${type} siang`;
    if (hour < 18) return `${type} sore`;
    return `${type} malam`;
  }

  function makeSession(options = {}) {
    const now = nowIso();
    return {
      id: uid("session"),
      clientId: options.clientId || makeClientId(),
      userId: options.userId || "",
      provider: options.provider || "",
      providerVersion: options.providerVersion || `${options.provider || "unknown"}-1.0.0`,
      activityType: ["run", "walk", "ride"].includes(options.activityType)
        ? options.activityType
        : "run",
      title: options.title || sessionTitle(options.activityType),
      caption: "",
      visibility: options.visibility === "private" ? "private" : "public",
      status: STATUS.PREPARING,
      startedAt: options.startedAt || now,
      finishedAt: null,
      pausedAt: null,
      activeMs: 0,
      elapsedMs: 0,
      distanceM: 0,
      gpsState: GPS_STATE.ACQUIRING,
      accuracyM: null,
      lastPointAt: null,
      points: [],
      nextSeq: 0,
      error: null,
      mock: options.mock === true,
      sync: { status: "local", attempts: 0, error: null, cloudId: null },
      createdAt: now,
      updatedAt: now,
    };
  }

  function getProviderLabel(id) {
    if (id === PROVIDER.NATIVE) return "Native GPS";
    if (id === PROVIDER.MOCK) return "Mock GPS (lokal)";
    return "Browser GPS";
  }

  function getProviderCapabilities(id) {
    if (id === PROVIDER.NATIVE) {
      return {
        ...CAPABILITIES,
        backgroundGps: true,
        screenOff: true,
        nativeSessionRecovery: true,
        offlinePersistence: true,
        foregroundService: true,
      };
    }
    if (id === PROVIDER.MOCK) {
      return {
        ...CAPABILITIES,
        offlinePersistence: true,
        mock: true,
      };
    }
    return {
      ...CAPABILITIES,
      offlinePersistence: true,
    };
  }

  function buildActivityPayload(session, options = {}) {
    const points = (Array.isArray(session.points) ? session.points : [])
      .map(normalizePoint)
      .filter(Boolean)
      .sort((a, b) => a.seq - b.seq)
      .map((p, index) => ({ ...p, seq: index }));
    const activeMs = Math.max(0, Number(session.activeMs) || 0);
    const endedAt = session.finishedAt || nowIso();
    const elapsedMs = Math.max(
      activeMs,
      new Date(endedAt).getTime() - new Date(session.startedAt).getTime()
    );
    const summary = summarizePoints(points, {
      activityType: session.activityType,
      durationMs: activeMs,
      weightKg: options.weightKg || 70,
    });
    const visible = session.visibility === "private" ? "private" : "public";
    return {
      client_id: session.clientId,
      source: session.provider,
      provider_version: session.providerVersion || `${session.provider}-1.0.0`,
      activity_type: session.activityType,
      title: (session.title || sessionTitle(session.activityType)).slice(0, 120),
      caption: String(session.caption || "").slice(0, 500),
      started_at: session.startedAt,
      finished_at: endedAt,
      duration_s: Math.round(activeMs / 1000),
      elapsed_s: Math.round(elapsedMs / 1000),
      distance_m: round(summary.distanceM, 1),
      avg_pace_s_per_km: summary.averagePaceSPerKm,
      best_pace_s_per_km: summary.bestPaceSPerKm,
      calories: summary.calories,
      elevation_gain_m: round(summary.elevationGainM, 1),
      start_lat: summary.start ? round(summary.start.lat, 6) : null,
      start_lng: summary.start ? round(summary.start.lng, 6) : null,
      end_lat: summary.end ? round(summary.end.lat, 6) : null,
      end_lng: summary.end ? round(summary.end.lng, 6) : null,
      route_geojson: buildRouteGeoJSON(points),
      splits: summary.splits,
      gps_point_count: points.length,
      visibility: visible,
    };
  }

  function pointsForUpload(points) {
    return (Array.isArray(points) ? points : [])
      .map(normalizePoint)
      .filter(Boolean)
      .sort((a, b) => a.seq - b.seq)
      .map((p, index) => ({
        seq: index,
        lat: round(p.lat, 7),
        lng: round(p.lng, 7),
        altitude_m: p.altitudeM == null ? null : round(p.altitudeM, 1),
        accuracy_m: p.accuracyM == null ? null : round(p.accuracyM, 1),
        speed_mps: p.speedMps == null ? null : round(p.speedMps, 2),
        heading: p.heading == null ? null : round(p.heading, 1),
        recorded_at: p.recordedAt,
        t_ms: Math.round(p.t || 0),
      }));
  }

  function validateNativeBridge(bridge) {
    if (!bridge || typeof bridge !== "object") {
      return { valid: false, code: ERROR_CODES.BRIDGE_INVALID, reason: "Bridge native tidak ditemukan." };
    }
    if (Number(bridge.bridgeVersion) < 1) {
      return { valid: false, code: ERROR_CODES.BRIDGE_INVALID, reason: "bridgeVersion tidak didukung." };
    }
    if (bridge.nativeTracking !== true) {
      return { valid: false, code: ERROR_CODES.BRIDGE_INVALID, reason: "nativeTracking bukan true." };
    }
    const required = [
      "getStatus", "startSession", "pauseSession", "resumeSession", "finishSession",
      "cancelSession", "getSession", "getPoints", "getPendingActivities",
      "acknowledgeActivitySync",
    ];
    const missing = required.filter((name) => typeof bridge[name] !== "function");
    if (missing.length) {
      return {
        valid: false,
        code: ERROR_CODES.BRIDGE_INVALID,
        reason: `Metode bridge kurang: ${missing.join(", ")}.`,
        missing,
      };
    }
    return { valid: true, code: "", reason: "" };
  }

  return {
    CAPABILITIES,
    ERROR_CODES,
    RunnerError,
    TrackingProvider,
    register,
    hasProvider,
    createProvider,
    detectEnvironment,
    probe,
    selectProvider,
    makeSession,
    sessionTitle,
    getProviderLabel,
    getProviderCapabilities,
    buildActivityPayload,
    pointsForUpload,
    validateNativeBridge,
    uid,
    initials,
    clamp,
  };
});
