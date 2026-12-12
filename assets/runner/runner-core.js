/* Jetro Runner core — pure helpers shared by every provider and the UI.
   UMD-ish: browser attaches window.JetroRunnerCore; Node require() also works. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.JetroRunnerCore = api;
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  const VERSION = "1.0.0";
  const EARTH_RADIUS_M = 6371008.8;

  const STATUS = Object.freeze({
    IDLE: "idle",
    PREPARING: "preparing",
    RECORDING: "recording",
    PAUSED: "paused",
    FINISHING: "finishing",
    FINISHED: "finished",
    ERROR: "error",
  });

  const GPS_STATE = Object.freeze({
    ACQUIRING: "acquiring",
    ACTIVE: "active",
    WEAK: "weak",
    LOST: "lost",
    DENIED: "denied",
    UNAVAILABLE: "unavailable",
  });

  const PROVIDER = Object.freeze({
    BROWSER: "browser",
    MOCK: "mock",
    NATIVE: "native",
  });

  const EVENT = Object.freeze({
    STATUS: "status",
    POINT: "point",
    GPS: "gps",
    ERROR: "error",
    SYNC: "sync",
    RECOVERED: "recovered",
    SESSION: "session",
  });

  const METRICS = Object.freeze({
    DISTANCE: "distance",
    DURATION: "duration",
    ACTIVITIES: "activities",
    ELEVATION: "elevation",
  });

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function round(value, digits = 1) {
    const factor = 10 ** digits;
    return Math.round(value * factor) / factor;
  }

  function toRad(value) {
    return (value * Math.PI) / 180;
  }

  function haversineM(a, b) {
    if (!a || !b) return 0;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const h = Math.sin(dLat / 2) ** 2 +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function bearingDeg(a, b) {
    if (!a || !b) return null;
    const lat1 = toRad(a.lat);
    const lat2 = toRad(b.lat);
    const dLng = toRad(b.lng - a.lng);
    const y = Math.sin(dLng) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) -
      Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }

  function uid(prefix) {
    const cryptoObj = typeof crypto !== "undefined" ? crypto : null;
    const raw = cryptoObj && cryptoObj.randomUUID
      ? cryptoObj.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const clean = String(raw).replace(/[^a-zA-Z0-9-]/g, "");
    return prefix ? `${prefix}_${clean}` : clean;
  }

  function makeClientId() {
    return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function todayKey(date = new Date()) {
    const d = new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function initials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "JR";
    return parts.slice(0, 2).map((p) => p[0].toUpperCase()).join("");
  }

  function formatDistance(meters, unit = "km") {
    const m = Number(meters) || 0;
    const value = unit === "mi" ? m / 1609.344 : m / 1000;
    if (value >= 100) return String(Math.round(value));
    if (value >= 10) return value.toFixed(1);
    return value.toFixed(2);
  }

  function formatDistanceLabel(meters, unit = "km") {
    return `${formatDistance(meters, unit)} ${unit}`;
  }

  function formatDuration(seconds) {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function formatPace(secondsPerKm) {
    if (secondsPerKm == null || !Number.isFinite(Number(secondsPerKm)) || Number(secondsPerKm) <= 0) {
      return "—";
    }
    const total = Math.round(Number(secondsPerKm));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
  }

  function formatElevation(meters) {
    const value = Math.round(Number(meters) || 0);
    return `${value.toLocaleString("id-ID")} m`;
  }

  function formatDateTime(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("id-ID", {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function formatDate(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  }

  function formatClock(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }

  function relativeTime(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    const diff = Date.now() - d.getTime();
    if (diff < 60_000) return "baru saja";
    if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} menit lalu`;
    if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} jam lalu`;
    if (diff < 172_800_000) return "kemarin";
    if (diff < 604_800_000) return `${Math.floor(diff / 86_400_000)} hari lalu`;
    return formatDate(d);
  }

  function formatCount(value) {
    return (Number(value) || 0).toLocaleString("id-ID");
  }

  function sourceLabel(source) {
    if (source === "native") return "Native GPS";
    if (source === "mock") return "Mock";
    return "Browser GPS";
  }

  function sourceClass(source) {
    if (source === "native") return "native";
    if (source === "mock") return "mock";
    return "browser";
  }

  function activityTypeLabel(type) {
    if (type === "walk") return "Jalan";
    if (type === "ride") return "Sepeda";
    return "Lari";
  }

  function sessionTitle(activityType, date = new Date()) {
    const hour = date.getHours();
    const type = activityType === "walk" ? "Jalan" : activityType === "ride" ? "Bersepeda" : "Lari";
    if (hour < 11) return `${type} pagi`;
    if (hour < 15) return `${type} siang`;
    if (hour < 18) return `${type} sore`;
    return `${type} malam`;
  }

  function metricUnit(metric) {
    if (metric === "duration") return "jam";
    if (metric === "activities") return "aktivitas";
    if (metric === "elevation") return "m";
    return "km";
  }

  function metricLabel(metric) {
    if (metric === "duration") return "Durasi";
    if (metric === "activities") return "Aktivitas";
    if (metric === "elevation") return "Elevasi";
    return "Jarak";
  }

  function formatMetricValue(metric, value) {
    const n = Number(value) || 0;
    if (metric === "duration") return `${n.toFixed(n >= 10 ? 0 : 1).replace(".", ",")} jam`;
    if (metric === "activities") return `${Math.round(n)} aktivitas`;
    if (metric === "elevation") return `${Math.round(n)} m`;
    return `${n.toFixed(n >= 10 ? 0 : 1).replace(".", ",")} km`;
  }

  function caloriesFor(activityType, durationMs, weightKg = 70) {
    const met = activityType === "walk" ? 3.8 : activityType === "ride" ? 7.5 : 9.8;
    const minutes = Math.max(0, Number(durationMs) || 0) / 60000;
    return Math.round(((met * 3.5 * weightKg) / 200) * minutes);
  }

  function paceFromMs(durationMs, distanceM) {
    if (!distanceM || distanceM < 1 || !durationMs) return null;
    return Math.round((Number(durationMs) / Number(distanceM)) * 10) / 10;
  }

  function pointSpeedAllowed(activityType, previous, point, segmentM) {
    const type = activityType === "ride" ? "ride" : activityType === "walk" ? "walk" : "run";
    const maxSpeed = type === "ride" ? 25 : type === "walk" ? 4.5 : 12;
    const dt = Math.max(0, (Number(point.t) || 0) - (Number(previous.t) || 0));
    if (dt <= 0) return segmentM < 5;
    const implied = segmentM / (dt / 1000);
    return implied <= maxSpeed;
  }

  function normalizePoint(raw) {
    if (!raw) return null;
    const lat = Number(raw.lat);
    const lng = Number(raw.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
    return {
      seq: Number.isFinite(Number(raw.seq)) ? Number(raw.seq) : 0,
      lat,
      lng,
      altitudeM: Number.isFinite(Number(raw.altitudeM ?? raw.altitude_m)) ? Number(raw.altitudeM ?? raw.altitude_m) : null,
      accuracyM: Number.isFinite(Number(raw.accuracyM ?? raw.accuracy_m)) ? Number(raw.accuracyM ?? raw.accuracy_m) : null,
      speedMps: Number.isFinite(Number(raw.speedMps ?? raw.speed_mps)) ? Number(raw.speedMps ?? raw.speed_mps) : null,
      heading: Number.isFinite(Number(raw.heading)) ? Number(raw.heading) : null,
      recordedAt: raw.recordedAt || raw.recorded_at || nowIso(),
      t: Math.max(0, Number(raw.t ?? raw.t_ms) || 0),
    };
  }

  function acceptedSegment(activityType, previous, point) {
    if (!previous) return { accepted: false, distance: 0, reason: "first" };
    if (point.accuracyM != null && point.accuracyM > 100) {
      return { accepted: false, distance: 0, reason: "accuracy" };
    }
    const distance = haversineM(previous, point);
    if (distance < 2) return { accepted: false, distance: 0, reason: "noise" };
    if (distance > 2000 && (point.t - previous.t) < 60000) {
      return { accepted: false, distance: 0, reason: "jump" };
    }
    if (!pointSpeedAllowed(activityType, previous, point, distance)) {
      return { accepted: false, distance: 0, reason: "speed" };
    }
    return { accepted: true, distance, reason: "" };
  }

  function currentPace(points, windowM = 500) {
    if (!Array.isArray(points) || points.length < 2) return null;
    const last = points[points.length - 1];
    let distance = 0;
    let previous = last;
    let start = last;
    for (let i = points.length - 2; i >= 0; i -= 1) {
      const p = points[i];
      const seg = haversineM(p, previous);
      distance += seg;
      start = p;
      previous = p;
      if (distance >= windowM) break;
    }
    if (distance < 100) return null;
    const dt = Math.max(0, (last.t || 0) - (start.t || 0));
    if (dt < 3000) return null;
    return Math.round(dt / distance);
  }

  function computeSplits(points) {
    if (!Array.isArray(points) || points.length < 2) return [];
    const splits = [];
    let kmMark = 1000;
    let cumulative = 0;
    let previous = points[0];
    let splitStartT = 0;
    let splitStartAlt = previous.altitudeM;
    let currentAltGain = 0;

    for (let i = 1; i < points.length; i += 1) {
      const point = points[i];
      const seg = haversineM(previous, point);
      if (seg <= 0) {
        previous = point;
        continue;
      }
      const segStart = cumulative;
      const segEnd = cumulative + seg;
      while (segEnd >= kmMark) {
        const ratio = (kmMark - segStart) / seg;
        const crossT = (previous.t || 0) + ((point.t || 0) - (previous.t || 0)) * ratio;
        const splitMs = Math.max(0, crossT - splitStartT);
        splits.push({
          km: Math.round(kmMark / 1000),
          duration_s: Math.round(splitMs / 1000),
          pace_s_per_km: Math.round(splitMs / 1000),
          elevation_m: round(currentAltGain, 1),
        });
        kmMark += 1000;
        splitStartT = crossT;
        currentAltGain = 0;
      }
      if (previous.altitudeM != null && point.altitudeM != null) {
        const gain = point.altitudeM - previous.altitudeM;
        if (gain > 0.5) currentAltGain += gain;
      }
      cumulative = segEnd;
      previous = point;
    }

    const remaining = cumulative - (splits.length * 1000);
    const lastT = points[points.length - 1].t || 0;
    const partialMs = Math.max(0, lastT - splitStartT);
    if (remaining >= 50 && partialMs > 0) {
      splits.push({
        km: round(cumulative / 1000, 2),
        duration_s: Math.round(partialMs / 1000),
        pace_s_per_km: Math.round(partialMs / remaining),
        elevation_m: round(currentAltGain, 1),
        partial: true,
      });
    }
    return splits;
  }

  function summarizePoints(points, options = {}) {
    const list = (Array.isArray(points) ? points : [])
      .filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
      .map((p) => ({ ...p, t: Number(p.t) || 0 }))
      .sort((a, b) => (a.seq || 0) - (b.seq || 0));
    let distance = 0;
    let elevation = 0;
    let previous = null;
    for (const point of list) {
      if (previous) {
        const seg = acceptedSegment(options.activityType || "run", previous, point);
        if (seg.accepted) distance += seg.distance;
        if (point.altitudeM != null && previous.altitudeM != null) {
          const gain = point.altitudeM - previous.altitudeM;
          if (gain > 1) elevation += gain;
        }
      }
      previous = point;
    }
    const durationMs = Math.max(0, Number(options.durationMs) || (list.length ? list[list.length - 1].t : 0));
    const avg = distance >= 50 ? paceFromMs(durationMs, distance) : null;
    const splits = computeSplits(list);
    const completedSplits = splits.filter((s) => !s.partial && s.pace_s_per_km > 0);
    const best = completedSplits.length
      ? Math.min(...completedSplits.map((s) => s.pace_s_per_km))
      : null;
    return {
      distanceM: round(distance, 1),
      durationMs,
      averagePaceSPerKm: avg,
      currentPaceSPerKm: currentPace(list),
      bestPaceSPerKm: best,
      elevationGainM: round(elevation, 1),
      calories: caloriesFor(options.activityType || "run", durationMs),
      splits,
      gpsPointCount: list.length,
      start: list[0] || null,
      end: list[list.length - 1] || null,
    };
  }

  function buildRouteGeoJSON(points, maxPoints = 1800) {
    const list = (Array.isArray(points) ? points : [])
      .filter((p) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)));
    if (list.length < 2) return null;
    let sampled = list;
    if (list.length > maxPoints) {
      const step = (list.length - 1) / (maxPoints - 1);
      sampled = [];
      for (let i = 0; i < maxPoints; i += 1) sampled.push(list[Math.round(i * step)]);
    }
    return {
      type: "LineString",
      coordinates: sampled.map((p) => [round(p.lng, 6), round(p.lat, 6)]),
    };
  }

  function routeDistanceM(waypoints) {
    if (!Array.isArray(waypoints) || waypoints.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < waypoints.length; i += 1) total += haversineM(waypoints[i - 1], waypoints[i]);
    return total;
  }

  function waypointsToGeoJSON(waypoints) {
    if (!Array.isArray(waypoints) || waypoints.length < 2) return null;
    return {
      type: "LineString",
      coordinates: waypoints.map((p) => [round(p.lng, 6), round(p.lat, 6)]),
    };
  }

  function geoJSONToPoints(geojson) {
    const coords = geojson && Array.isArray(geojson.coordinates) ? geojson.coordinates : [];
    return coords
      .filter((c) => Array.isArray(c) && c.length >= 2)
      .map((c, i) => ({ lat: Number(c[1]), lng: Number(c[0]), seq: i, t: i * 1000 }));
  }

  function createSeededRandom(seed) {
    let a = Number(seed) || 1;
    return function next() {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
    ));
  }

  const esc = escapeHtml;

  function deepClone(value) {
    if (value == null) return value;
    try { return JSON.parse(JSON.stringify(value)); } catch (e) { return value; }
  }

  function debounce(fn, wait = 150) {
    let timer = null;
    return function debounced(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  function throttle(fn, wait = 1000) {
    let last = 0;
    let timer = null;
    return function throttled(...args) {
      const now = Date.now();
      const remaining = wait - (now - last);
      if (remaining <= 0) {
        clearTimeout(timer);
        timer = null;
        last = now;
        fn.apply(this, args);
      } else if (!timer) {
        timer = setTimeout(() => {
          last = Date.now();
          timer = null;
          fn.apply(this, args);
        }, remaining);
      }
    };
  }

  function createStorage(prefix = "jetro.runner") {
    const memory = new Map();
    function available() {
      try {
        const key = `${prefix}.__probe__`;
        localStorage.setItem(key, "1");
        localStorage.removeItem(key);
        return true;
      } catch (e) {
        return false;
      }
    }
    const durable = typeof localStorage !== "undefined" && available();
    function getRaw(key) {
      if (!durable) return memory.has(key) ? memory.get(key) : null;
      try { return localStorage.getItem(key); } catch (e) { return null; }
    }
    function setRaw(key, value) {
      if (!durable) { memory.set(key, value); return; }
      try { localStorage.setItem(key, value); } catch (e) { memory.set(key, value); }
    }
    function remove(key) {
      if (!durable) { memory.delete(key); return; }
      try { localStorage.removeItem(key); } catch (e) { memory.delete(key); }
    }
    return {
      prefix,
      available: durable,
      key: (suffix) => `${prefix}.${suffix}`,
      get(key, fallback = null) {
        const raw = getRaw(this.key(key));
        if (raw == null) return fallback;
        try { return JSON.parse(raw); } catch (e) { return fallback; }
      },
      set(key, value) {
        setRaw(this.key(key), JSON.stringify(value));
      },
      remove(key) {
        remove(this.key(key));
      },
      raw(key) {
        return getRaw(this.key(key));
      },
    };
  }

  class Emitter {
    constructor() {
      this._handlers = new Map();
    }
    on(event, handler) {
      if (typeof handler !== "function") return () => {};
      if (!this._handlers.has(event)) this._handlers.set(event, new Set());
      this._handlers.get(event).add(handler);
      return () => this.off(event, handler);
    }
    once(event, handler) {
      const off = this.on(event, (payload) => {
        off();
        handler(payload);
      });
      return off;
    }
    off(event, handler) {
      const set = this._handlers.get(event);
      if (!set) return;
      set.delete(handler);
      if (!set.size) this._handlers.delete(event);
    }
    emit(event, payload) {
      const set = this._handlers.get(event);
      if (set) {
        for (const handler of [...set]) {
          try { handler(payload); } catch (e) { console.error("[Runner emitter]", e); }
        }
      }
    }
    clear() {
      this._handlers.clear();
    }
  }

  return {
    VERSION,
    EARTH_RADIUS_M,
    STATUS,
    GPS_STATE,
    PROVIDER,
    EVENT,
    METRICS,
    clamp,
    round,
    toRad,
    haversineM,
    bearingDeg,
    uid,
    makeClientId,
    nowIso,
    todayKey,
    initials,
    formatDistance,
    formatDistanceLabel,
    formatDuration,
    formatPace,
    formatElevation,
    formatDateTime,
    formatDate,
    formatClock,
    relativeTime,
    formatCount,
    sourceLabel,
    sourceClass,
    activityTypeLabel,
    sessionTitle,
    metricUnit,
    metricLabel,
    formatMetricValue,
    caloriesFor,
    paceFromMs,
    normalizePoint,
    acceptedSegment,
    currentPace,
    computeSplits,
    summarizePoints,
    buildRouteGeoJSON,
    routeDistanceM,
    waypointsToGeoJSON,
    geoJSONToPoints,
    createSeededRandom,
    escapeHtml,
    esc,
    deepClone,
    debounce,
    throttle,
    createStorage,
    Emitter,
  };
});
