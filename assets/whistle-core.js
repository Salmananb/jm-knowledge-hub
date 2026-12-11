/* Whistle shared core — env guard, Supabase helpers, formatting.
   No framework, no external dependency. */
(function () {
  "use strict";

  const ENV = window.__JM_ENV__ || {};
  const APP_ENV = ENV.env === "production" ? "production" : (ENV.env === "local" ? "local" : "");
  const SB_URL = String(ENV.supabaseUrl || "").replace(/\/+$/, "");
  const SB_KEY = String(ENV.supabaseKey || "");
  const AUTH_KEY = "jmhub.auth";
  const BUCKET = "jetro-whistle";

  function isLocalHostUrl(url) {
    try {
      const u = new URL(String(url || ""), location.origin);
      return (u.protocol === "http:" || u.protocol === "https:") &&
        ["127.0.0.1", "localhost", "::1"].includes(u.hostname.toLowerCase());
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

  function api(path, opts = {}, token) {
    const err = envError();
    if (err) return Promise.reject(new Error(err));
    const headers = {
      apikey: SB_KEY,
      "Content-Type": "application/json",
      ...(opts.headers || {})
    };
    if (token) headers.Authorization = "Bearer " + token;
    return fetch(SB_URL + path, { ...opts, headers });
  }

  async function rpc(name, body = {}, token) {
    const r = await api("/rest/v1/rpc/" + encodeURIComponent(name), {
      method: "POST",
      body: JSON.stringify(body)
    }, token);
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!r.ok) {
      const msg = (data && (data.message || data.error || data.msg)) || ("Permintaan gagal (" + r.status + ").");
      const err = new Error(msg);
      err.status = r.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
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

  async function refreshAuth(sess) {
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

  async function memberFetch(path, opts = {}) {
    const sess = readAuth();
    if (!sess || !sess.access_token) throw new Error("Sesi berakhir. Silakan masuk lagi.");
    if (Number(sess.expires_at || 0) <= Date.now() + 30000 && !(await refreshAuth(sess))) {
      throw new Error("Sesi berakhir. Silakan masuk lagi.");
    }
    let response = await api(path, opts, sess.access_token);
    if (response.status === 401) {
      if (!sess.refresh_token || !(await refreshAuth(sess))) {
        throw new Error("Sesi berakhir. Silakan masuk lagi.");
      }
      response = await api(path, opts, sess.access_token);
    }
    return response;
  }

  async function memberRpc(name, body = {}) {
    const r = await memberFetch("/rest/v1/rpc/" + encodeURIComponent(name), {
      method: "POST",
      body: JSON.stringify(body)
    });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!r.ok) {
      const msg = (data && (data.message || data.error || data.msg)) || ("Permintaan gagal (" + r.status + ").");
      const err = new Error(msg);
      err.status = r.status;
      throw err;
    }
    return data;
  }

  async function loadProfile(sess) {
    const r = await api(
      "/rest/v1/profiles?id=eq." + encodeURIComponent(sess.uid) +
      "&select=email,role,status,active,display_name,nickname,bidang",
      {}, sess.access_token
    );
    if (!r.ok) return null;
    const rows = await r.json();
    return Array.isArray(rows) ? rows[0] : null;
  }

  async function uploadObject(bucket, path, file, token) {
    const clean = String(path || "").replace(/^\/+/, "");
    const r = await api("/storage/v1/object/" + encodeURIComponent(bucket) + "/" + clean.split("/").map(encodeURIComponent).join("/"), {
      method: "POST",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "cache-control": "max-age=31536000",
        "x-upsert": "true"
      },
      body: file
    }, token);
    if (!r.ok) {
      let msg = "Upload foto gagal (" + r.status + ").";
      try {
        const j = await r.json();
        msg = j.message || j.error || msg;
      } catch (e) {}
      throw new Error(msg);
    }
    return clean;
  }

  async function deleteObject(bucket, path, token) {
    const clean = String(path || "").replace(/^\/+/, "");
    if (!clean) return true;
    const r = await api("/storage/v1/object/" + encodeURIComponent(bucket) + "/" + clean.split("/").map(encodeURIComponent).join("/"), {
      method: "DELETE"
    }, token);
    return r.ok;
  }

  function objectUrl(path) {
    const clean = String(path || "").replace(/^\/+/, "");
    if (!clean) return "";
    return SB_URL + "/storage/v1/object/public/" + encodeURIComponent(BUCKET) + "/" +
      clean.split("/").map(encodeURIComponent).join("/");
  }

  function initials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "W";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function roleLabel(role) {
    return role === "owner" ? "Owner"
      : role === "admin" ? "Admin"
      : role === "maintainer" ? "Maintainer"
      : role === "viewer" ? "Viewer"
      : "Akses terbatas";
  }

  function timeAgo(iso) {
    const then = new Date(iso).getTime();
    if (!Number.isFinite(then)) return "-";
    const diff = Math.max(0, Date.now() - then);
    const min = Math.floor(diff / 60000);
    if (min < 1) return "baru saja";
    if (min < 60) return min + " menit lalu";
    const hr = Math.floor(min / 60);
    if (hr < 24) return hr + " jam lalu";
    const day = Math.floor(hr / 24);
    if (day < 7) return day + " hari lalu";
    return new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" });
  }

  function fmtDate(iso, withTime) {
    if (!iso) return "-";
    try {
      return new Date(iso).toLocaleString("id-ID", withTime === false
        ? { day: "2-digit", month: "long", year: "numeric" }
        : { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch (e) { return "-"; }
  }

  function relNumber(value) {
    return Number(value || 0).toLocaleString("id-ID");
  }

  function download(name, content, type) {
    const blob = new Blob([content], { type: type || "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function csvCell(value) {
    return '"' + String(value == null ? "" : value).replace(/"/g, '""') + '"';
  }

  window.WhistleCore = {
    APP_ENV, SB_URL, SB_KEY, BUCKET, AUTH_KEY,
    isLocalHostUrl, envError, api, rpc,
    esc, readAuth, saveAuth, clearAuth, refreshAuth, memberFetch, memberRpc,
    loadProfile, uploadObject, deleteObject, objectUrl,
    initials, roleLabel, timeAgo, fmtDate, relNumber, download, csvCell
  };
})();
