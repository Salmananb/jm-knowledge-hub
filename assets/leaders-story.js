/* MEET OUR LEADERS — scroll-scrubbed editorial leadership story. */
(function () {
  "use strict";

  const LEADERS = [
    {
      index: 1,
      role: "Ketua Angkatan",
      memberId: "rafi-kamil-arief",
      name: "Rafi Kamil Arief",
      image: "assets/leaders/leader-01.webp",
      reverse: false,
      accent: "#0b2a5b",
      quote: "Kepemimpinan bukan tentang siapa yang berdiri paling depan, tetapi bagaimana kita memastikan semua bisa bergerak bersama.",
      fallback: {
        division: "IT",
        hobby: "Badminton, Jalan-Jalann",
        funFact: "Wajib sekali seminggu makan sate padang",
        roadster: "JET00280",
      },
    },
    {
      index: 2,
      role: "Wakil Ketua",
      memberId: "muhammad-rizqi-arya-pradana",
      name: "Muhammad Rizqi Arya Pradana",
      image: "assets/leaders/leader-02.webp",
      reverse: true,
      accent: "#0f766e",
      quote: "Ide besar lahir dari diskusi, tetapi perubahan nyata lahir dari keberanian untuk mengeksekusi.",
      fallback: {
        division: "IT",
        hobby: "Running, Badminton, Explore Alam",
        funFact: "Easy going, letsgow aja, penting yakin Gusti Allah SWT Mboten Sare",
        roadster: "JET00279",
      },
    },
    {
      index: 3,
      role: "Wakil Ketua",
      memberId: "sekar-wulan-oktavia",
      name: "Sekar Wulan Oktavia",
      image: "assets/leaders/leader-03.webp",
      reverse: true,
      accent: "#a87512",
      quote: "Bertumbuh bersama, saling menguatkan, dan menciptakan dampak yang berarti.",
      fallback: {
        division: "Finance",
        hobby: "Cafe hopping",
        funFact: "Anak Biologi yang akhirnya jadi anak Finance",
        roadster: "JET00265",
      },
    },
  ];

  const $ = (sel, root = document) => root.querySelector(sel);
  const clamp = (n, min = 0, max = 1) => Math.max(min, Math.min(max, n));
  const smooth = (t) => {
    const x = clamp(t);
    return x * x * (3 - 2 * x);
  };
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

  function env() {
    return window.__JM_ENV__ || {};
  }

  function memberFor(id) {
    const cohort = window.JetroAngkatan && window.JetroAngkatan.cohort;
    const member = cohort && Array.isArray(cohort.members)
      ? cohort.members.find((item) => item.id === id)
      : null;
    if (!member) return null;
    const division = cohort.divisions?.find((item) => item.id === member.divisionId);
    return {
      name: member.name || member.displayName || "",
      division: division?.name || "",
      hobby: member.hobby || "",
      funFact: member.funFact || "",
      roadster: member.idJetro || "",
    };
  }

  function basePresentation() {
    const leaders = LEADERS.map((leader) => {
      const member = memberFor(leader.memberId) || {};
      return {
        id: `leader-0${leader.index}`,
        memberId: leader.memberId,
        role: leader.role,
        name: member.name || leader.name,
        division: member.division || leader.fallback.division,
        hobby: member.hobby || leader.fallback.hobby,
        funFact: member.funFact || leader.fallback.funFact,
        roadster: member.roadster || leader.fallback.roadster,
        quote: leader.quote,
        image: leader.image,
        reverse: leader.reverse,
        accent: leader.accent,
      };
    });
    return {
      group: {
        image: "assets/leaders/group.webp",
        caption: leaders.map((leader) => leader.name).join(" · "),
        description: "Satu angkatan bergerak karena tiga arah yang saling menjaga. Kenali timnya dulu, lalu satu per satu.",
        alt: "Tiga pemimpin Angkatan 2026 Batch 2: Rafi Kamil Arief, Muhammad Rizqi Arya Pradana, dan Sekar Wulan Oktavia",
      },
      leaders,
    };
  }

  function effectivePresentation() {
    const base = basePresentation();
    const cohort = window.JetroAngkatan && window.JetroAngkatan.cohort;
    const saved = (cohort && cohort.leadershipPresentation) || {};
    const savedLeaders = Array.isArray(saved.leaders) ? saved.leaders : [];
    return {
      group: { ...base.group, ...(saved.group || {}) },
      leaders: base.leaders.map((leader, index) => ({
        ...leader,
        ...(savedLeaders[index] || {}),
        id: leader.id,
        memberId: leader.memberId,
      })),
    };
  }

  function isAssetPath(path) {
    return /^(assets\/|https?:\/\/|data:)/i.test(String(path || ""));
  }

  function publicObjectUrl(bucket, path) {
    const base = String(env().supabaseUrl || "").replace(/\/+$/, "");
    const clean = String(path || "").replace(/^\/+/, "");
    return base + "/storage/v1/object/public/" + encodeURIComponent(bucket) + "/" +
      clean.split("/").map(encodeURIComponent).join("/");
  }

  async function signPaths(bucket, paths) {
    const cfg = env();
    const session = window.JH_SUPABASE?.getSession?.();
    if (!cfg.supabaseUrl || !cfg.supabaseKey || !session?.access_token || !paths.length) return new Map();
    try {
      const response = await fetch(`${String(cfg.supabaseUrl).replace(/\/+$/, "")}/storage/v1/object/sign/${encodeURIComponent(bucket)}`, {
        method: "POST",
        headers: {
          apikey: cfg.supabaseKey,
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expiresIn: 3600, paths }),
      });
      if (!response.ok) return new Map();
      const rows = await response.json();
      const map = new Map();
      (Array.isArray(rows) ? rows : []).forEach((row) => {
        if (!row || row.error || !row.signedURL || !row.path) return;
        const signed = String(row.signedURL);
        map.set(row.path, {
          url: /^https?:\/\//i.test(signed)
            ? signed
            : `${String(cfg.supabaseUrl).replace(/\/+$/, "")}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`,
          expires: Date.now() + 3500 * 1000,
        });
      });
      return map;
    } catch (e) {
      return new Map();
    }
  }

  async function resolveImages(presentation) {
    const cohort = window.JetroAngkatan && window.JetroAngkatan.cohort;
    const bucket = cohort?.media?.bucket || "jetro-angkatan";
    const paths = [
      presentation.group.image,
      ...presentation.leaders.map((leader) => leader.image),
    ].filter((path) => path && !isAssetPath(path));
    const local = env().env === "local";
    let signed = new Map();
    if (paths.length && !local) signed = await signPaths(bucket, paths);
    const resolve = (path, fallback) => {
      if (!path) return fallback;
      if (isAssetPath(path)) return path;
      if (local) return publicObjectUrl(bucket, path);
      return signed.get(path)?.url || fallback;
    };
    const base = basePresentation();
    return {
      group: {
        ...presentation.group,
        imageUrl: resolve(presentation.group.image, base.group.image),
      },
      leaders: presentation.leaders.map((leader, index) => ({
        ...leader,
        imageUrl: resolve(leader.image, base.leaders[index]?.image || ""),
      })),
    };
  }

  function canManage() {
    const session = window.JH_SUPABASE?.getSession?.();
    return Boolean(session && ["owner", "admin"].includes(session.role));
  }

  function buildSlides(track, presentation) {
    const group = `
      <article class="lz-slide lz-group" data-lz-index="0">
        <div class="lz-group-frame">
          <div class="lz-group-panel" aria-hidden="true"></div>
          <img class="lz-group-cutout" src="${esc(presentation.group.imageUrl)}" alt="${esc(presentation.group.alt)}" loading="eager" decoding="async">
          <span class="lz-group-tag">GROUP / 00</span>
        </div>
        <div class="lz-group-copy">
          <div>
            <div class="lz-eyebrow">THE TEAM / FIRST</div>
            <p class="lz-group-name-line">${esc(presentation.group.caption)}</p>
            <p>${esc(presentation.group.description)}</p>
          </div>
          <span class="lz-group-count">03 voices · one direction</span>
        </div>
      </article>`;

    const profiles = presentation.leaders.map((leader, index) => {
      const facts = [
        `<div><dt>Divisi</dt><dd>${esc(leader.division)}</dd></div>`,
        `<div><dt>Roadster</dt><dd>${esc(leader.roadster)}</dd></div>`,
        leader.hobby ? `<div class="is-wide"><dt>Hobi</dt><dd>${esc(leader.hobby)}</dd></div>` : "",
        leader.funFact ? `<div class="is-wide"><dt>Fun fact</dt><dd>${esc(leader.funFact)}</dd></div>` : "",
      ].join("");
      return `
        <article class="lz-slide lz-profile${leader.reverse ? " lz-reverse" : ""}" data-lz-index="${index + 1}" data-lz-dir="${index === 0 ? -1 : 1}" style="--lz-accent:${esc(leader.accent)}">
          <figure class="lz-portrait">
            <img src="${esc(leader.imageUrl)}" alt="Potret ${esc(leader.name)}, ${esc(leader.role)}" loading="lazy" decoding="async">
            <span class="lz-portrait-num">0${index + 1} / 03</span>
            <figcaption class="lz-portrait-caption"><span>${esc(leader.role)}</span><span>JETRO 2026</span></figcaption>
          </figure>
          <div class="lz-copy">
            <div class="lz-role">${esc(leader.role)}</div>
            <h3 class="lz-name">${esc(leader.name)}</h3>
            <div class="lz-rule"></div>
            <blockquote class="lz-quote">“${esc(leader.quote)}”</blockquote>
            <dl class="lz-facts">${facts}</dl>
            <div class="lz-copy-meta"><span>Angkatan 2026 — Batch 2</span><i></i><span>0${index + 1} / 03</span></div>
          </div>
        </article>`;
    }).join("");

    track.innerHTML = group + profiles;
  }

  function buildProgress(list) {
    const items = [
      { label: "GROUP", sub: "00" },
      { label: "KETUA ANGKATAN", sub: "01" },
      { label: "WAKIL KETUA", sub: "02" },
      { label: "WAKIL KETUA", sub: "03" },
    ];
    list.innerHTML = items.map((item, index) => `
      <li data-lz-step="${index}" class="${index === 0 ? "is-active" : ""}">
        <button type="button" class="lz-progress-jump" data-lz-step="${index}" aria-label="Buka ${item.label} ${item.sub}">
          <span class="dot"></span>
          <span><b>${item.label}</b><small>${item.sub}</small></span>
        </button>
      </li>`).join("");
  }

  async function processImage(file, maxWidth, maxHeight) {
    try {
      const bitmap = await createImageBitmap(file);
      const ratio = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", 0.86));
      return blob || file;
    } catch (e) {
      return file;
    }
  }

  async function uploadImage(file, key) {
    const cfg = env();
    const cohort = window.JetroAngkatan && window.JetroAngkatan.cohort;
    const session = window.JH_SUPABASE?.getSession?.();
    if (!cohort || !session?.access_token) throw new Error("Sesi login tidak ditemukan.");
    const bucket = cohort.media?.bucket || "jetro-angkatan";
    const prefix = cohort.media?.prefix || cohort.id || "2026-b2";
    const blob = await processImage(file, key === "group" ? 1600 : 1000, key === "group" ? 1100 : 1400);
    const path = `${prefix}/leadership/${key}-${Date.now()}.webp`;
    const response = await fetch(`${String(cfg.supabaseUrl).replace(/\/+$/, "")}/storage/v1/object/${encodeURIComponent(bucket)}/${path.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST",
      headers: {
        apikey: cfg.supabaseKey,
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "image/webp",
        "x-upsert": "true",
      },
      body: blob,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error("Upload foto gagal (" + response.status + ")" + (text ? ": " + text.slice(0, 140) : ""));
    }
    return path;
  }

  function openEditor(presentation, onSaved) {
    const dialog = document.createElement("dialog");
    dialog.className = "lz-editor-dialog";
    const leaders = presentation.leaders;
    dialog.innerHTML = `
      <div class="lz-editor-shell">
        <header class="lz-editor-head">
          <div>
            <div class="lz-eyebrow">OWNER EDITOR</div>
            <h2>Edit Meet Our Leaders</h2>
            <p>Perubahan disimpan ke arsip angkatan. Foto baru diunggah ke Supabase Storage.</p>
          </div>
          <button type="button" class="lz-editor-close" data-lz-editor-close aria-label="Tutup">×</button>
        </header>
        <div class="lz-editor-scroll">
          <section class="lz-editor-section">
            <h3>Group photograph</h3>
            <div class="lz-editor-photo-row">
              <div class="lz-editor-preview"><img data-lz-preview="group" src="${esc(presentation.group.imageUrl)}" alt=""></div>
              <div>
                <label class="lz-editor-file">Ganti foto group<input type="file" data-lz-file="group" accept="image/png,image/jpeg,image/webp,image/avif"></label>
                <small>Foto asli tiga pemimpin. Rasio terbaik 16:9.</small>
              </div>
            </div>
            <label class="lz-editor-field">Caption / nama di foto<textarea data-lz-field="group.caption" rows="2">${esc(presentation.group.caption)}</textarea></label>
            <label class="lz-editor-field">Deskripsi di bawah foto<textarea data-lz-field="group.description" rows="2">${esc(presentation.group.description)}</textarea></label>
          </section>
          ${leaders.map((leader, index) => `
            <details class="lz-editor-section lz-editor-leader" ${index === 0 ? "open" : ""}>
              <summary class="lz-editor-summary"><span>0${index + 1}</span><b>${esc(leader.name)}</b><small>${esc(leader.role)}</small></summary>
              <div class="lz-editor-photo-row">
                <div class="lz-editor-preview"><img data-lz-preview="leader-${index + 1}" src="${esc(leader.imageUrl)}" alt=""></div>
                <div>
                  <label class="lz-editor-file">Ganti potret<input type="file" data-lz-file="leader-${index + 1}" accept="image/png,image/jpeg,image/webp,image/avif"></label>
                  <small>Gunakan foto asli tanpa mengubah wajah atau pose.</small>
                </div>
              </div>
              <div class="lz-editor-grid">
                <label class="lz-editor-field">Role<input data-lz-field="leader.${index}.role" value="${esc(leader.role)}"></label>
                <label class="lz-editor-field">Nama<input data-lz-field="leader.${index}.name" value="${esc(leader.name)}"></label>
                <label class="lz-editor-field">Divisi<input data-lz-field="leader.${index}.division" value="${esc(leader.division)}"></label>
                <label class="lz-editor-field">Roadster<input data-lz-field="leader.${index}.roadster" value="${esc(leader.roadster)}"></label>
                <label class="lz-editor-field">Hobi<input data-lz-field="leader.${index}.hobby" value="${esc(leader.hobby)}"></label>
                <label class="lz-editor-field">Fun fact<input data-lz-field="leader.${index}.funFact" value="${esc(leader.funFact)}"></label>
                <label class="lz-editor-field lz-editor-full">Quote<textarea data-lz-field="leader.${index}.quote" rows="3">${esc(leader.quote)}</textarea></label>
              </div>
            </details>`).join("")}
        </div>
        <footer class="lz-editor-foot">
          <span class="lz-editor-error" data-lz-editor-error role="alert"></span>
          <button type="button" class="lz-editor-btn ghost" data-lz-editor-close>Batal</button>
          <button type="button" class="lz-editor-btn primary" data-lz-editor-save>Simpan perubahan</button>
        </footer>
      </div>`;
    document.body.appendChild(dialog);
    dialog.addEventListener("close", () => dialog.remove());
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");

    const files = new Map();
    const imagePaths = {
      group: presentation.group.image,
      ...Object.fromEntries(leaders.map((leader, index) => [`leader-${index + 1}`, leader.image])),
    };
    const errorEl = $("[data-lz-editor-error]", dialog);

    dialog.querySelectorAll("[data-lz-file]").forEach((input) => {
      input.addEventListener("change", () => {
        const file = input.files?.[0];
        if (!file) return;
        const key = input.dataset.lzFile;
        files.set(key, file);
        const preview = $(`[data-lz-preview="${key}"]`, dialog);
        if (preview) {
          preview.src = URL.createObjectURL(file);
          preview.classList.remove("is-missing");
        }
      });
    });
    const close = () => dialog.close();
    dialog.querySelectorAll("[data-lz-editor-close]").forEach((button) => button.addEventListener("click", close));
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });

    $("[data-lz-editor-save]", dialog)?.addEventListener("click", async () => {
      const saveBtn = $("[data-lz-editor-save]", dialog);
      if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = "Menyimpan…"; }
      if (errorEl) errorEl.textContent = "";
      try {
        const cohort = window.JetroAngkatan && window.JetroAngkatan.cohort;
        if (!cohort) throw new Error("Data angkatan belum siap.");
        for (const [key, file] of files.entries()) {
          imagePaths[key] = await uploadImage(file, key);
        }
        const get = (selector) => $(`[data-lz-field="${selector}"]`, dialog)?.value.trim() || "";
        const next = {
          group: {
            image: imagePaths.group,
            caption: get("group.caption"),
            description: get("group.description"),
            alt: presentation.group.alt,
          },
          leaders: leaders.map((leader, index) => ({
            id: leader.id,
            memberId: leader.memberId,
            role: get(`leader.${index}.role`),
            name: get(`leader.${index}.name`),
            division: get(`leader.${index}.division`),
            hobby: get(`leader.${index}.hobby`),
            funFact: get(`leader.${index}.funFact`),
            roadster: get(`leader.${index}.roadster`),
            quote: get(`leader.${index}.quote`),
            image: imagePaths[`leader-${index + 1}`],
            reverse: leader.reverse,
            accent: leader.accent,
          })),
        };
        await window.JetroAngkatan.commit((data) => {
          const target = data.cohorts.find((item) => item.id === cohort.id);
          if (target) target.leadershipPresentation = next;
        });
        dialog.close();
        await onSaved();
      } catch (error) {
        if (errorEl) errorEl.textContent = error.message || "Gagal menyimpan.";
      } finally {
        if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = "Simpan perubahan"; }
      }
    });
  }

  function init() {
    const story = $("#leadersSection");
    const stage = $("#lzStage");
    const track = $("#lzTrack");
    const progressList = $("#lzProgressList");
    const progressFill = $("#lzProgressFill");
    const cue = $("#lzCue");
    const wash = $("#lzWash");
    const editBtn = $("#lzEditBtn");
    const topbar = document.querySelector(".topbar");
    if (!story || !stage || !track) return;
    if (story.dataset.leadersReady === "1" || story.dataset.leadersStarting === "1") return;
    if (!document.body.classList.contains("jh-ready")) return;
    story.dataset.leadersStarting = "1";

    buildProgress(progressList);
    progressList?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-lz-step]");
      if (!button) return;
      jumpToStep(Number(button.dataset.lzStep));
    });

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const top = () => (topbar ? topbar.offsetHeight : 0);
    let staticMode = false;
    let frame = 0;
    let slides = [];
    let markers = [];
    let presentation = null;
    let liveSig = "";

    function setStatic(on) {
      staticMode = on;
      story.classList.toggle("is-static", on);
      if (on) story.classList.remove("is-profile");
      slides.forEach((slide) => {
        slide.style.removeProperty("opacity");
        slide.style.removeProperty("transform");
        slide.style.removeProperty("filter");
        slide.style.removeProperty("pointer-events");
        slide.style.removeProperty("z-index");
        slide.style.removeProperty("mask-image");
        slide.style.removeProperty("-webkit-mask-image");
        const copy = slide.querySelector(".lz-copy") || slide.querySelector(".lz-group-copy");
        if (copy) {
          copy.style.removeProperty("opacity");
          copy.style.removeProperty("transform");
          copy.style.removeProperty("pointer-events");
        }
        slide.classList.remove("is-current");
      });
      stage.style.setProperty("--lz-wash", "0");
      if (!on) measure();
    }

    function measure() {
      stage.style.setProperty("--lz-top", `${top()}px`);
    }

    function jumpToStep(index) {
      const step = Math.max(0, Math.min(3, Number(index) || 0));
      const behavior = reduced.matches ? "auto" : "smooth";
      if (staticMode) {
        const slide = slides[step];
        if (!slide) return;
        window.scrollTo({
          top: window.scrollY + slide.getBoundingClientRect().top - top() - 8,
          behavior,
        });
        return;
      }
      const start = story.getBoundingClientRect().top + window.scrollY;
      const travel = Math.max(1, story.offsetHeight - stage.offsetHeight);
      const fractions = [0, .36, .64, .92];
      window.scrollTo({
        top: Math.max(0, start + fractions[step] * travel - top()),
        behavior,
      });
    }

    function progressPosition(p) {
      const segments = [
        [0, .16, 0, 0],
        [.16, .28, 0, 1],
        [.28, .44, 1, 1],
        [.44, .56, 1, 2],
        [.56, .72, 2, 2],
        [.72, .84, 2, 3],
        [.84, 1, 3, 3],
      ];
      for (const [a, b, from, to] of segments) {
        if (p <= b || b === 1) {
          if (p < a) return from;
          if (from === to) return from;
          return from + (to - from) * smooth((p - a) / (b - a));
        }
      }
      return 3;
    }

    function update() {
      if (staticMode || !slides.length) return;
      measure();
      const rect = story.getBoundingClientRect();
      const travel = Math.max(1, story.offsetHeight - stage.offsetHeight);
      const p = clamp((top() - rect.top) / travel);
      const pos = progressPosition(p);

      const frac = Math.abs(pos - Math.round(pos));
      const washOpacity = Math.sin(Math.PI * frac) * .025;
      stage.style.setProperty("--lz-wash", washOpacity.toFixed(3));

      slides.forEach((slide, index) => {
        const delta = pos - index;
        const direction = Number(slide.dataset.lzDir || 0);
        const active = Math.round(pos) === index;
        let x = 0;
        let scale = 1;
        let mask = "";
        let filter = "";

        if (index === 0) {
          // The group is the base sheet. Once passed, it recedes under the
          // incoming portrait and dims slightly.
          if (delta > 0) {
            scale = 1 - Math.min(.035, delta * .02);
            filter = `brightness(${(1 - Math.min(.14, delta * .08)).toFixed(3)})`;
          }
        } else if (delta <= 0) {
          // The incoming sheet is revealed by a soft directional mask, so the
          // old and new text never ghost over each other at the midpoint.
          const reveal = clamp(1 + delta);
          const edge = 9;
          const stop = reveal * 100;
          if (reveal < .999) {
            mask = direction < 0
              ? `linear-gradient(90deg, #000 0%, #000 ${Math.max(0, stop - edge)}%, transparent ${stop}%, transparent 100%)`
              : `linear-gradient(90deg, transparent 0%, transparent ${100 - stop}%, #000 ${Math.min(100, 100 - stop + edge)}%, #000 100%)`;
          }
          x = (1 - reveal) * (direction < 0 ? -4 : 4);
          scale = .985 + .015 * reveal;
        } else {
          // Covered sheet: keep it still and let it darken as it recedes.
          scale = 1 - Math.min(.035, delta * .02);
          filter = `brightness(${(1 - Math.min(.14, delta * .08)).toFixed(3)})`;
        }

        slide.style.opacity = "1";
        slide.style.transform = `translate3d(${x.toFixed(2)}%,0,0) scale(${scale.toFixed(3)})`;
        slide.style.filter = filter;
        slide.style.maskImage = mask;
        slide.style.webkitMaskImage = mask;
        slide.style.pointerEvents = active ? "auto" : "none";
        slide.style.zIndex = String(10 + index);

        // Let the portrait/card lead the wipe. Copy appears only after the
        // image is substantially revealed, so old and new text never mix.
        const copy = slide.querySelector(".lz-copy") || slide.querySelector(".lz-group-copy");
        if (copy) {
          let copyOpacity = 1;
          let copyLift = 0;
          if (index === 0) {
            copyOpacity = delta > 0 ? clamp(1 - delta * 2.2) : 1;
          } else if (delta <= 0) {
            const reveal = clamp(1 + delta);
            copyOpacity = smooth(clamp((reveal - .54) / .46));
            copyLift = (1 - reveal) * 10;
          } else {
            copyOpacity = clamp(1 - delta * 2.4);
          }
          copy.style.opacity = copyOpacity.toFixed(3);
          copy.style.transform = `translateY(${copyLift.toFixed(2)}px)`;
          copy.style.pointerEvents = copyOpacity > .5 ? "auto" : "none";
        }
        slide.classList.toggle("is-current", active);
      });

      if (progressFill) progressFill.style.transform = `scaleY(${clamp(pos / 3).toFixed(4)})`;
      const active = Math.round(pos);
      story.classList.toggle("is-profile", active > 0);
      markers.forEach((marker, index) => marker.classList.toggle("is-active", index === active));
      if (cue) {
        cue.style.opacity = String(clamp(1 - pos * 4));
        cue.style.visibility = pos > .22 ? "hidden" : "visible";
      }
    }

    function schedule() {
      if (frame || staticMode) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        update();
      });
    }

    function refreshSlideRefs() {
      slides = [...track.querySelectorAll(".lz-slide")];
      markers = progressList ? [...progressList.querySelectorAll("li")] : [];
    }

    async function rebuild() {
      const next = effectivePresentation();
      presentation = await resolveImages(next);
      const cohort = window.JetroAngkatan && window.JetroAngkatan.cohort;
      liveSig = JSON.stringify(cohort?.leadershipPresentation || null);
      buildSlides(track, presentation);
      refreshSlideRefs();
      setStatic(reduced.matches);
      if (!staticMode) update();
    }

    async function refreshLive() {
      if (document.hidden || $(".lz-editor-dialog[open]")) return;
      const bridge = window.JH_SUPABASE;
      const cohort = window.JetroAngkatan && window.JetroAngkatan.cohort;
      if (!bridge?.authFetch || !cohort) return;
      try {
        const response = await bridge.authFetch("/rest/v1/angkatan_state?id=eq.main&select=data,updated_at");
        if (!response.ok) return;
        const rows = await response.json();
        const row = Array.isArray(rows) ? rows[0] : null;
        const remote = row?.data?.cohorts?.find((item) => item.id === cohort.id);
        if (!remote) return;
        const sig = JSON.stringify(remote.leadershipPresentation || null);
        if (sig === liveSig) return;
        cohort.leadershipPresentation = remote.leadershipPresentation;
        await rebuild();
      } catch (e) {}
    }

    function syncMode() {
      const shouldStatic = reduced.matches;
      if (shouldStatic === staticMode) {
        if (!staticMode) schedule();
        return;
      }
      setStatic(shouldStatic);
      if (!shouldStatic) schedule();
    }

    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        story.classList.add("is-inview");
        schedule();
      }
    }, { threshold: 0 }).observe(story);

    new ResizeObserver(() => {
      if (!staticMode) {
        measure();
        schedule();
      }
    }).observe(stage);

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", syncMode);
    reduced.addEventListener?.("change", syncMode);

    let rebuildTimer = 0;
    let pendingRebuild = false;
    function scheduleRebuild() {
      if (story.dataset.leadersReady !== "1") {
        pendingRebuild = true;
        return;
      }
      pendingRebuild = false;
      clearTimeout(rebuildTimer);
      rebuildTimer = window.setTimeout(() => {
        if (!$(".lz-editor-dialog[open]")) rebuild();
      }, 120);
    }
    window.addEventListener("jh:angkatan-data", scheduleRebuild);
    window.addEventListener("jh:angkatan-render", scheduleRebuild);

    rebuild().then(() => {
      story.dataset.leadersReady = "1";
      delete story.dataset.leadersStarting;
      if (editBtn && canManage()) {
        editBtn.hidden = false;
        editBtn.addEventListener("click", () => openEditor(presentation, rebuild));
      }
      measure();
      update();
      // The archive state may arrive just after jh:unlocked on a fresh load.
      if (pendingRebuild) {
        pendingRebuild = false;
        scheduleRebuild();
      } else {
        window.setTimeout(scheduleRebuild, 350);
      }
      window.setInterval(refreshLive, 15000);
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) refreshLive();
      });
      window.addEventListener("focus", refreshLive);
    });
  }

  function boot() {
    if (document.body.classList.contains("jh-ready")) init();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
  document.addEventListener("jh:unlocked", init);
})();
