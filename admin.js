(function () {
  "use strict";

  const ENV_CFG = window.__JM_ENV__ || {};
  const APP_ENV = ENV_CFG.env === "production" ? "production" : (ENV_CFG.env === "local" ? "local" : "");
  const SB_URL = String(ENV_CFG.supabaseUrl || "").replace(/\/+$/, "");
  const SB_KEY = String(ENV_CFG.supabaseKey || "");
  const AUTH_KEY = "jmhub.auth";
  const TAB_KEY = "jmhub.admin.tab";
  const TABS = ["overview", "users", "points", "changes", "analytics", "data", "apps"];
  const USERS_LIVE_MS = 5000;
  const DASHBOARD_POLL_MS = 15000;
  const POINTS_LIVE_MS = 10000;
  const GAMES = [
    { key: "bingo_perkenalan", name: "Bingo Perkenalan" },
  ];

  function isLocalHostUrl(url) {
    try {
      const u = new URL(String(url || ""), location.origin);
      return (u.protocol === "http:" || u.protocol === "https:") && ["127.0.0.1", "localhost", "::1"].includes(u.hostname.toLowerCase());
    } catch (e) { return false; }
  }
  function envError() {
    if (!APP_ENV || !SB_URL || !SB_KEY) {
      return "Konfigurasi environment belum dibuat. Jalankan `python build.py` terlebih dahulu.";
    }
    if (APP_ENV === "local" && (!isLocalHostUrl(SB_URL) || SB_URL.toLowerCase().includes("supabase.co"))) {
      return "Pelanggaran isolasi environment: mode LOCAL tidak boleh terhubung ke URL produksi.";
    }
    if (APP_ENV === "production" && (isLocalHostUrl(SB_URL) || SB_KEY.toLowerCase().includes("local-dev"))) {
      return "Pelanggaran isolasi environment: mode PRODUCTION tidak boleh memakai konfigurasi local/mock.";
    }
    return "";
  }

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const roleLabel = (r) => r === "owner" ? "Owner" : r === "admin" ? "Admin" : r === "maintainer" ? "Maintainer" : r === "viewer" ? "Viewer" : (r || "-");
  const ALL_ROLES = ["owner", "admin", "maintainer", "viewer"];
  const APPS = [
    { key: "knowledge_hub", name: "Jetro Knowledge Hub", desc: "Materi, learning path, quiz, dan sertifikat." },
    { key: "jetro_hub", name: "Jetro Hub", desc: "Pengenalan angkatan, struktur, dan games." },
    { key: "admin_app", name: "Admin", desc: "Akun, role, analitik, dan audit. Selalu tersedia untuk owner/admin.", locked: true }
  ];
  function defaultFlag(key) {
    if (key === "knowledge_hub") return { enabled: true, wip: false, roles: ALL_ROLES };
    if (key === "jetro_hub") return { enabled: true, wip: true, roles: ["owner", "admin"] };
    return { enabled: true, wip: false, roles: ["owner", "admin"] };
  }
  const statusChip = (s) => s === "approved" ? '<span class="chip ok">Disetujui</span>' : s === "rejected" ? '<span class="chip danger">Ditolak</span>' : '<span class="chip warn">Menunggu</span>';
  const fmt = (iso) => { try { return new Date(iso).toLocaleString("id-ID"); } catch (e) { return "-"; } };
  const n = (v) => Number(v || 0).toLocaleString("id-ID");

  const state = {
    sess: null, profile: null,
    stats: null, dashboard: null, live: [], recent: [], users: [], hub: null, hubUpdated: null, flags: null,
    gameKey: "bingo_perkenalan", gameScores: [], gameUpdated: null, pointsFilter: "", pointsTarget: null,
    tab: "overview", loading: true
  };

  let usersTimer = 0;
  let usersBusy = false;
  let usersSig = "";
  let usersUpdated = null;
  let overviewTimer = 0;
  let overviewBusy = false;
  let dashboardSig = "";
  let liveSig = "";
  let overviewUpdated = null;
  let pointsTimer = 0;
  let pointsBusy = false;
  let pointsSig = "";

  function deviceLabel(ua) {
    ua = ua || "";
    const b = /Edg(e)?\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
    const o = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "?";
    return b + " · " + o;
  }

  function readAuth() {
    try { return JSON.parse(localStorage.getItem(AUTH_KEY) || "null"); } catch (e) { return null; }
  }
  function saveAuth(sess) {
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(sess)); } catch (e) {}
  }
  function clearAuth() {
    try { localStorage.removeItem(AUTH_KEY); } catch (e) {}
  }

  function validTab(tab) {
    return TABS.includes(tab) ? tab : "";
  }
  function tabFromHash() {
    const raw = String(location.hash || "").replace(/^#\/?/, "").trim().toLowerCase();
    return validTab(raw);
  }
  function preferredTab() {
    const fromHash = tabFromHash();
    if (fromHash) return fromHash;
    try {
      const saved = validTab(localStorage.getItem(TAB_KEY) || "");
      if (saved) return saved;
    } catch (e) {}
    return "overview";
  }
  function persistTab(tab) {
    try { localStorage.setItem(TAB_KEY, tab); } catch (e) {}
    const hash = "#" + tab;
    if (location.hash !== hash) {
      try { history.replaceState(null, "", hash); }
      catch (e) { location.hash = tab; }
    }
  }

  function api(path, opts = {}, token) {
    const err = envError();
    if (err) return Promise.reject(new Error(err));
    const headers = { apikey: SB_KEY, ...(opts.headers || {}) };
    if (opts.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    return fetch(SB_URL + path, { ...opts, headers });
  }

  async function refreshSession(sess) {
    if (!sess || !sess.refresh_token) return false;
    const r = await api("/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      body: JSON.stringify({ refresh_token: sess.refresh_token })
    });
    if (!r.ok) return false;
    const j = await r.json();
    sess.access_token = j.access_token;
    sess.refresh_token = j.refresh_token || sess.refresh_token;
    sess.expires_at = Date.now() + (Number(j.expires_in) || 3600) * 1000;
    saveAuth(sess);
    return true;
  }

  async function ensureSession(sess) {
    if (!sess || !sess.access_token) return false;
    let r = await api("/auth/v1/user", {}, sess.access_token);
    if (r.status === 401 && await refreshSession(sess)) {
      r = await api("/auth/v1/user", {}, sess.access_token);
    }
    if (!r.ok) return false;
    const user = await r.json();
    sess.uid = user.id || sess.uid;
    sess.email = user.email || sess.email;
    saveAuth(sess);
    return true;
  }

  async function authFetch(path, opts = {}) {
    let r = await api(path, opts, state.sess.access_token);
    if (r.status === 401 && await refreshSession(state.sess)) {
      r = await api(path, opts, state.sess.access_token);
    }
    return r;
  }

  async function rpc(name, payload) {
    const r = await authFetch("/rest/v1/rpc/" + name, {
      method: "POST",
      body: JSON.stringify(payload || {})
    });
    if (!r.ok) throw new Error((await r.text()) || ("RPC " + name + " gagal (" + r.status + ")"));
    return r.json();
  }

  async function loadProfile(sess) {
    const r = await api("/rest/v1/profiles?id=eq." + encodeURIComponent(sess.uid) + "&select=email,role,display_name,nickname,bidang,status,active", {}, sess.access_token);
    if (r.status === 401 && await refreshSession(sess)) {
      return loadProfile(sess);
    }
    if (!r.ok) return null;
    const rows = await r.json();
    return rows[0] || null;
  }

  function showLogin(msg) {
    document.body.classList.add("locked");
    document.body.classList.remove("ready");
    $("#loginCard").hidden = false;
    $("#deniedCard").hidden = true;
    const m = $("#loginMsg"); if (m) m.textContent = msg || "";
    setTimeout(() => $("#loginEmail")?.focus(), 50);
  }

  function showDenied(msg) {
    document.body.classList.add("locked");
    document.body.classList.remove("ready");
    $("#loginCard").hidden = true;
    $("#deniedCard").hidden = false;
    const t = $("#deniedTitle"), p = $("#deniedText");
    if (t) t.textContent = "Akses admin";
    if (p) p.textContent = msg || "Halaman ini hanya untuk owner/admin.";
  }

  function showApp() {
    document.body.classList.remove("locked");
    document.body.classList.add("ready");
    const p = state.profile;
    $("#whoName").textContent = p.display_name || p.nickname || p.email || "-";
    $("#whoRole").textContent = roleLabel(p.role) + " · " + (p.email || "");
  }

  async function login(email, password) {
    const r = await api("/auth/v1/token?grant_type=password", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error_description || j.msg || "Email atau password salah.");
    const sess = {
      access_token: j.access_token,
      refresh_token: j.refresh_token || "",
      expires_at: Date.now() + (Number(j.expires_in) || 3600) * 1000,
      started_at: Date.now(),
      email: email,
      uid: j.user?.id || ""
    };
    saveAuth(sess);
    return sess;
  }

  function logout() {
    clearAuth();
    location.href = "index.html?apps=1";
  }

  async function boot() {
    const badge = $("#envBadge");
    if (badge) badge.hidden = APP_ENV !== "local";
    const cfgErr = envError();
    if (cfgErr) { showLogin(cfgErr); return; }
    const sess = readAuth();
    if (!sess) { showLogin(""); return; }
    if (!await ensureSession(sess)) { showLogin("Sesi berakhir. Masuk lagi."); return; }
    const profile = await loadProfile(sess);
    if (!profile || profile.status !== "approved" || profile.active === false) {
      showDenied("Akun ini belum disetujui atau sedang dinonaktifkan.");
      return;
    }
    if (!["owner", "admin"].includes(profile.role)) {
      showDenied("Halaman ini hanya untuk owner/admin. Role kamu: " + roleLabel(profile.role) + ".");
      return;
    }
    state.sess = sess;
    state.profile = profile;
    state.tab = preferredTab();
    const flags = await rpc("get_app_flags", {}).catch(() => ({}));
    const adminFlag = flags.admin_app || { enabled: true, roles: ["owner", "admin"] };
    if (!Array.isArray(adminFlag.roles) || !adminFlag.roles.includes(profile.role)) {
      showDenied("Admin app dibatasi untuk: " + (adminFlag.roles || []).map(roleLabel).join(", ") + ".");
      return;
    }
    state.flags = flags;
    showApp();
    await loadAll();
    renderAll();
  }

  async function loadAll() {
    state.loading = true;
    try {
      const [stats, dashboard, live, recent, users, flags, hubRes, gameScores] = await Promise.all([
        rpc("get_hub_stats", {}).catch(() => null),
        rpc("admin_get_dashboard", {}).catch(() => null),
        rpc("get_hub_live_users", {}).catch(() => []),
        rpc("get_hub_recent_users", {}).catch(() => []),
        rpc("admin_list_users", {}).catch(() => []),
        rpc("get_app_flags", {}).catch(() => null),
        authFetch("/rest/v1/hub_state?id=eq.main&select=data,updated_at").catch(() => null),
        rpc("admin_list_game_scores", { p_game_key: state.gameKey }).catch(() => [])
      ]);
      state.stats = stats;
      state.dashboard = dashboard || null;
      state.live = Array.isArray(live) ? live : [];
      state.recent = Array.isArray(recent) ? recent : [];
      state.users = Array.isArray(users) ? users : [];
      state.gameScores = Array.isArray(gameScores) ? gameScores : [];
      usersSig = JSON.stringify(state.users);
      usersUpdated = new Date();
      dashboardSig = JSON.stringify(state.dashboard);
      liveSig = JSON.stringify(state.live);
      overviewUpdated = new Date();
      pointsSig = JSON.stringify(state.gameScores);
      state.gameUpdated = new Date();
      state.flags = flags || {};
      if (hubRes && hubRes.ok) {
        const rows = await hubRes.json();
        state.hub = rows[0]?.data || null;
        state.hubUpdated = rows[0]?.updated_at || null;
      }
    } finally {
      state.loading = false;
    }
  }

  function renderAll() {
    renderOverview();
    renderUsers();
    renderPoints();
    renderChanges();
    renderAnalytics();
    renderData();
    renderApps();
    switchTab(state.tab, false);
  }

  function switchTab(tab, render = true) {
    if (!validTab(tab)) tab = "overview";
    state.tab = tab;
    persistTab(tab);
    $$("#adminNav button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    $$(".tab-panel").forEach((p) => { p.hidden = p.id !== "tab-" + tab; });
    const titles = { overview: "Ringkasan", users: "Pengguna", points: "Poin Game", changes: "Modul berubah", analytics: "Analitik", data: "Data", apps: "Apps" };
    $("#pageTitle").textContent = titles[tab] || "Admin";
    if (render) renderAll();
    if (tab === "overview") startOverviewLive(); else stopOverviewLive();
    if (tab === "users") startUsersLive(); else stopUsersLive();
    if (tab === "points") startPointsLive(); else stopPointsLive();
  }

  function notice(msg, kind) {
    const el = $("#notice");
    if (!el) return;
    el.hidden = !msg;
    el.textContent = msg || "";
    el.style.background = kind === "ok" ? "var(--ok-soft)" : kind === "danger" ? "var(--danger-soft)" : "";
  }

  function localDayKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function lastDays(count) {
    const out = [];
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      out.push(localDayKey(d));
    }
    return out;
  }

  function pct(part, total) {
    const p = Number(part) || 0;
    const t = Number(total) || 0;
    return t > 0 ? Math.round((p / t) * 100) : 0;
  }

  function sumBy(list, key) {
    return (list || []).reduce((total, item) => total + (Number(item[key]) || 0), 0);
  }

  function barRows(items, total) {
    return `<div class="bar-list">${items.map((it) => `
      <div class="bar-row">
        <span class="bar-label">${esc(it.label)}</span>
        <span class="track"><span class="fill ${it.cls || ""}" style="width:${pct(it.value, total)}%"></span></span>
        <span class="val">${n(it.value)}</span>
      </div>`).join("")}</div>`;
  }

  function listRows(items) {
    if (!items || !items.length) return '<p class="empty">Belum ada data.</p>';
    return `<div class="list-rows">${items.map((it) => `
      <div class="list-row"><span>${esc(it.label)}</span><span class="count">${n(it.count)}</span></div>`).join("")}</div>`;
  }

  function trafficChart(daily) {
    const max = Math.max(1, ...daily.map((d) => Math.max(Number(d.visits) || 0, Number(d.visitors) || 0)));
    return `<div class="chart">${daily.map((d) => {
      const label = new Date(d.date + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });
      const v = Number(d.visits) || 0;
      const u = Number(d.visitors) || 0;
      return `<div class="col" title="${esc(d.date)} · ${n(v)} kunjungan · ${n(u)} pengunjung unik">
        <div class="bars">
          <span class="bar" style="height:${Math.max(2, Math.round((v / max) * 100))}%"></span>
          <span class="bar alt" style="height:${Math.max(2, Math.round((u / max) * 100))}%"></span>
        </div>
        <span class="day">${esc(label)}</span>
      </div>`;
    }).join("")}</div>`;
  }

  function signupChart(signups) {
    const max = Math.max(1, ...signups.map((d) => Number(d.count) || 0));
    return `<div class="chart">${signups.map((d) => {
      const label = new Date(d.date + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });
      const count = Number(d.count) || 0;
      return `<div class="col" title="${esc(d.date)} · ${n(count)} akun baru">
        <div class="bars"><span class="bar alt" style="height:${Math.max(2, Math.round((count / max) * 100))}%"></span></div>
        <span class="day">${esc(label)}</span>
      </div>`;
    }).join("")}</div>`;
  }

  function fallbackSignups(users) {
    const counts = {};
    for (const u of users) {
      const key = String(u.created_at || "").slice(0, 10);
      if (key) counts[key] = (counts[key] || 0) + 1;
    }
    return lastDays(14).map((date) => ({ date, count: counts[date] || 0 }));
  }

  function fallbackDaily(recent) {
    const counts = {};
    for (const v of recent || []) {
      const key = String(v.created_at || "").slice(0, 10);
      if (key) counts[key] = (counts[key] || 0) + 1;
    }
    return lastDays(14).map((date) => ({ date, visits: counts[date] || 0, visitors: 0 }));
  }

  function fallbackBreakdown(recent, keyFn) {
    const counts = {};
    for (const row of recent || []) {
      const key = keyFn(row) || "?";
      counts[key] = (counts[key] || 0) + 1;
    }
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([label, count]) => ({ label, count }));
  }

  function updateDashStamp() {
    const el = $("#dashUpdatedAt");
    if (el && overviewUpdated) el.textContent = overviewUpdated.toLocaleTimeString("id-ID");
  }

  function renderOverview() {
    const d = state.dashboard || {};
    const users = state.users || [];
    const stats = state.stats || {};
    const live = state.live || [];

    const userStats = d.users || {
      total: users.length,
      approved: users.filter((u) => u.status === "approved").length,
      pending: users.filter((u) => u.status === "pending").length,
      rejected: users.filter((u) => u.status === "rejected").length,
      active: users.filter((u) => u.active).length,
      inactive: users.filter((u) => !u.active).length,
      new_7d: users.filter((u) => Date.now() - new Date(u.created_at || 0).getTime() < 7 * 86400000).length,
      new_30d: users.filter((u) => Date.now() - new Date(u.created_at || 0).getTime() < 30 * 86400000).length,
    };
    const roles = d.roles || users.reduce((acc, u) => {
      acc[u.role] = (acc[u.role] || 0) + 1;
      return acc;
    }, {});
    const traffic = { ...stats, ...(d.traffic || {}) };
    const daily = Array.isArray(d.daily) && d.daily.length ? d.daily : fallbackDaily(state.recent);
    const signups = Array.isArray(d.signups) && d.signups.length ? d.signups : fallbackSignups(users);
    const devices = Array.isArray(d.devices) && d.devices.length ? d.devices : fallbackBreakdown(state.recent, (r) => deviceLabel(r.ua));
    const pages = Array.isArray(d.pages) && d.pages.length ? d.pages : fallbackBreakdown(state.recent, (r) => r.path || "(tidak diketahui)");
    const recentUsers = [...users].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))).slice(0, 6);
    const hub = state.hub || {};
    const sessions = Array.isArray(hub.sessions) ? hub.sessions : [];
    const topicCount = sessions.reduce((count, s) => count + 1 + (Array.isArray(s.children) ? s.children.length : 0), 0);
    const new14 = sumBy(signups, "count");
    const visits14 = sumBy(daily, "visits");

    const kpis = [
      { label: "Total pengguna", value: userStats.total, sub: `${n(userStats.approved)} disetujui · ${n(userStats.pending)} menunggu · ${n(userStats.rejected)} ditolak`, accent: true },
      { label: "Pengguna aktif", value: userStats.active, sub: `${n(userStats.inactive)} nonaktif · ${n(userStats.new_7d)} baru 7 hari` },
      { label: "Online sekarang", value: traffic.active_now, sub: "presence 2 menit terakhir", badge: '<span class="chip ok">live</span>' },
      { label: "Menunggu persetujuan", value: userStats.pending, sub: "perlu ditinjau admin", badge: userStats.pending > 0 ? '<span class="chip warn">pending</span>' : "" },
      { label: "Kunjungan 24 jam", value: traffic.visits_24h, sub: `${n(traffic.visits_7d)} dalam 7 hari` },
      { label: "Total kunjungan", value: traffic.total_visits, sub: `${n(traffic.visits_30d)} dalam 30 hari` },
      { label: "Pengunjung unik", value: traffic.unique_visitors, sub: "sepanjang waktu" },
      { label: "IP unik", value: traffic.unique_ips, sub: "alamat IP tercatat" },
    ];

    const appStatus = APPS.map((app) => {
      const f = { ...defaultFlag(app.key), ...(state.flags?.[app.key] || {}) };
      const label = f.enabled === false ? "off" : f.wip ? "WIP" : "aktif";
      const cls = f.enabled === false ? "danger" : f.wip ? "warn" : "ok";
      return `<span class="chip ${cls}">${esc(app.name)}: ${label}</span>`;
    }).join("");

    $("#tab-overview").innerHTML = `
      <div class="dash-toolbar">
        <div class="meta">Diperbarui <b id="dashUpdatedAt">${overviewUpdated ? overviewUpdated.toLocaleTimeString("id-ID") : "-"}</b> · otomatis tiap ${DASHBOARD_POLL_MS / 1000} detik</div>
        <div class="actions">
          <button class="btn ghost sm" type="button" data-act="refresh">Refresh data</button>
          <button class="btn ghost sm" type="button" data-tab="users">Kelola pengguna</button>
          <a class="btn ghost sm" href="index.html">Buka Knowledge Hub</a>
        </div>
      </div>

      <div class="kpi-grid">
        ${kpis.map((kpi) => `<article class="card stat kpi ${kpi.accent ? "accent" : ""}">
          <div class="top"><span class="label">${esc(kpi.label)}</span>${kpi.badge || ""}</div>
          <div class="n">${n(kpi.value)}</div>
          <div class="sub">${esc(kpi.sub)}</div>
        </article>`).join("")}
      </div>

      <div class="dash-grid wide-left">
        <article class="card">
          <h2>Kunjungan 14 hari</h2>
          ${trafficChart(daily)}
          <div class="chart-legend"><span><i class="legend-navy"></i>Kunjungan</span><span><i class="legend-yellow"></i>Pengunjung unik</span></div>
          <p class="dash-note">Total ${n(visits14)} kunjungan dalam 14 hari terakhir.</p>
        </article>
        <article class="card">
          <h2>Status akun</h2>
          ${barRows([
            { label: "Disetujui", value: userStats.approved, cls: "ok" },
            { label: "Menunggu", value: userStats.pending, cls: "warn" },
            { label: "Ditolak", value: userStats.rejected, cls: "danger" },
            { label: "Nonaktif", value: userStats.inactive, cls: "danger" },
          ], userStats.total)}
          <p class="dash-note">${n(userStats.total)} akun terdaftar · ${n(userStats.active)} aktif.</p>
        </article>
      </div>

      <div class="dash-grid">
        <article class="card">
          <h2>Pendaftaran pengguna</h2>
          ${signupChart(signups)}
          <p class="dash-note">${n(new14)} akun baru dalam 14 hari terakhir.</p>
        </article>
        <article class="card">
          <h2>Role pengguna</h2>
          ${barRows(["owner", "admin", "maintainer", "viewer"].map((role) => ({
            label: roleLabel(role),
            value: roles[role] || 0,
          })), userStats.total)}
          <p class="dash-note">Hanya owner yang dapat mengangkat admin/owner lain.</p>
        </article>
      </div>

      <div class="dash-grid">
        <article class="card"><h2>Perangkat</h2>${listRows(devices)}</article>
        <article class="card"><h2>Halaman teratas</h2>${listRows(pages)}</article>
      </div>

      <div class="dash-grid">
        <article class="card">
          <h2>Aktif sekarang <span class="chip ok">live</span></h2>
          ${live.length ? `<div class="table-wrap" style="box-shadow:none"><table><thead><tr><th>Nama</th><th>Role</th><th>Halaman</th><th>Terakhir</th></tr></thead><tbody>
            ${live.slice(0, 8).map((u) => `<tr><td><b>${esc(u.display_name || u.email || "-")}</b>${u.nickname ? `<div class="small muted">${esc(u.nickname)}</div>` : ""}</td><td>${esc(roleLabel(u.role))}</td><td class="mono">${esc(u.path || "-")}</td><td>${fmt(u.last_seen)}</td></tr>`).join("")}
          </tbody></table></div>` : '<p class="empty">Tidak ada pengguna aktif dalam 2 menit terakhir.</p>'}
        </article>
        <article class="card">
          <h2>Pendaftar terbaru</h2>
          ${recentUsers.length ? `<div class="table-wrap" style="box-shadow:none"><table><thead><tr><th>Nama / email</th><th>Role</th><th>Status</th><th>Bergabung</th></tr></thead><tbody>
            ${recentUsers.map((u) => `<tr><td><b>${esc(u.display_name || u.email || "-")}</b><div class="small muted">${esc(u.email || "")}</div></td><td>${esc(roleLabel(u.role))}</td><td>${statusChip(u.status)}</td><td>${u.created_at ? fmt(u.created_at) : "-"}</td></tr>`).join("")}
          </tbody></table></div>` : '<p class="empty">Belum ada pengguna.</p>'}
        </article>
      </div>

      <article class="card">
        <h2>Status sistem</h2>
        <div class="sys-grid">
          <div><span class="sys-label">Versi konten</span><b>${esc(hub?.meta?.version || "-")}</b></div>
          <div><span class="sys-label">Remote update</span><b>${state.hubUpdated ? fmt(state.hubUpdated) : "-"}</b></div>
          <div><span class="sys-label">Modul</span><b>${n(sessions.length)}</b></div>
          <div><span class="sys-label">Topik</span><b>${n(topicCount)}</b></div>
          <div><span class="sys-label">Total pengguna</span><b>${n(userStats.total)}</b></div>
          <div><span class="sys-label">Total kunjungan</span><b>${n(traffic.total_visits)}</b></div>
        </div>
        <div class="app-flags">${appStatus}</div>
      </article>`;
  }

  async function refreshOverviewLive(showError) {
    if (overviewBusy || document.hidden || !state.profile) return;
    overviewBusy = true;
    try {
      const [dashboard, live] = await Promise.all([
        rpc("admin_get_dashboard", {}).catch(() => null),
        rpc("get_hub_live_users", {}).catch(() => null),
      ]);
      const nextDashSig = JSON.stringify(dashboard || null);
      const nextLiveSig = JSON.stringify(Array.isArray(live) ? live : null);
      let changed = false;
      if (dashboard && nextDashSig !== dashboardSig) {
        state.dashboard = dashboard;
        dashboardSig = nextDashSig;
        changed = true;
      }
      if (Array.isArray(live) && nextLiveSig !== liveSig) {
        state.live = live;
        liveSig = nextLiveSig;
        changed = true;
      }
      overviewUpdated = new Date();
      if (changed) renderOverview();
      else updateDashStamp();
    } catch (e) {
      if (showError) notice("Gagal memperbarui dashboard: " + e.message, "danger");
    } finally {
      overviewBusy = false;
    }
  }

  function startOverviewLive() {
    if (overviewTimer) return;
    refreshOverviewLive();
    overviewTimer = setInterval(refreshOverviewLive, DASHBOARD_POLL_MS);
  }

  function stopOverviewLive() {
    if (!overviewTimer) return;
    clearInterval(overviewTimer);
    overviewTimer = 0;
  }

  function renderUsers() {
    const owner = state.profile?.role === "owner";
    const roleOpts = ["viewer", "maintainer", "admin", "owner"].map((r) => `<option value="${r}" ${(!owner && (r === "admin" || r === "owner")) ? "disabled" : ""}>${roleLabel(r)}</option>`).join("");
    $("#tab-users").innerHTML = `
      <div class="card"><h2>Tambah akun</h2>
        <div class="form-grid">
          <div class="field"><label for="nuName">Nama lengkap</label><input id="nuName" type="text" maxlength="120" placeholder="Nama pengguna"></div>
          <div class="field"><label for="nuEmail">Email</label><input id="nuEmail" type="email" placeholder="nama@email.com"></div>
          <div class="field"><label for="nuPass">Password sementara</label><input id="nuPass" type="password" minlength="8" placeholder="minimal 8 karakter"></div>
          <div class="field"><label for="nuRole">Role</label><select id="nuRole">${roleOpts}</select></div>
        </div>
        <div class="actions" style="margin-top:10px"><button class="btn primary" data-act="create-user">Buat akun</button><span class="small muted" style="align-self:center">Akun langsung disetujui. Tanpa email jika Confirm email OFF.</span></div>
      </div>
      <div id="usersCardHost"></div>`;
    renderUserTable();
  }

  function renderUserTable() {
    const host = $("#usersCardHost");
    if (!host) return;
    const rows = state.users || [];
    const pending = rows.filter((u) => u.status === "pending").length;
    const owner = state.profile?.role === "owner";
    host.innerHTML = `
      <div class="card"><h2>Pengguna ${pending ? `<span class="chip warn">${pending} menunggu</span>` : ""} <span class="chip ok" title="Diperbarui otomatis setiap ${USERS_LIVE_MS / 1000} detik">live</span></h2>
        <p class="small muted" id="usersLiveTime" style="margin:0 0 10px">${usersUpdated ? "Diperbarui " + usersUpdated.toLocaleTimeString("id-ID") : "Menunggu pembaruan otomatis…"}</p>
        <div class="table-wrap" style="box-shadow:none"><table><thead><tr><th>Nama / email</th><th>Role</th><th>Status</th><th>Aktif</th><th>Aksi</th></tr></thead><tbody>
        ${rows.length ? rows.map((u) => {
          const self = state.sess && state.sess.uid === u.id;
          const locked = self || (u.role === "owner" && !owner) || (u.role === "admin" && !owner);
          const sub = [u.email || "", u.nickname || "", u.bidang || ""].filter(Boolean).map(esc).join(" · ");
          const opts = ["viewer", "maintainer", "admin", "owner"].map((r) => `<option value="${r}" ${u.role === r ? "selected" : ""} ${(!owner && (r === "admin" || r === "owner")) ? "disabled" : ""}>${roleLabel(r)}</option>`).join("");
          return `<tr>
            <td><b>${esc(u.display_name || u.email || "-")}</b><div class="small muted">${sub}</div></td>
            <td>${locked ? `<b>${esc(roleLabel(u.role))}</b>` : `<select data-user-role data-uid="${esc(u.id)}">${opts}</select>`}</td>
            <td>${statusChip(u.status)}</td>
            <td>${u.active ? '<span class="chip ok">Aktif</span>' : '<span class="chip warn">Nonaktif</span>'}</td>
            <td><div class="actions">
              ${u.status === "pending" ? `<button class="btn sm primary" data-act="user-approve" data-uid="${esc(u.id)}" ${locked ? "disabled" : ""}>Setujui</button><button class="btn sm danger" data-act="user-reject" data-uid="${esc(u.id)}" ${locked ? "disabled" : ""}>Tolak</button>` : ""}
              ${u.status === "rejected" ? `<button class="btn sm" data-act="user-approve" data-uid="${esc(u.id)}" ${locked ? "disabled" : ""}>Setujui</button>` : ""}
              ${u.status === "approved" ? `<button class="btn sm ghost" data-act="user-toggle-active" data-uid="${esc(u.id)}" data-active="${u.active ? "1" : "0"}" ${locked ? "disabled" : ""}>${u.active ? "Nonaktifkan" : "Aktifkan"}</button>` : ""}
              ${u.email ? `<button class="btn sm ghost" data-act="user-reset" data-email="${esc(u.email)}">Reset password</button>` : ""}
            </div></td>
          </tr>`;
        }).join("") : '<tr><td colspan="5" class="muted">Belum ada pengguna.</td></tr>'}
        </tbody></table></div>
        <p class="small muted" style="margin:10px 0 0">Admin tidak dapat mengubah owner/admin lain. Hanya owner yang dapat memberi role admin/owner. Reset password mengirim email dari Supabase.</p>
      </div>`;
  }

  function updateUsersLiveStamp() {
    const el = $("#usersLiveTime");
    if (el && usersUpdated) el.textContent = "Diperbarui " + usersUpdated.toLocaleTimeString("id-ID");
  }

  async function refreshUsersLive() {
    if (usersBusy || document.hidden || !state.profile) return;
    const host = $("#usersCardHost");
    if (!host || host.contains(document.activeElement)) return;
    usersBusy = true;
    try {
      const users = await rpc("admin_list_users", {});
      if (!Array.isArray(users)) return;
      usersUpdated = new Date();
      const sig = JSON.stringify(users);
      if (sig !== usersSig) {
        usersSig = sig;
        state.users = users;
        renderUserTable();
      } else {
        updateUsersLiveStamp();
      }
    } catch (e) {
      // Keep the last good list; the next tick retries.
    } finally {
      usersBusy = false;
    }
  }

  function startUsersLive() {
    if (usersTimer) return;
    refreshUsersLive();
    usersTimer = setInterval(refreshUsersLive, USERS_LIVE_MS);
  }

  function stopUsersLive() {
    if (!usersTimer) return;
    clearInterval(usersTimer);
    usersTimer = 0;
  }

  function gameLabel(key) {
    const game = GAMES.find((item) => item.key === key);
    return game ? game.name : key;
  }

  function updatePointsStamp() {
    const el = $("#pointsUpdatedAt");
    if (el && state.gameUpdated) {
      el.textContent = "Diperbarui " + state.gameUpdated.toLocaleTimeString("id-ID") + " · otomatis tiap " + (POINTS_LIVE_MS / 1000) + " detik";
    }
  }

  function renderPoints() {
    const options = GAMES.map((game) => `<option value="${esc(game.key)}" ${game.key === state.gameKey ? "selected" : ""}>${esc(game.name)}</option>`).join("");
    $("#tab-points").innerHTML = `
      <div class="points-toolbar">
        <div class="left">
          <label for="gameSelect">Game</label>
          <select id="gameSelect">${options}</select>
        </div>
        <div class="left">
          <input id="pointsSearch" class="points-search" type="search" placeholder="Cari nama / email..." value="${esc(state.pointsFilter)}">
          <button class="btn ghost sm" type="button" data-act="points-refresh">Refresh</button>
          <button class="btn danger sm" type="button" data-act="points-reset-all">Reset semua</button>
        </div>
      </div>
      <div class="points-summary" id="pointsSummary"></div>
      <div class="card">
        <h2>Poin pemain <span class="chip ok" title="Diperbarui otomatis setiap ${POINTS_LIVE_MS / 1000} detik">live</span></h2>
        <p class="small muted" id="pointsUpdatedAt">${state.gameUpdated ? "Diperbarui " + state.gameUpdated.toLocaleTimeString("id-ID") : "Memuat…"}</p>
        <div class="table-wrap" style="box-shadow:none"><table>
          <thead><tr><th>Pemain</th><th>Role</th><th>Poin</th><th>Benar</th><th>Bingo</th><th>Game</th><th>Terakhir</th><th>Aksi</th></tr></thead>
          <tbody id="pointsTableBody"></tbody>
        </table></div>
      </div>`;
    renderPointsTable();
  }

  function renderPointsTable() {
    const summary = $("#pointsSummary");
    const body = $("#pointsTableBody");
    if (!summary || !body) return;
    const all = state.gameScores || [];
    const query = state.pointsFilter.trim().toLowerCase();
    const rows = query
      ? all.filter((row) => `${row.display_name || ""} ${row.email || ""}`.toLowerCase().includes(query))
      : all;
    const totalPoints = all.reduce((total, row) => total + Number(row.points || 0), 0);
    const totalCorrect = all.reduce((total, row) => total + Number(row.correct || 0), 0);
    const totalBingos = all.reduce((total, row) => total + Number(row.bingos || 0), 0);
    const players = all.filter((row) => Number(row.points || 0) > 0).length;

    summary.innerHTML = `
      <div class="card"><div class="label">Pemain dengan poin</div><div class="value">${n(players)}</div></div>
      <div class="card"><div class="label">Total poin</div><div class="value">${n(totalPoints)}</div></div>
      <div class="card"><div class="label">Jawaban benar</div><div class="value">${n(totalCorrect)}</div></div>
      <div class="card"><div class="label">Bingo</div><div class="value">${n(totalBingos)}</div></div>`;

    if (!rows.length) {
      body.innerHTML = `<tr><td colspan="8" class="muted">${query ? "Tidak ada pemain yang cocok." : "Belum ada pemain."}</td></tr>`;
      updatePointsStamp();
      return;
    }

    body.innerHTML = rows.map((row) => {
      const points = Number(row.points || 0);
      const name = row.display_name || row.email || "-";
      return `<tr>
        <td><b>${esc(name)}</b><div class="small muted">${esc(row.email || "")}</div></td>
        <td>${esc(roleLabel(row.role))}<div class="small muted" style="margin-top:3px">${statusChip(row.status)} ${row.active === false ? '<span class="chip warn">Nonaktif</span>' : ""}</div></td>
        <td><span class="points-value ${points === 0 ? "zero" : ""}">${n(points)}</span></td>
        <td>${n(row.correct)}</td>
        <td>${n(row.bingos)}</td>
        <td>${n(row.games)}</td>
        <td>${row.updated_at ? fmt(row.updated_at) : "-"}</td>
        <td><div class="actions">
          <button class="btn sm primary" type="button" data-act="points-add" data-uid="${esc(row.user_id)}" data-name="${esc(name)}">Tambah poin</button>
          <button class="btn sm ghost" type="button" data-act="points-reset" data-uid="${esc(row.user_id)}" data-name="${esc(name)}">Reset</button>
        </div></td>
      </tr>`;
    }).join("");
    updatePointsStamp();
  }

  async function loadGameScores(showError) {
    if (pointsBusy) return false;
    pointsBusy = true;
    try {
      const rows = await rpc("admin_list_game_scores", { p_game_key: state.gameKey });
      const list = Array.isArray(rows) ? rows : [];
      const signature = JSON.stringify(list);
      state.gameScores = list;
      state.gameUpdated = new Date();
      if (signature !== pointsSig) {
        pointsSig = signature;
        renderPointsTable();
      } else {
        updatePointsStamp();
      }
      return true;
    } catch (error) {
      if (showError) notice("Gagal memuat poin: " + error.message, "danger");
      return false;
    } finally {
      pointsBusy = false;
    }
  }

  function startPointsLive() {
    if (pointsTimer) return;
    loadGameScores();
    pointsTimer = setInterval(() => {
      if (!document.hidden) loadGameScores();
    }, POINTS_LIVE_MS);
  }

  function stopPointsLive() {
    if (!pointsTimer) return;
    clearInterval(pointsTimer);
    pointsTimer = 0;
  }

  function openPointsDialog(uid, name) {
    state.pointsTarget = { uid, name };
    const dialog = $("#pointsDialog");
    if (!dialog) return;
    const user = $("#pointsDialogUser");
    if (user) user.textContent = `${name} · ${gameLabel(state.gameKey)}`;
    $("#pointsAmount").value = "10";
    $("#pointsReason").value = "";
    $("#pointsDialogHint").textContent = "Nominal bebas, tanpa batas 100.000. Total tidak akan turun di bawah 0.";
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    setTimeout(() => $("#pointsAmount")?.focus(), 50);
  }

  function closePointsDialog() {
    const dialog = $("#pointsDialog");
    if (!dialog) return;
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
    state.pointsTarget = null;
  }

  async function resetGamePoints(uid, name) {
    if (!globalThis.confirm(`Reset poin ${name} ke 0?`)) return;
    try {
      const result = await rpc("admin_reset_game_points", { p_user_id: uid, p_game_key: state.gameKey });
      await loadGameScores(true);
      notice(`Poin ${name} direset dari ${n(result.before)} ke 0.`, "ok");
    } catch (error) {
      notice("Gagal mereset poin: " + error.message, "danger");
    }
  }

  async function resetAllGamePoints() {
    const label = gameLabel(state.gameKey);
    if (!globalThis.confirm(`Reset semua poin ${label}? Tindakan ini tidak bisa dibatalkan.`)) return;
    try {
      const result = await rpc("admin_reset_all_game_points", { p_game_key: state.gameKey });
      await loadGameScores(true);
      notice(`${n(result.reset)} pemain direset.`, "ok");
    } catch (error) {
      notice("Gagal mereset semua poin: " + error.message, "danger");
    }
  }

  function renderChanges() {
    const sessions = Array.isArray(state.hub?.sessions) ? state.hub.sessions : [];
    const changed = [...sessions].filter((s) => s.updatedAt).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 30);
    const topics = (s) => (s.topics || []).reduce((count, t) => count + 1 + (Array.isArray(t.children) ? t.children.length : 0), 0);
    $("#tab-changes").innerHTML = `<div class="card"><h2>Modul terbaru diubah</h2>
      <div class="table-wrap" style="box-shadow:none"><table><thead><tr><th>Modul</th><th>Diubah</th><th>Oleh</th><th>Topik</th></tr></thead><tbody>
      ${changed.length ? changed.map((s) => `<tr><td><b>${esc(s.title)}</b><div class="small muted">Day ${esc(s.day)}${s.category ? " · " + esc(s.category) : ""}</div></td><td>${fmt(s.updatedAt)}</td><td>${esc(s.updatedBy || "-")}</td><td>${topics(s)}</td></tr>`).join("") : '<tr><td colspan="4" class="muted">Belum ada modul yang diubah.</td></tr>'}
      </tbody></table></div></div>`;
  }

  function renderAnalytics() {
    const rows = state.recent || [];
    $("#tab-analytics").innerHTML = `<div class="card"><h2>Riwayat kunjungan</h2>
      <div class="table-wrap" style="box-shadow:none"><table><thead><tr><th>Waktu</th><th>Nama</th><th>Akun</th><th>Role</th><th>Halaman</th><th>Perangkat</th><th>IP</th></tr></thead><tbody>
      ${rows.length ? rows.map((r) => `<tr><td>${fmt(r.created_at)}</td><td><b>${esc(r.display_name || r.email || "-")}</b>${r.nickname ? `<div class="small muted">${esc(r.nickname)}</div>` : ""}</td><td>${esc(r.email || "-")}</td><td>${esc(roleLabel(r.role))}</td><td class="mono">${esc(r.path || "-")}</td><td>${esc(deviceLabel(r.ua))}</td><td class="mono">${esc(r.ip_masked || "-")}</td></tr>`).join("") : '<tr><td colspan="7" class="muted">Belum ada kunjungan.</td></tr>'}
      </tbody></table></div></div>`;
  }

  function renderData() {
    const hub = state.hub;
    const sessions = Array.isArray(hub?.sessions) ? hub.sessions : [];
    const size = hub ? JSON.stringify(hub).length : 0;
    $("#tab-data").innerHTML = `<div class="cards">
      <div class="card stat"><div class="n">${n(sessions.length)}</div><div class="l">Modul</div></div>
      <div class="card stat"><div class="n">${n(sessions.reduce((c, s) => c + (s.topics || []).length, 0))}</div><div class="l">Topik</div></div>
      <div class="card stat"><div class="n">${(size / 1024).toFixed(1)}</div><div class="l">KB data</div></div>
    </div>
    <div class="card"><h2>Data & backup</h2>
      <p class="small muted">Konten utama ada di Supabase dan dilindungi RLS. Ekspor hanya untuk backup; jangan simpan di tempat publik.</p>
      <div class="small muted">Versi: ${esc(hub?.meta?.version || "-")} · Dibangun: ${esc(hub?.meta?.builtAt || "-")} · Remote update: ${state.hubUpdated ? fmt(state.hubUpdated) : "-"}</div>
      <div class="actions" style="margin-top:12px"><button class="btn primary" data-act="export">Export JSON</button><button class="btn ghost" data-act="refresh">Refresh</button></div>
    </div>`;
  }

  function renderApps() {
    $("#tab-apps").innerHTML = APPS.map((app) => {
      const f = { ...defaultFlag(app.key), ...(state.flags?.[app.key] || {}) };
      const selected = Array.isArray(f.roles) ? f.roles : [];
      const roleList = app.key === "admin_app" ? ["owner", "admin"] : ALL_ROLES;
      const all = roleList.every((r) => selected.includes(r));
      return `<div class="card" data-app-card="${app.key}" style="margin-bottom:12px">
        <h2>${esc(app.name)} ${app.locked ? '<span class="chip">selalu tersedia</span>' : ""}</h2>
        <p class="small muted">${esc(app.desc)}</p>
        <label style="display:flex;align-items:center;gap:8px;padding:6px 0;font-weight:700"><input type="checkbox" data-app-enabled ${f.enabled !== false ? "checked" : ""} ${app.locked ? "disabled" : ""}> Aktif di app picker</label>
        <label style="display:flex;align-items:center;gap:8px;padding:6px 0;font-weight:700"><input type="checkbox" data-app-wip ${f.wip ? "checked" : ""}> Tandai sebagai WIP</label>
        <div style="border-top:1px solid var(--line);margin:8px 0 10px"></div>
        <label style="display:flex;align-items:center;gap:8px;font-weight:700"><input type="checkbox" data-app-all ${all ? "checked" : ""}> Semua role</label>
        <div style="display:flex;flex-wrap:wrap;gap:14px;margin:10px 0 14px">
          ${roleList.map((r) => `<label style="display:flex;align-items:center;gap:7px"><input type="checkbox" data-app-role data-role="${r}" ${selected.includes(r) || (app.key === "admin_app" && r === "owner") ? "checked" : ""} ${app.key === "admin_app" && r === "owner" ? "disabled" : ""}> ${roleLabel(r)}</label>`).join("")}
        </div>
        <div class="actions"><button class="btn primary" data-act="save-app" data-key="${app.key}">Simpan ${esc(app.name)}</button></div>
        <p class="small muted" style="margin-top:10px">Role yang dicentang adalah daftar yang boleh masuk. WIP hanya label status. Minimal satu role harus dipilih. Admin tidak bisa dimatikan.</p>
      </div>`;
    }).join("");
  }

  async function saveApp(key) {
    const card = document.querySelector('[data-app-card="' + key + '"]');
    if (!card) return;
    const locked = key === "admin_app";
    const enabled = locked ? true : !!card.querySelector("[data-app-enabled]")?.checked;
    const wip = !!card.querySelector("[data-app-wip]")?.checked;
    let roles = [...card.querySelectorAll("[data-app-role]:checked")].map((x) => x.dataset.role);
    if (card.querySelector("[data-app-all]")?.checked) roles = ALL_ROLES;
    roles = [...new Set(roles)];
    if (!roles.length) { notice("Pilih minimal satu role.", "danger"); return; }
    try {
      await rpc("set_app_flag", { p_key: key, p_value: { enabled, wip, roles } });
      notice("Pengaturan " + key + " disimpan.", "ok");
      await loadAll();
      renderAll();
    } catch (e) { notice("Gagal: " + e.message, "danger"); }
  }

  async function updateUser(uid, changes) {
    try {
      await rpc("admin_update_user", { p_user_id: uid, ...changes });
      notice("Pengguna diperbarui.", "ok");
      await loadAll();
      renderAll();
    } catch (e) { notice("Gagal: " + e.message, "danger"); }
  }

  async function sendReset(email) {
    if (!email) return;
    try {
      const r = await api("/auth/v1/recover", { method: "POST", body: JSON.stringify({ email, options: { redirect_to: location.origin + "/index.html" } }) });
      if (!r.ok) { const j = await r.json(); throw new Error(j.msg || j.error_description || "Gagal mengirim."); }
      notice("Email reset dikirim ke " + email + ".", "ok");
    } catch (e) { notice("Gagal: " + e.message, "danger"); }
  }

  async function createUser() {
    const name = $("#nuName")?.value.trim() || "";
    const email = $("#nuEmail")?.value.trim() || "";
    const pass = $("#nuPass")?.value || "";
    const role = $("#nuRole")?.value || "viewer";
    if (!name || !email) { notice("Nama dan email wajib diisi.", "danger"); return; }
    if (pass.length < 8) { notice("Password minimal 8 karakter.", "danger"); return; }
    if ((role === "admin" || role === "owner") && state.profile?.role !== "owner") { notice("Hanya owner yang dapat membuat admin/owner.", "danger"); return; }
    try {
      const r = await api("/auth/v1/signup", {
        method: "POST",
        body: JSON.stringify({ email, password: pass, data: { full_name: name } })
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.msg || j.error_description || "Gagal membuat akun.");
      const uid = j.user?.id || j.id;
      if (!uid) throw new Error("Supabase tidak mengembalikan user id. Email mungkin sudah terdaftar.");
      let lastErr = null;
      for (let i = 0; i < 4; i++) {
        try { await rpc("admin_update_user", { p_user_id: uid, p_status: "approved", p_role: role, p_active: true }); lastErr = null; break; }
        catch (e) { lastErr = e; await new Promise((res) => setTimeout(res, 350)); }
      }
      if (lastErr) throw lastErr;
      notice("Akun dibuat: " + email + ".", "ok");
      await loadAll();
      renderAll();
    } catch (e) { notice("Gagal: " + e.message, "danger"); }
  }

  function exportData() {
    if (!state.hub) { notice("Data belum dimuat.", "danger"); return; }
    const blob = new Blob([JSON.stringify(state.hub, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "jm-knowledge-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  document.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-tab]");
    if (tab) { switchTab(tab.dataset.tab); return; }
    const preset = e.target.closest("[data-points-preset]");
    if (preset) {
      const amount = $("#pointsAmount");
      if (amount) amount.value = preset.dataset.pointsPreset;
      return;
    }
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const a = b.dataset.act;
    if (a === "refresh") { loadAll().then(renderAll); return; }
    if (a === "user-approve") { updateUser(b.dataset.uid, { p_status: "approved" }); return; }
    if (a === "user-reject") { updateUser(b.dataset.uid, { p_status: "rejected" }); return; }
    if (a === "user-toggle-active") { updateUser(b.dataset.uid, { p_active: b.dataset.active !== "1" }); return; }
    if (a === "user-reset") { sendReset(b.dataset.email); return; }
    if (a === "create-user") { createUser(); return; }
    if (a === "export") { exportData(); return; }
    if (a === "save-app") { saveApp(b.dataset.key); return; }
    if (a === "points-add") { openPointsDialog(b.dataset.uid, b.dataset.name); return; }
    if (a === "points-reset") { resetGamePoints(b.dataset.uid, b.dataset.name); return; }
    if (a === "points-reset-all") { resetAllGamePoints(); return; }
    if (a === "points-refresh") { loadGameScores(true); return; }
  });

  document.addEventListener("change", (e) => {
    if (e.target.id === "gameSelect") {
      state.gameKey = e.target.value;
      state.pointsFilter = "";
      const search = $("#pointsSearch");
      if (search) search.value = "";
      loadGameScores(true);
      return;
    }
    if (e.target.matches("[data-app-all]")) {
      const card = e.target.closest("[data-app-card]");
      if (card) card.querySelectorAll("[data-app-role]").forEach((x) => { x.checked = e.target.checked; });
      return;
    }
    const s = e.target.closest("select[data-user-role]");
    if (s) updateUser(s.dataset.uid, { p_role: s.value });
  });

  $("#loginForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#loginEmail")?.value.trim() || "";
    const pass = $("#loginPass")?.value || "";
    const msg = $("#loginMsg"), btn = $("#loginBtn");
    if (!email || !pass) { if (msg) msg.textContent = "Isi email dan password."; return; }
    if (msg) msg.textContent = "";
    if (btn) { btn.disabled = true; btn.textContent = "Masuk…"; }
    try {
      const sess = await login(email, pass);
      const profile = await loadProfile(sess);
      if (!profile || profile.status !== "approved" || profile.active === false) {
        clearAuth(); showDenied("Akun ini belum disetujui atau sedang dinonaktifkan."); return;
      }
      if (!["owner", "admin"].includes(profile.role)) {
        clearAuth(); showDenied("Halaman ini hanya untuk owner/admin. Role kamu: " + roleLabel(profile.role) + "."); return;
      }
      location.reload();
    } catch (err) {
      if (msg) msg.textContent = err.message || "Login gagal.";
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "Masuk"; }
    }
  });

  $("#logoutBtn")?.addEventListener("click", logout);
  $("#deniedLogout")?.addEventListener("click", logout);

  $("#pointsDialogClose")?.addEventListener("click", closePointsDialog);
  $("#pointsCancel")?.addEventListener("click", closePointsDialog);
  $("#pointsForm")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const target = state.pointsTarget;
    if (!target) return;
    const amount = Math.trunc(Number($("#pointsAmount")?.value));
    if (!Number.isSafeInteger(amount) || amount === 0) {
      notice("Jumlah poin harus bilangan bulat selain 0.", "danger");
      return;
    }
    const reason = $("#pointsReason")?.value.trim() || "";
    const button = $("#pointsSubmit");
    if (button) { button.disabled = true; button.textContent = "Menyimpan…"; }
    try {
      const result = await rpc("admin_adjust_game_points", {
        p_user_id: target.uid,
        p_game_key: state.gameKey,
        p_delta: amount,
        p_reason: reason,
      });
      closePointsDialog();
      await loadGameScores(true);
      notice(`Poin ${target.name} sekarang ${n(result.points)} (${amount > 0 ? "+" : ""}${n(amount)}).`, "ok");
    } catch (error) {
      notice("Gagal menyimpan poin: " + error.message, "danger");
    } finally {
      if (button) { button.disabled = false; button.textContent = "Simpan poin"; }
    }
  });

  document.addEventListener("input", (e) => {
    if (e.target.id === "pointsSearch") {
      state.pointsFilter = e.target.value;
      renderPointsTable();
    }
  });

  window.addEventListener("hashchange", () => {
    if (!state.profile) return;
    const tab = tabFromHash();
    if (tab && tab !== state.tab) switchTab(tab);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || !state.profile) return;
    if (state.tab === "users") refreshUsersLive();
    if (state.tab === "overview") refreshOverviewLive();
    if (state.tab === "points") loadGameScores();
  });
  window.addEventListener("focus", () => {
    if (!state.profile) return;
    if (state.tab === "users") refreshUsersLive();
    if (state.tab === "overview") refreshOverviewLive();
    if (state.tab === "points") loadGameScores();
  });

  document.addEventListener("DOMContentLoaded", boot);
})();
