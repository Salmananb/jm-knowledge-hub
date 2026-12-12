/* Public shared-activity page: fetch by token, render map, animate replay. */
(function () {
  "use strict";

  const Core = window.JetroRunnerCore;
  const API = window.RunnerAPI;
  const MapLib = window.RunnerMap;
  const $ = (selector) => document.querySelector(selector);
  const esc = Core.esc;

  const state = {
    data: null,
    map: null,
    points: [],
    cumulative: [],
    totalMs: 0,
    durationMs: 0,
    position: 0,
    playing: false,
    speed: 1,
    raf: null,
    lastFrame: 0,
    token: "",
  };

  function toast(message, tone = "") {
    const node = $("#rsToast");
    if (!node) return;
    node.textContent = message;
    node.className = `rs-toast show${tone ? ` is-${tone}` : ""}`;
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => node.classList.remove("show"), 2800);
  }

  function showError(message) {
    $("#rsLoading").hidden = true;
    $("#rsContent").hidden = true;
    const error = $("#rsError");
    error.hidden = false;
    $("#rsErrorText").textContent = message || "Link publik tidak valid atau sudah dinonaktifkan pemiliknya.";
    document.title = "Link tidak valid · Jetro Runner";
  }

  async function boot() {
    const params = new URLSearchParams(location.search);
    state.token = (params.get("t") || "").trim();
    if (!state.token) {
      showError("Link tidak memiliki token aktivitas.");
      return;
    }
    if (!API.configured) {
      showError(API.envError() || "Konfigurasi environment belum tersedia.");
      return;
    }
    try {
      const result = await API.activities.publicActivity(state.token);
      if (!result || !result.found) {
        showError("Link publik tidak valid atau sudah dinonaktifkan pemiliknya.");
        return;
      }
      render(result);
    } catch (error) {
      showError(error.message || "Gagal membuka aktivitas.");
    }
  }

  function setText(selector, value) {
    const node = $(selector);
    if (node) node.textContent = value == null ? "" : String(value);
  }

  function render(result) {
    const activity = result.activity || {};
    state.data = result;
    const author = activity.author?.name || "Anggota Jetro";
    const typeLabel = Core.activityTypeLabel(activity.activity_type);
    document.title = `${activity.title || typeLabel} · Jetro Runner`;
    const desc = `${author} · ${Core.formatDate(activity.started_at)} · ${Core.formatDistance(activity.distance_m)} km. Lihat rute dan replay di Jetro Runner.`;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute("content", desc);

    setText("#rsTitle", activity.title || typeLabel);
    setText("#rsMeta", `${author} · ${Core.formatDateTime(activity.started_at)}`);
    setText("#rsKicker", "AKTIVITAS DIBAGIKAN");
    setText("#rsDistance", Core.formatDistance(activity.distance_m));
    setText("#rsType", typeLabel);
    setText("#rsDuration", Core.formatDuration(activity.duration_s));
    setText("#rsPace", Core.formatPace(activity.avg_pace_s_per_km));
    setText("#rsBestPace", Core.formatPace(activity.best_pace_s_per_km));
    setText("#rsElevation", Core.formatElevation(activity.elevation_gain_m || 0));
    setText("#rsCalories", `${activity.calories || 0} kkal`);
    setText("#rsPoints", `${activity.gps_point_count || (result.replay || []).length} titik`);
    const caption = $("#rsCaption");
    if (activity.caption) {
      caption.hidden = false;
      caption.textContent = activity.caption;
    }

    $("#rsLoading").hidden = true;
    $("#rsContent").hidden = false;

    // splits
    const splitsNode = $("#rsSplits");
    const splits = Array.isArray(activity.splits) ? activity.splits : [];
    if (!splits.length) {
      splitsNode.innerHTML = `<p class="rs-small rs-muted">Split belum tersedia untuk aktivitas ini.</p>`;
    } else {
      const maxPace = Math.max(1, ...splits.map((s) => Number(s.pace_s_per_km) || 0));
      splitsNode.innerHTML = splits.map((s) => {
        const pace = Number(s.pace_s_per_km) || 0;
        const width = Math.max(8, Math.round((pace / maxPace) * 100));
        return `<div class="rs-split">
          <span>${s.partial ? "AKHIR" : `KM ${esc(s.km)}`}</span>
          <div class="rs-split-bar"><i style="width:${width}%"></i></div>
          <b>${esc(Core.formatPace(pace))}</b>
          <small>${esc(Core.formatDuration(s.duration_s || 0))}</small>
        </div>`;
      }).join("");
    }

    // replay source
    let points = Array.isArray(result.replay) ? result.replay.map((p) => ({
      lat: Number(p.lat),
      lng: Number(p.lng),
      t: Number(p.t) || 0,
    })).filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)) : [];
    if (points.length < 2 && activity.route_geojson) {
      points = Core.geoJSONToPoints(activity.route_geojson).map((p) => ({ lat: p.lat, lng: p.lng, t: 0 }));
    }
    state.points = points;
    const durationMs = Math.max(1000, Number(activity.duration_s || 0) * 1000);
    const lastT = points.length ? Number(points[points.length - 1].t) || 0 : 0;
    const validTimes = lastT > 0 && points.every((p, i) => i === 0 || p.t >= points[i - 1].t);
    state.durationMs = validTimes ? lastT : durationMs;
    state.totalMs = state.durationMs;
    points.forEach((p, i) => {
      if (!validTimes) p.t = points.length > 1 ? Math.round((i * durationMs) / (points.length - 1)) : 0;
    });
    state.cumulative = [0];
    for (let i = 1; i < points.length; i += 1) {
      state.cumulative.push(state.cumulative[i - 1] + Core.haversineM(points[i - 1], points[i]));
    }

    const mapNode = $("#rsMap");
    if (points.length >= 2) {
      state.map = new MapLib.RunnerMap(mapNode, {
        center: { lat: points[0].lat, lng: points[0].lng },
        zoom: 14,
        interactive: true,
      });
      state.map.setRoute(points, { fit: true });
      state.map.setReplayMarker(points[0]);
      setupReplay();
    } else {
      mapNode.innerHTML = `<div class="rs-loading"><p>Rute tidak tersedia untuk aktivitas ini.</p></div>`;
      $("#rsReplayToggle").disabled = true;
      $("#rsReplayRange").disabled = true;
    }

    setupShare();
  }

  function pointAt(ms) {
    const points = state.points;
    if (!points.length) return null;
    if (points.length === 1) return { point: points[0], distance: 0, pace: null };
    let index = 0;
    while (index < points.length - 2 && points[index + 1].t <= ms) index += 1;
    const a = points[index];
    const b = points[index + 1];
    const span = Math.max(1, b.t - a.t);
    const ratio = Math.max(0, Math.min(1, (ms - a.t) / span));
    const segDistance = Math.max(0, state.cumulative[index + 1] - state.cumulative[index]);
    const distance = state.cumulative[index] + segDistance * ratio;
    const pace = segDistance > 5 ? (span / segDistance) : null;
    return {
      point: {
        lat: a.lat + (b.lat - a.lat) * ratio,
        lng: a.lng + (b.lng - a.lng) * ratio,
      },
      distance,
      pace,
    };
  }

  function updateReplay(ms) {
    state.position = Math.max(0, Math.min(state.totalMs, ms));
    const pos = pointAt(state.position);
    if (pos) {
      if (state.map) state.map.setReplayMarker(pos.point);
      setText("#rsReplayDistance", Core.formatDistanceLabel(pos.distance, "km"));
      setText("#rsReplayPace", `${Core.formatPace(pos.pace)}/km`);
    }
    setText("#rsReplayTime", Core.formatDuration(state.position / 1000));
    const range = $("#rsReplayRange");
    if (range && document.activeElement !== range) {
      range.value = state.totalMs > 0 ? Math.round((state.position / state.totalMs) * 1000) : 0;
    }
  }

  function play() {
    if (!state.points.length) return;
    if (state.position >= state.totalMs) state.position = 0;
    state.playing = true;
    state.lastFrame = 0;
    setText("#rsReplayToggle", "⏸");
    $("#rsReplayToggle").setAttribute("aria-label", "Jeda replay");
    const frame = (now) => {
      if (!state.playing) return;
      if (!state.lastFrame) state.lastFrame = now;
      const delta = Math.max(0, now - state.lastFrame) * state.speed;
      state.lastFrame = now;
      updateReplay(state.position + delta);
      if (state.position >= state.totalMs) {
        pause();
        return;
      }
      state.raf = requestAnimationFrame(frame);
    };
    state.raf = requestAnimationFrame(frame);
  }

  function pause() {
    state.playing = false;
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = null;
    setText("#rsReplayToggle", "▶");
    $("#rsReplayToggle").setAttribute("aria-label", "Putar replay");
  }

  function setupReplay() {
    const button = $("#rsReplayToggle");
    const range = $("#rsReplayRange");
    button.addEventListener("click", () => {
      if (state.playing) pause();
      else play();
    });
    range.addEventListener("input", () => {
      pause();
      updateReplay((Number(range.value) / 1000) * state.totalMs);
    });
    document.querySelectorAll("[data-speed]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.speed = Number(btn.dataset.speed) || 1;
        document.querySelectorAll("[data-speed]").forEach((b) => b.classList.toggle("is-active", b === btn));
      });
    });
    updateReplay(0);
  }

  function setupShare() {
    const url = location.href;
    const note = $("#rsShareNote");
    if (note) {
      note.textContent = navigator.share
        ? "Tombol Bagikan membuka share sheet perangkat; pilih Instagram, WhatsApp, atau aplikasi lain."
        : "Share sheet tidak tersedia di browser ini. Salin link untuk membagikannya.";
    }
    $("#rsCopy")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(url);
        toast("Link disalin.");
      } catch (e) {
        const input = document.createElement("input");
        input.value = url;
        document.body.appendChild(input);
        input.select();
        try { document.execCommand("copy"); toast("Link disalin."); }
        catch (err) { toast("Salin manual: " + url, "warn"); }
        input.remove();
      }
    });
    $("#rsShare")?.addEventListener("click", async () => {
      const activity = state.data?.activity;
      const nativeShare = window.JetroNativeShare;
      if (nativeShare && typeof nativeShare.shareUrl === "function") {
        try {
          const result = await nativeShare.shareUrl({
            url,
            title: `${activity?.title || "Jetro Runner"} · Jetro Runner`,
            text: "Lihat rute dan replay lari ini di Jetro Runner.",
          });
          if (result !== false) return;
        } catch (error) { /* fall through */ }
      }
      if (navigator.share) {
        try {
          await navigator.share({
            title: `${activity?.title || "Jetro Runner"} · Jetro Runner`,
            text: "Lihat rute dan replay lari ini di Jetro Runner.",
            url,
          });
          return;
        } catch (error) {
          if (error && error.name === "AbortError") return;
        }
      }
      try {
        await navigator.clipboard.writeText(url);
        toast("Link disalin. Tempel di aplikasi sosial favoritmu.");
      } catch (e) {
        toast("Salin manual: " + url, "warn");
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
