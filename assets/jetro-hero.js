/* Jetro Hub — "Jetro in Motion" hero.
   Title assembled from toll-road pixel icons, then nine division cards that go
   fan → scatter → pile → wheel as the section scrolls. Native scroll only. */
(() => {
  "use strict";

  const story = document.getElementById("angkatanTop");
  if (!story || !story.classList.contains("jx-story")) return;

  const stage = story.querySelector(".jx-stage");
  const hero = story.querySelector(".jx-hero");
  const title = story.querySelector(".jx-title");
  const processBlock = story.querySelector(".jx-process");
  const cardLayer = story.querySelector(".jx-cards");
  const chip = story.querySelector("#jxChip");
  const sub = story.querySelector("#jxSub");
  const topbar = document.querySelector(".topbar");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  const TITLE = "Jetro in Motion";
  const MORPH_AT = 1.9;
  const MORPH_STEP = 0.22;
  const INTRO_END = MORPH_AT + MORPH_STEP * TITLE.length;
  // Character span each icon stands in for before the letters take over.
  const ICON_GROUPS = [[0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 12], [13, 14]];
  const COLORS = { k: "#0B2A5B", b: "#7DA3BB", w: "#FFFFFF", y: "#F5C400" };
  const ICONS = [
    // car
    [".........", "...kkkk..", "..kbbkbk.", ".kbbbkbbk", "kkkkkkkkk", "kyyyyyyyk", "kkkkkkkkk", ".kwk.kwk.", "..k...k.."],
    // toll gate
    ["kkkkkkkkk", "kyyyyyyyk", "kkkkkkkkk", ".k..k..k.", ".k..k..k.", ".kyyyy.k.", ".k..k..k.", ".k..k..k.", "kkkkkkkkk"],
    // road sign
    ["....k....", "...kyk...", "..kykyk..", ".kyykyyk.", "kyyykyyyk", ".kyyyyyk.", "..kykyk..", "...kyk...", "....k...."],
    // traffic cone
    ["....k....", "...kyk...", "...kyk...", "..kwwwk..", "..kyyyk..", ".kwwwwwk.", ".kyyyyyk.", "kkkkkkkkk", "........."],
    // bridge
    [".k.....k.", ".kk...kk.", ".k.k.k.k.", ".k..k..k.", ".k.b.b.k.", "kkkkkkkkk", ".k.....k.", "bkbbbbbkb", "bbbbbbbbb"],
    // truck
    [".........", "kkkkkk...", "kwwwwk...", "kwwwwkkk.", "kwwwwkbkk", "kkkkkkkkk", "kyyyyyyyk", ".kwk..kwk", "..k....k."],
    // sun
    ["....k....", ".k.....k.", "...kkk...", "..kyyyk..", "k.kyyyk.k", "..kyyyk..", "...kkk...", ".k.....k.", "....k...."],
  ];

  const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const seg = (v, from, to) => clamp((v - from) / (to - from));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mod = (v, n) => ((v % n) + n) % n;
  const eInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const eGlide = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);
  const eOut = (t) => 1 - Math.pow(1 - t, 3);
  const RAD = Math.PI / 180;

  let cards = [];
  let signature = "";
  let geo = null;
  let startedAt = 0;
  let introDone = false;
  let visible = true;
  let frame = 0;
  let lastTime = 0;

  /* ---------------------------------------------------------------- markup */

  function iconSvg(rows) {
    const cells = rows
      .flatMap((row, y) =>
        [...row].map((key, x) =>
          COLORS[key] ? `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${COLORS[key]}"/>` : ""
        )
      )
      .join("");
    return `<svg viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true">${cells}</svg>`;
  }

  const words = TITLE.split(" ");
  let charIndex = 0;
  title.innerHTML =
    words
      .map((word) => {
        const letters = [...word]
          .map((letter) => `<span class="jx-ch" data-i="${charIndex++}">${letter}</span>`)
          .join("");
        charIndex += 1;
        return `<span class="jx-word" aria-hidden="true">${letters}</span>`;
      })
      .join(" ") + ICONS.map((rows) => `<span class="jx-ic">${iconSvg(rows)}</span>`).join("");
  const letters = new Map([...title.querySelectorAll(".jx-ch")].map((el) => [Number(el.dataset.i), el]));
  const icons = [...title.querySelectorAll(".jx-ic")];

  const esc = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const safeColor = (value) => (/^#[0-9a-f]{3,8}$/i.test(String(value || "")) ? value : "#0F766E");
  const photoOf = (member) => (member && window.JetroAngkatan?.photoSrc?.(member)) || "";
  const hasPhoto = (member) => Boolean(member && (member.photoPath || member.thumbPath || photoOf(member)));

  function divisionData() {
    const cohort = window.JetroAngkatan?.cohort;
    if (!cohort?.available) return { cohort, items: [] };
    const byId = new Map(cohort.members.map((member) => [member.id, member]));
    const items = cohort.divisions.map((division) => {
      const members = (division.memberIds || []).map((id) => byId.get(id)).filter(Boolean);
      const lead = byId.get(division.leadId);
      const spotlight = hasPhoto(lead) ? lead : members.find(hasPhoto) || lead || members[0];
      return {
        id: division.id,
        name: division.name,
        color: safeColor(division.color),
        count: members.length,
        photo: photoOf(spotlight),
      };
    });
    return { cohort, items };
  }

  function renderCards() {
    const { cohort, items } = divisionData();
    const next = JSON.stringify([cohort?.id, items]);
    if (next === signature) return;
    signature = next;
    cardLayer.innerHTML = items
      .map((item) => {
        const initials = item.name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2);
        const art = item.photo
          ? `<img src="${esc(item.photo)}" alt="" decoding="async" draggable="false">`
          : `<span class="jx-fallback">${esc(initials)}</span>`;
        return `<button type="button" class="jx-card" data-division-id="${esc(item.id)}" style="--accent:${item.color}"
            aria-label="Buka divisi ${esc(item.name)}, ${item.count} anggota">
          <span class="jx-face">
            <span class="jx-photo">${art}</span>
            <span class="jx-strip"><b>${esc(item.name)}</b><small>${String(item.count).padStart(2, "0")} anggota</small></span>
          </span>
        </button>`;
      })
      .join("");
    cards = [...cardLayer.children].map((el) => ({ el, now: null }));
    chip.innerHTML = items[0]?.photo ? `<img src="${esc(items[0].photo)}" alt="">` : "";
    chip.style.setProperty("--accent", items[0]?.color || "#0B2A5B");
    if (sub) {
      sub.textContent = cohort?.available
        ? [cohort.name, cohort.period, `${cohort.members.length} anggota`].filter(Boolean).join(" · ")
        : "Data angkatan belum tersedia";
    }
    schedule();
  }

  /* -------------------------------------------------------------- geometry */

  function measure() {
    story.style.setProperty("--jx-top", `${topbar?.offsetHeight || 0}px`);
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!W || !H) return;
    const mobile = W < 820 && W < H * 1.1;
    story.classList.toggle("is-mobile", mobile);

    let hfs = mobile ? clamp(W * 0.122, 32, 64) : clamp(W * 0.088, 44, 128);
    const cw = Math.round(mobile ? clamp(W * 0.38, 130, 200) : clamp(W * 0.17, 150, 230));
    const pfs = Math.round(mobile ? clamp(W * 0.08, 24, 40) : clamp(Math.min(W * 0.045, H * 0.075), 22, 60));
    story.style.setProperty("--hfs", `${hfs}px`);
    story.style.setProperty("--ic", `${hfs * 0.74}px`);
    story.style.setProperty("--pfs", `${pfs}px`);
    story.style.setProperty("--cw", `${cw}px`);
    const titleWidth = [...title.querySelectorAll(".jx-word")].reduce((sum, w) => sum + w.offsetWidth, hfs * 0.5);
    if (titleWidth > W * 0.92) {
      hfs *= (W * 0.92) / titleWidth;
      story.style.setProperty("--hfs", `${hfs}px`);
      story.style.setProperty("--ic", `${hfs * 0.74}px`);
    }

    geo = { W, H, mobile, cw, ch: cw * 1.32, ph: processBlock.offsetHeight };
    placeIcons();
    schedule();
  }

  function placeIcons() {
    ICON_GROUPS.forEach(([from, to], index) => {
      const first = letters.get(from) || letters.get(from + 1);
      const last = letters.get(to) || letters.get(to - 1);
      const left = first.offsetLeft;
      const right = last.offsetLeft + last.offsetWidth;
      const icon = icons[index];
      icon.dataset.x = String((left + right) / 2);
      icon.dataset.y = String(first.offsetTop + first.offsetHeight / 2);
      icon.style.left = `${(left + right) / 2}px`;
      icon.style.top = `${first.offsetTop + first.offsetHeight / 2}px`;
    });
  }

  // Every pose is the card centre in stage pixels, rotation in degrees, scale of --cw.
  function fanPose(i, n) {
    const { W, H, mobile, cw, ch } = geo;
    const width = mobile ? clamp(W * 0.2, 80, 150) : Math.min(200, W * 0.135, H * 0.22);
    const s = width / cw;
    const spacing = Math.min(width * 0.93, (W * 1.02 - width) / Math.max(1, n - 1));
    const R = W * (mobile ? 1.8 : 1.6);
    const angle = (i - (n - 1) / 2) * (spacing / R);
    const cy = H - (ch * s) / 2 - Math.min(mobile ? 44 : 78, H * 0.09) + R;
    return { x: W / 2 + R * Math.sin(angle), y: cy - R * Math.cos(angle), r: angle / RAD, s, o: 1, z: i };
  }

  // Cards ring the process copy: a row above it and a row below it.
  function scatterPose(i, n) {
    const { W, H, mobile, cw, ph } = geo;
    const band = (H - ph) / 2;
    // The divisor leaves room for the tilt so a rotated corner never reaches the copy.
    const height = Math.max(56, Math.min((band - 24) / 1.15, (mobile ? W * 0.3 : cw * 0.82) * 1.32));
    const s = height / geo.ch;
    const topCount = Math.ceil(n / 2);
    const top = i < topCount;
    const count = top ? topCount : n - topCount;
    const slot = top ? i : i - topCount;
    const edge = (cw * s) / 2 + 10;
    const spread = top ? slot / Math.max(1, count - 1) : (slot + 0.5) / count;
    const jitter = [0, -9, 7, -5, 10, -8, 6, -10, 8][i % 9];
    const x = lerp(edge, W - edge, spread);
    const y = top ? band / 2 + jitter * 0.4 : H - band / 2 + jitter * 0.4;
    return { x, y, r: jitter, s, o: 1, z: i };
  }

  function wheelLayout() {
    const { W, H, mobile, cw, ch, ph } = geo;
    const textTop = Math.max(16, H * 0.06);
    const room = H - (textTop + ph + 24) - 12;
    const s = Math.min(1, room / ch);
    const width = cw * s;
    const R = Math.max(width * 3.1, W * (mobile ? 0.9 : 0.42));
    const step = Math.max(16, (2 * Math.asin(Math.min(0.9, (width * 1.1) / (2 * R)))) / RAD);
    const top = Math.max(textTop + ph + 24 + (ch * s) / 2, Math.min(H * 0.66, H - (ch * s) / 2 - 12));
    return { textTop, s, R, step, top };
  }

  function wheelPose(i, n, rot, wheel) {
    const slot = mod(i + rot + Math.floor(n / 2), n) - Math.floor(n / 2);
    const angle = slot * wheel.step;
    return {
      x: geo.W / 2 + wheel.R * Math.sin(angle * RAD),
      y: wheel.top + wheel.R * (1 - Math.cos(angle * RAD)),
      r: angle,
      s: wheel.s,
      o: 1 - seg(Math.abs(angle), 56, 64),
      z: 20 - Math.round(Math.abs(slot)),
    };
  }

  function pilePose(i, n, wheel) {
    const offset = i - (n - 1) / 2;
    return { x: geo.W / 2 + offset * 3, y: wheel.top, r: offset * 2.6, s: wheel.s * 0.95, o: 1, z: i };
  }

  const mix = (a, b, t) => ({
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    r: lerp(a.r, b.r, t),
    s: lerp(a.s, b.s, t),
    o: lerp(a.o, b.o, t),
    z: t < 0.5 ? a.z : b.z,
  });

  function progress() {
    if (reduced.matches) return 0;
    const rect = story.getBoundingClientRect();
    const travel = rect.height - stage.clientHeight;
    return travel > 0 ? clamp(((topbar?.offsetHeight || 0) - rect.top) / travel) : 0;
  }

  /* ----------------------------------------------------------------- intro */

  function catmull(points, t) {
    const count = points.length - 1;
    const i = Math.min(count - 1, Math.floor(t * count));
    const u = t * count - i;
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(count, i + 2)];
    const at = (k) =>
      0.5 *
      (2 * p1[k] +
        (p2[k] - p0[k]) * u +
        (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u +
        (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u);
    return [at(0), at(1)];
  }

  function drawIntro(t) {
    const done = t >= INTRO_END;
    letters.forEach((el, index) => {
      el.classList.toggle("is-on", done || t >= MORPH_AT + MORPH_STEP * index);
    });
    icons.forEach((icon, index) => {
      const gone = done || t >= MORPH_AT + MORPH_STEP * ICON_GROUPS[index][0];
      icon.classList.toggle("is-on", !gone && (index === 0 ? t >= 0.2 : t >= 0.5 + index * 0.18));
    });
    // The car flies a Catmull-Rom loop and parks in the first icon slot.
    const car = icons[0];
    const u = eInOut(seg(t, 0.2, 1.7));
    if (u >= 1 || done) {
      car.style.transform = "";
    } else {
      const endX = Number(car.dataset.x);
      const endY = Number(car.dataset.y);
      const { W, H } = geo;
      const path = [
        [-endX - W * 0.2, H * 0.16],
        [W * 0.16, H * 0.2],
        [W * 0.62, -H * 0.12],
        [W * 0.34, -H * 0.24],
        [0, 0],
      ];
      const [dx, dy] = catmull(path, u);
      const [nx, ny] = catmull(path, Math.min(1, u + 0.02));
      const heading = Math.atan2(ny - dy, nx - dx) / RAD;
      const flip = Math.abs(heading) > 90 ? -1 : 1;
      const tilt = clamp(flip < 0 ? heading - Math.sign(heading) * 180 : heading, -22, 22) * (1 - seg(u, 0.85, 1));
      // Coordinates are relative to the landing slot (endX, endY).
      car.style.transform = `translate(${dx}px, ${dy}px) rotate(${tilt}deg) scaleX(${u > 0.9 ? 1 : flip})`;
    }
    if (done) {
      introDone = true;
      story.classList.add("is-settled");
    }
  }

  /* ----------------------------------------------------------------- frame */

  function draw(now) {
    frame = 0;
    if (!geo) return;
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60;
    lastTime = now;
    const still = reduced.matches;
    const t = still ? INTRO_END : startedAt ? (now - startedAt) / 1000 : 0;
    if (!introDone && (startedAt || still)) drawIntro(t);

    const p = progress();
    const n = cards.length;
    const wheel = wheelLayout();

    hero.style.opacity = String(1 - seg(p, 0, 0.08));
    hero.style.visibility = p >= 0.08 ? "hidden" : "";
    const shown = seg(p, 0.12, 0.18);
    const lift = eInOut(seg(p, 0.3, 0.45));
    const centred = (geo.H - geo.ph) / 2;
    processBlock.style.opacity = String(shown);
    processBlock.style.visibility = shown ? "visible" : "hidden";
    processBlock.style.transform = `translateY(${lerp(centred, wheel.textTop, lift) + (1 - shown) * 18}px)`;

    const toScatter = eInOut(seg(p, 0.01, 0.16));
    const toPile = eInOut(seg(p, 0.3, 0.45));
    const toWheel = eGlide(seg(p, 0.45, 0.62));
    const rot = -3 * eInOut(seg(p, 0.62, 0.92));
    let moving = false;

    cards.forEach((card, i) => {
      let target = mix(fanPose(i, n), scatterPose(i, n), toScatter);
      if (toPile) target = mix(target, pilePose(i, n, wheel), toPile);
      if (toWheel) target = mix(target, wheelPose(i, n, rot, wheel), toWheel);

      const rise = still ? 1 : startedAt ? eOut(seg(t, 0.35 + i * 0.07, 1.25 + i * 0.07)) : 0;
      const snap = still || p < 0.002 || !card.now || (target.o === 0 && card.now.o < 0.03);
      const k = snap ? 1 : 1 - Math.pow(1 - (0.055 + (i % 4) * 0.008), dt * 60);
      const prev = card.now || target;
      const next = {
        x: lerp(prev.x, target.x, k),
        y: lerp(prev.y, target.y, k),
        r: lerp(prev.r, target.r, k),
        s: lerp(prev.s, target.s, k),
        o: lerp(prev.o, target.o, k),
        z: target.z,
      };
      card.now = next;
      if (Math.abs(next.x - target.x) + Math.abs(next.y - target.y) + Math.abs(next.r - target.r) > 0.2) moving = true;

      const y = next.y + (1 - rise) * (geo.H - next.y + geo.ch);
      const style = card.el.style;
      style.transform = `translate3d(${next.x - geo.cw / 2}px, ${y - geo.ch / 2}px, 0) rotate(${next.r}deg) scale(${next.s})`;
      style.opacity = String(startedAt || still ? next.o : 0);
      style.visibility = next.o < 0.03 || !(startedAt || still) ? "hidden" : "visible";
      style.zIndex = String(next.z);
    });

    if (visible && (moving || (startedAt && !introDone) || (startedAt && t < 2.2))) schedule();
    else lastTime = 0;
  }

  function schedule() {
    if (!frame && visible) frame = requestAnimationFrame(draw);
  }

  /* ---------------------------------------------------------------- wiring */

  function start() {
    if (startedAt || !window.JetroAngkatan?.cohort) return;
    renderCards();
    measure();
    startedAt = performance.now();
    schedule();
  }

  let unlockTimer = 0;
  function onUnlock() {
    if (window.JetroAngkatan?.state?.dataReady && document.body.classList.contains("jh-ready")) start();
    // Fallback in case the data event never arrives.
    else unlockTimer = unlockTimer || window.setTimeout(start, 1500);
  }

  document.addEventListener("jh:unlocked", onUnlock);
  window.addEventListener("jh:angkatan-data", () => {
    if (document.body.classList.contains("jh-ready")) window.setTimeout(start, 0);
  });
  window.addEventListener("jh:angkatan-render", renderCards);
  window.addEventListener("scroll", schedule, { passive: true });
  reduced.addEventListener?.("change", () => {
    cards.forEach((card) => (card.now = null));
    introDone = false;
    measure();
  });

  const resizer = new ResizeObserver(() => {
    cards.forEach((card) => (card.now = null));
    measure();
  });
  resizer.observe(stage);
  if (topbar) resizer.observe(topbar);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) schedule();
  }).observe(story);
  document.fonts?.ready.then(measure);

  // A scroll or drag that starts on a card must not open it.
  let pressed = null;
  cardLayer.addEventListener("pointerdown", (event) => {
    pressed = { x: event.clientX, y: event.clientY };
  });
  cardLayer.addEventListener("click", (event) => {
    const card = event.target.closest(".jx-card");
    if (!card) return;
    if (event.detail && pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 6) return;
    const id = card.dataset.divisionId;
    if (window.JetroDivisionHall?.open) window.JetroDivisionHall.open(id);
    else window.JetroAngkatan?.openDivisionDialog(id);
  });

  renderCards();
  measure();
  if (document.body.classList.contains("jh-ready")) onUnlock();
})();
