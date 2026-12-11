(function () {
  "use strict";

  const C = window.WhistleCore;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const esc = C.esc;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const state = {
    campaign: null,
    messages: [],
    stats: { total: 0, anonymous: 0, last24h: 0, categories: {} },
    filter: "all",
    search: "",
    seen: new Set(),
    booted: false,
    accepts: true
  };

  let toastTimer = 0;
  let pollTimer = 0;

  function toast(message, ms = 3200) {
    const el = $("#wToast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), ms);
  }

  /* ---------- background shader ---------- */
  function initShader() {
    const canvas = $("#wBg");
    if (!canvas || reduceMotion) return;
    if (window.innerWidth < 700) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: true, powerPreference: "low-power" });
    if (!gl) return;

    const vert = `attribute vec2 a; void main(){ gl_Position = vec4(a, 0.0, 1.0); }`;
    const frag = `
      precision mediump float;
      uniform vec2 u_res;
      uniform vec2 u_mouse;
      uniform float u_time;

      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p){
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }
      float fbm(vec2 p){
        float v = 0.0;
        float a = 0.5;
        for(int i = 0; i < 5; i++){
          v += a * noise(p);
          p = p * 2.03 + vec2(11.7, 7.3);
          a *= 0.5;
        }
        return v;
      }
      void main(){
        vec2 uv = gl_FragCoord.xy / u_res.xy;
        vec2 p = (gl_FragCoord.xy * 2.0 - u_res.xy) / min(u_res.x, u_res.y);
        float t = u_time * 0.035;

        float n1 = fbm(vec2(p.x * 1.05 + t, p.y * 1.45 - t * 0.65));
        float n2 = fbm(vec2(p.x * 1.8 - t * 0.7 + 3.4, p.y * 1.2 + t * 0.4 + 1.8));
        float n3 = fbm(vec2(p.x * 0.7 + 1.2, p.y * 0.9 + t * 0.22 + 6.0));

        vec3 col = vec3(0.016, 0.026, 0.045);
        col += vec3(0.13, 0.18, 0.38) * smoothstep(0.32, 0.92, n1) * 0.34;
        col += vec3(0.55, 0.42, 0.10) * smoothstep(0.46, 0.98, n2) * 0.18;
        col += vec3(0.05, 0.28, 0.24) * smoothstep(0.52, 1.0, n3) * 0.16;

        float glow = exp(-distance(uv, vec2(0.79, 0.78)) * 4.6);
        col += vec3(0.95, 0.79, 0.30) * glow * 0.16;

        vec2 m = u_mouse / u_res;
        float mg = exp(-distance(uv, vec2(m.x, 1.0 - m.y)) * 6.8);
        col += vec3(0.26, 0.42, 0.95) * mg * 0.055;

        col *= 1.0 - 0.52 * smoothstep(0.34, 1.15, length(uv - 0.5));
        gl_FragColor = vec4(col, 1.0);
      }
    `;

    function compile(type, source) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
      return s;
    }
    const vs = compile(gl.VERTEX_SHADER, vert);
    const fs = compile(gl.FRAGMENT_SHADER, frag);
    if (!vs || !fs) return;
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "u_res");
    const uMouse = gl.getUniformLocation(program, "u_mouse");
    const uTime = gl.getUniformLocation(program, "u_time");

    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    let mouseInit = false;
    let raf = 0;
    let last = 0;
    const start = performance.now();

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const w = Math.floor(canvas.clientWidth * dpr);
      const h = Math.floor(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      if (!mouseInit) {
        mouse.tx = w * 0.72;
        mouse.ty = h * 0.25;
        mouseInit = true;
      }
    }

    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (document.hidden) return;
      if (now - last < 33) return;
      last = now;
      resize();
      mouse.x += (mouse.tx - mouse.x) * 0.045;
      mouse.y += (mouse.ty - mouse.y) * 0.045;
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform2f(uMouse, mouse.x, mouse.y);
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
    });
    window.addEventListener("pointermove", (e) => {
      mouse.tx = e.clientX * Math.min(window.devicePixelRatio || 1, 1.5);
      mouse.ty = e.clientY * Math.min(window.devicePixelRatio || 1, 1.5);
    }, { passive: true });

    resize();
    raf = requestAnimationFrame(frame);
  }

  /* ---------- chrome ---------- */
  function initChrome() {
    const header = $("#wHeader");
    const onScroll = () => header && header.classList.toggle("scrolled", window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    const menu = $("#wMenu");
    const mobile = $("#wMobileNav");
    menu?.addEventListener("click", () => {
      const open = !mobile.hidden;
      mobile.hidden = open;
      menu.setAttribute("aria-expanded", String(!open));
    });
    $$("#wMobileNav a").forEach((a) => a.addEventListener("click", () => {
      mobile.hidden = true;
      menu?.setAttribute("aria-expanded", "false");
    }));

    const cursor = $("#wCursor");
    if (cursor && window.matchMedia("(hover:hover)").matches && !reduceMotion) {
      window.addEventListener("pointermove", (e) => {
        cursor.classList.add("on");
        cursor.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`;
      }, { passive: true });
      document.addEventListener("pointerleave", () => cursor.classList.remove("on"));
    }

    const year = $("#year");
    if (year) year.textContent = String(new Date().getFullYear());

    const env = $("#wEnv");
    const envFoot = $("#wEnvFoot");
    if (env) env.hidden = C.APP_ENV !== "local";
    if (envFoot) envFoot.hidden = C.APP_ENV !== "local";

    const reveal = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          reveal.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -8% 0px" });
    $$(".w-reveal, .w-title .w-line").forEach((el) => reveal.observe(el));
    setTimeout(() => $$(".w-reveal, .w-title .w-line").forEach((el) => el.classList.add("in")), 1400);

    const stage = $("#wStage");
    const portrait = $("#wPortrait");
    if (stage && portrait && window.matchMedia("(hover:hover)").matches && !reduceMotion) {
      stage.addEventListener("pointermove", (e) => {
        const rect = stage.getBoundingClientRect();
        const px = (e.clientX - rect.left) / rect.width - 0.5;
        const py = (e.clientY - rect.top) / rect.height - 0.5;
        portrait.style.setProperty("--ry", (px * 13).toFixed(2) + "deg");
        portrait.style.setProperty("--rx", (-py * 11).toFixed(2) + "deg");
      });
      stage.addEventListener("pointerleave", () => {
        portrait.style.setProperty("--ry", "0deg");
        portrait.style.setProperty("--rx", "0deg");
      });
    }
  }

  /* ---------- data ---------- */
  function animateNumber(el, value) {
    if (!el) return;
    const target = Number(value || 0);
    if (reduceMotion || target > 9999) { el.textContent = target.toLocaleString("id-ID"); return; }
    const from = Number(String(el.textContent).replace(/\D/g, "")) || 0;
    const start = performance.now();
    const dur = 700;
    function tick(now) {
      const p = Math.min(1, (now - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(from + (target - from) * eased).toLocaleString("id-ID");
      if (p < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function setPhoto(img, monogram, path, name) {
    if (!img || !monogram) return;
    monogram.textContent = "";
    monogram.hidden = false;
    img.classList.remove("is-missing");
    if (!path) {
      img.removeAttribute("src");
      img.classList.add("is-missing");
      return;
    }
    img.onerror = () => { img.classList.add("is-missing"); monogram.hidden = false; };
    img.onload = () => { img.classList.remove("is-missing"); monogram.hidden = true; };
    img.src = C.objectUrl(path);
  }

  function renderCampaign(campaign) {
    state.campaign = campaign;
    state.accepts = !!(campaign && campaign.is_open);
    const name = campaign?.recipient_name || "Jemmy Darusman";
    const role = campaign?.recipient_title || "Trainer & Fasilitator";
    const event = campaign?.event_name || "Persuasive Communicative Training for Jet Roadster 2026 Batch 2";
    const org = campaign?.organization || "PT Jasamarga (Persero) Tbk";
    const title = campaign?.title || "Pesan untuk Jemmy Darusman";

    const setText = (sel, value) => { const el = $(sel); if (el) el.textContent = value; };
    setText("#heroCampaignLabel", title);
    setText("#heroRecipientName", name);
    setText("#heroRecipientRole", role);
    setText("#heroEvent", event);
    setText("#heroDeck", campaign?.public_wall ? "Dinding pesan terbuka" : "Dinding pesan privat");
    setText("#heroOpenLabel", state.accepts ? "Menerima pesan" : "Ditutup");
    setText("#eventRecipient", name);
    setText("#eventRole", role);
    setText("#eventTitle", event);
    setText("#eventOrg", org);
    setText("#eventDesc", campaign?.description || "Ruang aman untuk menyampaikan apresiasi, pertanyaan, ide, dan masukan selama pelatihan.");
    setText("#eventQuote", campaign?.description
      ? campaign.description
      : "Keberanian kecil untuk berbicara hari ini bisa menjadi perubahan besar untuk semua orang besok.");
    setText("#eventQuoteSrc", `— ${name}`);
    setText("#eventButtonName", name.split(" ")[0] || name);
    setText("#composeRecipient", name);
    setText("#composeEvent", event);
    setText("#composeEventWrap", event ? ` · ${event}` : "");
    setText("#eventPeriod", campaign?.closes_at ? "Tutup " + C.fmtDate(campaign.closes_at, false) : (state.accepts ? "Terbuka" : "Ditutup"));
    setText("#eventVisibility", campaign?.public_wall ? "Dinding publik" : "Inbox privat");
    setText("#eventIdentity", campaign?.allow_anonymous === false ? "Nama wajib" : "Boleh anonim");
    setText("#eventModeration", campaign?.moderate ? "Sebelum tampil" : "Tanpa moderasi");
    setText("#wallFootNote", campaign?.public_wall ? "Pesan ditampilkan sesuai urutan terbaru." : "Dinding publik sedang dinonaktifkan untuk kampanye ini.");

    const status = $("#eventStatus");
    if (status) {
      status.textContent = state.accepts ? "Menerima pesan" : "Periode ditutup";
      status.classList.toggle("closed", !state.accepts);
    }
    const dot = $(".w-portrait .w-status i");
    if (dot) dot.style.background = state.accepts ? "var(--mint)" : "var(--rose)";

    setPhoto($("#heroPhoto"), $("#heroMonogram"), campaign?.photo_path, name);
    setPhoto($("#eventPhoto"), $("#eventMonogram"), campaign?.photo_path, name);

    const anonBtn = $('[data-identity="anon"]');
    const nameBtn = $('[data-identity="name"]');
    if (campaign?.allow_anonymous === false) {
      if (anonBtn) {
        anonBtn.disabled = true;
        anonBtn.setAttribute("aria-disabled", "true");
      }
      if (nameBtn && !nameBtn.classList.contains("active")) nameBtn.click();
    } else {
      if (anonBtn) {
        anonBtn.disabled = false;
        anonBtn.removeAttribute("aria-disabled");
      }
    }
    $$("[data-open-compose]").forEach((btn) => {
      btn.setAttribute("aria-disabled", String(!state.accepts));
      btn.classList.toggle("is-closed", !state.accepts);
    });
  }

  function renderStats() {
    animateNumber($("#statTotal"), state.stats.total);
    animateNumber($("#statAnonymous"), state.stats.anonymous);
    animateNumber($("#statToday"), state.stats.last24h);
    animateNumber($("#floatStat"), state.stats.total);
    animateNumber($("#heroCounter"), state.stats.total);
    animateNumber($("#wallCount"), state.stats.total);
    animateNumber($("#filterAllCount"), state.stats.total);
  }

  function msgCard(message, index, total, fresh) {
    const cat = esc(message.category || "Lainnya");
    const anonymous = message.anonymous !== false || !message.display_name;
    const name = anonymous ? "Anonim" : message.display_name;
    const avatar = anonymous ? "◎" : esc(C.initials(message.display_name));
    const num = String(Math.max(1, total - index)).padStart(2, "0");
    return `<article class="w-msg${fresh ? " is-new" : ""}" data-cat="${cat}">
      <div class="w-msg-top">
        <span class="w-msg-cat"><i aria-hidden="true"></i>${cat}</span>
        <span class="w-msg-num">#${num}</span>
      </div>
      <p class="w-msg-body">${esc(message.body || "")}</p>
      <div class="w-msg-foot">
        <span class="w-msg-avatar"><span aria-hidden="true">${avatar}</span><b>${esc(name)}</b></span>
        <span>${esc(C.timeAgo(message.created_at))}</span>
      </div>
    </article>`;
  }

  function filteredMessages() {
    const q = state.search.trim().toLowerCase();
    return state.messages.filter((m) => {
      if (state.filter !== "all" && m.category !== state.filter) return false;
      if (!q) return true;
      return String(m.body || "").toLowerCase().includes(q) ||
        String(m.display_name || "").toLowerCase().includes(q) ||
        String(m.category || "").toLowerCase().includes(q);
    });
  }

  function renderWall(freshIds = new Set()) {
    const grid = $("#wallGrid");
    const empty = $("#wallEmpty");
    if (!grid) return;
    const rows = filteredMessages();
    const total = state.messages.length;
    grid.innerHTML = rows.map((m, i) => msgCard(m, i, total, freshIds.has(m.id))).join("");
    if (empty) empty.hidden = rows.length !== 0;
    grid.hidden = rows.length === 0;
    const count = $("#wallCount");
    if (count) {
      const filtered = state.filter !== "all" || state.search.trim();
      count.textContent = filtered ? rows.length.toLocaleString("id-ID") : Number(state.stats.total || 0).toLocaleString("id-ID");
    }
    const foot = $("#wallFootNote");
    if (foot && state.search.trim()) foot.textContent = `${rows.length} pesan cocok dengan “${state.search.trim()}”.`;
  }

  function applyCategoryCounts() {
    const cats = state.stats.categories || {};
    $$("#wallFilters button").forEach((btn) => {
      const cat = btn.dataset.filter;
      if (cat === "all") return;
      let count = btn.querySelector("span");
      if (!count) {
        count = document.createElement("span");
        btn.appendChild(count);
      }
      const n = Number(cats[cat] || 0);
      count.textContent = n ? String(n) : "";
    });
  }

  async function load(silent) {
    if (!C.SB_URL || C.envError()) {
      if (!silent) toast(C.envError() || "Konfigurasi Supabase belum tersedia.");
      return;
    }
    try {
      const data = await C.rpc("get_whistle_public", { p_limit: 300 });
      const previous = new Set(state.messages.map((m) => m.id));
      const fresh = new Set();
      (data.messages || []).forEach((m) => {
        if (state.booted && !previous.has(m.id)) fresh.add(m.id);
      });
      state.campaign = data.campaign || null;
      state.messages = Array.isArray(data.messages) ? data.messages : [];
      state.stats = data.stats || { total: 0, anonymous: 0, last24h: 0, categories: {} };
      renderCampaign(state.campaign);
      renderStats();
      applyCategoryCounts();
      renderWall(fresh);
      if (state.booted && fresh.size) {
        toast(`${fresh.size} pesan baru di dinding.`);
      }
      state.booted = true;
    } catch (e) {
      if (!silent) {
        toast("Dinding belum dapat dimuat. " + (e.message || "Coba lagi nanti."), 5000);
        console.warn("Whistle public load:", e);
      }
    }
  }

  /* ---------- compose ---------- */
  function setIdentity(mode) {
    const anon = mode !== "name";
    if (anon && state.campaign?.allow_anonymous === false) return;
    $$("[data-identity]").forEach((btn) => {
      const on = (btn.dataset.identity === "anon") === anon;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-checked", String(on));
    });
    const wrap = $("#composeNameWrap");
    if (wrap) wrap.hidden = anon;
    if (!anon) setTimeout(() => $("#composeName")?.focus(), 60);
  }

  function resetCompose() {
    const form = $("#composeForm");
    form?.reset();
    setIdentity(state.campaign?.allow_anonymous === false ? "name" : "anon");
    $$("#composeCategories button").forEach((b) => b.classList.toggle("active", b.dataset.cat === "Apresiasi"));
    const count = $("#charCount");
    if (count) count.textContent = "0 / 4000";
    const err = $("#composeError");
    if (err) err.textContent = "";
    const btn = $("#composeSubmit");
    if (btn) { btn.disabled = false; btn.innerHTML = 'Kirim pesan <span aria-hidden="true">↗</span>'; }
    $("#composeIntro").hidden = false;
    $("#composeSuccess").hidden = true;
  }

  function openCompose() {
    if (!state.campaign) {
      toast("Belum ada kampanye aktif. Coba lagi nanti.");
      return;
    }
    if (!state.accepts) {
      toast("Periode pengiriman pesan untuk kampanye ini sudah ditutup.");
      return;
    }
    resetCompose();
    const dlg = $("#composeDialog");
    if (!dlg) return;
    dlg.showModal();
    document.body.classList.add("w-dialog-open");
    setTimeout(() => $("#composeMessage")?.focus(), 120);
  }

  function closeCompose() {
    const dlg = $("#composeDialog");
    if (dlg?.open) dlg.close();
    document.body.classList.remove("w-dialog-open");
  }

  async function submitCompose(e) {
    e.preventDefault();
    const err = $("#composeError");
    const btn = $("#composeSubmit");
    const message = ($("#composeMessage")?.value || "").trim();
    const anonymous = document.querySelector('[data-identity="anon"]')?.classList.contains("active") !== false;
    const name = ($("#composeName")?.value || "").trim();
    const contact = ($("#composeContact")?.value || "").trim();
    const consent = !!$("#composeConsent")?.checked;
    const category = $("#composeCategories button.active")?.dataset.cat || "Apresiasi";
    const honeypot = $("#composeHp")?.value || "";

    if (err) err.textContent = "";
    if (!state.campaign) { if (err) err.textContent = "Kampanye tidak aktif."; return; }
    if (!state.accepts) { if (err) err.textContent = "Periode pengiriman sudah ditutup."; return; }
    if (message.length < 3) { if (err) err.textContent = "Tulis pesan minimal 3 karakter."; return; }
    if (message.length > 4000) { if (err) err.textContent = "Pesan maksimal 4.000 karakter."; return; }
    if (state.campaign?.allow_anonymous === false && anonymous) {
      if (err) err.textContent = "Kampanye ini mewajibkan nama pengirim. Pilih “Dengan nama”.";
      return;
    }
    if (!anonymous && !name) { if (err) err.textContent = "Isi nama atau pilih anonim."; return; }
    if (!consent) { if (err) err.textContent = "Centang persetujuan dulu, ya."; return; }

    if (btn) { btn.disabled = true; btn.textContent = "Mengirim…"; }
    try {
      const result = await C.rpc("submit_whistle_message", {
        p_campaign_id: state.campaign.id,
        p_message: message,
        p_category: category,
        p_name: anonymous ? null : name,
        p_anonymous: anonymous,
        p_contact: contact || null,
        p_hp: honeypot,
        p_ua: navigator.userAgent
      });
      $("#composeIntro").hidden = true;
      $("#composeSuccess").hidden = false;
      const text = $("#successText");
      if (text) {
        text.textContent = result?.status === "pending"
          ? "Pesanmu masuk ke inbox penerima dan akan tampil di dinding setelah ditinjau admin. Terima kasih sudah berani bersuara."
          : "Terima kasih sudah berani bersuara. Pesanmu sekarang masuk ke inbox penerima dan tampil di dinding pesan.";
      }
      setTimeout(() => load(true), 900);
    } catch (x) {
      if (err) err.textContent = x.message || "Pesan gagal dikirim. Coba lagi.";
      if (btn) { btn.disabled = false; btn.innerHTML = 'Kirim pesan <span aria-hidden="true">↗</span>'; }
    }
  }

  function initCompose() {
    $$("[data-open-compose]").forEach((btn) => btn.addEventListener("click", openCompose));
    $("#composeClose")?.addEventListener("click", closeCompose);
    $("#composeDialog")?.addEventListener("click", (e) => {
      if (e.target === e.currentTarget) closeCompose();
    });
    $("#composeDialog")?.addEventListener("close", () => document.body.classList.remove("w-dialog-open"));
    $("#successClose")?.addEventListener("click", () => {
      closeCompose();
      setTimeout(() => $("#wall")?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" }), 100);
    });
    $("#successAnother")?.addEventListener("click", () => {
      resetCompose();
      setTimeout(() => $("#composeMessage")?.focus(), 120);
    });
    $$("[data-identity]").forEach((btn) => btn.addEventListener("click", () => setIdentity(btn.dataset.identity)));
    $$("#composeCategories button").forEach((btn) => btn.addEventListener("click", () => {
      $$("#composeCategories button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
    }));
    $("#composeMessage")?.addEventListener("input", (e) => {
      const count = $("#charCount");
      if (count) count.textContent = `${e.target.value.length} / 4000`;
    });
    $("#composeForm")?.addEventListener("submit", submitCompose);
  }

  /* ---------- filters ---------- */
  function initFilters() {
    $$("#wallFilters button").forEach((btn) => btn.addEventListener("click", () => {
      state.filter = btn.dataset.filter || "all";
      $$("#wallFilters button").forEach((b) => b.classList.toggle("active", b === btn));
      renderWall();
    }));
    let timer = 0;
    $("#wallSearch")?.addEventListener("input", (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.search = e.target.value || "";
        renderWall();
      }, 120);
    });
  }

  /* ---------- boot ---------- */
  function boot() {
    initChrome();
    initShader();
    initCompose();
    initFilters();
    load(false);
    pollTimer = setInterval(() => {
      if (!document.hidden) load(true);
    }, 25000);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) load(true);
    });
    window.addEventListener("beforeunload", () => clearInterval(pollTimer));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
