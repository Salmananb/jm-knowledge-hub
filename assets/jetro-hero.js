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
  const wheelNav = story.querySelector("#jxWheelNav");
  const wheelLabel = story.querySelector("#jxWheelLabel");
  const wheelCount = story.querySelector("#jxWheelCount");
  const wheelPrev = story.querySelector("#jxWheelPrev");
  const wheelNext = story.querySelector("#jxWheelNext");
  const topbar = document.querySelector(".topbar");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  const TITLE = "Jetro in Motion";
  const NUM_WORDS = ["Nol", "Satu", "Dua", "Tiga", "Empat", "Lima", "Enam", "Tujuh", "Delapan", "Sembilan", "Sepuluh", "Sebelas", "Dua belas"];
  const MORPH_AT = 1.9;
  const MORPH_STEP = 0.22;
  const INTRO_END = MORPH_AT + MORPH_STEP * TITLE.length;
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
  const pad = (v) => String(v).padStart(2, "0");
  const eInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const eGlide = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);
  const eOut = (t) => 1 - Math.pow(1 - t, 3);
  const backOut = (t, s) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
  const RAD = Math.PI / 180;

  let cards = [];
  let signature = "";
  let geo = null;
  let startedAt = 0;
  let introDone = false;
  let visible = true;
  let frame = 0;
  let lastTime = 0;
  let manualRot = 0;
  let wheelActive = false;
  let activeIndex = -1;
  let wheelItems = [];
  let wheelDrag = null;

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

  let word = 0;
  processBlock.querySelectorAll(".jx-line").forEach((line) => {
    const nodes = [...line.childNodes].flatMap((node) => {
      if (node.nodeType !== Node.TEXT_NODE) return [node];
      return node.textContent.split(/(\s+)/).filter(Boolean).map((part) => {
        if (!part.trim()) return document.createTextNode(" ");
        const span = document.createElement("span");
        span.textContent = part;
        return span;
      });
    });
    line.replaceChildren(...nodes);
    line.querySelectorAll(":scope > *").forEach((el) => {
      el.classList.add("jx-w");
      el.style.setProperty("--d", `${(word++ * 0.11).toFixed(2)}s`);
    });
  });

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
    wheelItems = items;
    manualRot = 0;
    activeIndex = -1;
    wheelActive = false;
    story.classList.remove("is-wheel");
    cards.forEach((card) => card.el.classList.remove("is-active"));
    const countLead = processBlock.querySelector(".jx-line b");
    if (countLead) countLead.textContent = items.length ? NUM_WORDS[items.length] || String(items.length) : "Nol";
    chip.innerHTML = items[0]?.photo ? `<img src="${esc(items[0].photo)}" alt="">` : "";
    chip.style.setProperty("--accent", items[0]?.color || "#0B2A5B");
    if (sub) {
      sub.textContent = cohort?.available
        ? [cohort.name, cohort.period, `${cohort.members.length} anggota`].filter(Boolean).join(" · ")
        : "Data angkatan belum tersedia";
    }
    schedule();
  }

  function updateWheelNav(index) {
    const item = wheelItems[index];
    if (wheelLabel) wheelLabel.textContent = item?.name || "Divisi";
    if (wheelCount) {
      wheelCount.textContent = wheelItems.length
        ? `${pad(index + 1)} / ${pad(wheelItems.length)}`
        : "00 / 00";
    }
  }

  /* -------------------------------------------------------------- geometry */

  function measure() {
    story.style.setProperty("--jx-top", `${topbar?.offsetHeight || 0}px`);
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!W || !H) return;
    const mobile = (W < 820 && W < H * 1.1) || (H < 500 && W < 1100);
    story.classList.toggle("is-mobile", mobile);

    let hfs = mobile ? Math.min(W * 0.12, H * 0.09) : Math.min(W * 0.074, H * 0.135);
    const pfs = mobile ? Math.min(W * 0.085, 40) : Math.min(W * 0.0335, H * 0.062);
    const cw = mobile ? Math.min(W * 0.56, H * 0.46, 260) : Math.min(W / 1440, H / 780) * 218;
    const set = (name, value) => story.style.setProperty(name, `${value}px`);
    set("--sh", H);
    set("--hfs", hfs);
    set("--pfs", pfs);
    set("--cw", cw);
    if (title.offsetWidth > W * 0.92) {
      hfs *= (W * 0.92) / title.offsetWidth;
      set("--hfs", hfs);
    }
    const ic = hfs * 0.62;
    set("--ic", ic);

    geo = {
      W,
      H,
      mobile,
      cw,
      ch: cw * 1.32,
      hfs,
      ic,
      textBottom: processBlock.offsetTop + processBlock.offsetHeight,
    };
    schedule();
  }

  // Poses are the card centre in stage pixels, rotation in degrees, scale of --cw.
  // Formulas follow the "Tides in Motion" reference, adapted from 12 cards to 9.

  // Angle between neighbours: the chord stays 1.05 card widths.
  const stepFor = (R, width) => 2 * Math.asin(Math.min(0.95, (1.05 * width) / (2 * R)));

  function fanPose(i, n) {
    const { W, H, mobile, cw } = geo;
    // The reference arc holds six cards; nine fit it on desktop at 0.72 width.
    const s = mobile ? 1 : 0.72;
    const R = mobile ? W * 1.35 : (1250 * W) / 1440;
    const angle = (i - (n - 1) / 2) * stepFor(R, cw * s);
    return {
      x: W * 0.5 + R * Math.sin(angle),
      y: H * 0.86 + R * (1 - Math.cos(angle)) + (mobile ? cw * 0.2 : 0),
      r: angle / RAD,
      s,
      o: 1,
      z: i,
    };
  }

  // [x, y] as fractions of the stage, then rotation. The last three are Jetro's.
  const SCATTER = {
    desktop: [
      [0.08, 0.46, -20], [0.2, 0.86, -12], [0.8, 0.84, 14], [0.38, 1.04, -8], [0.92, 0.42, 16],
      [0.62, 1.04, 9], [0.09, 0.17, -9], [0.91, 0.17, 11], [0.5, 0.9, -4],
    ],
    mobile: [
      [0.06, 0.6, -20], [0.45, 0.66, 12], [0.94, 0.6, 16], [0.22, 0.93, -14], [0.72, 0.96, 9],
      [0.5, 1.3, 0], [0.27, 0.79, -7], [0.76, 0.8, 10], [0.5, 0.88, -3],
    ],
  };

  // Lowest-allowed centre for a card that sits under the process copy.
  const belowText = (y) => Math.max(y, geo.textBottom + geo.ch * 0.6);

  function scatterPose(i) {
    const { W, H, mobile, ch } = geo;
    const [fx, fy, r] = SCATTER[mobile ? "mobile" : "desktop"][i % 9];
    const y = fy > 0.6 ? belowText(fy * H) : Math.max(fy * H, ch * 0.5 + 8);
    return { x: fx * W, y, r, s: 1, o: 1, z: i };
  }

  function pilePose(i) {
    const { W, H, cw } = geo;
    return {
      x: W * 0.5 + ((i % 3) - 1) * cw * 0.08,
      y: belowText(H * 0.62) + (((i * 7) % 5) - 2) * cw * 0.04,
      r: (i % 2 ? 1 : -1) * (4 + i * 1.3),
      s: 1,
      o: 1,
      z: i,
    };
  }

  function wheelPose(i, n, rot) {
    const { W, H, mobile, cw } = geo;
    const R = mobile ? W * 1.2 : (900 * W) / 1440;
    // slot = ((i + rot) mod n) - 4, with the wrap moved half a slot out of view.
    const slot = mod(i + rot + 0.5, n) - n / 2;
    const angle = slot * stepFor(R, cw);
    const degrees = angle / RAD;
    return {
      x: W * 0.5 + R * Math.sin(angle),
      y: belowText(H * (mobile ? 0.64 : 0.66)) + R * (1 - Math.cos(angle)),
      r: degrees,
      s: 1,
      o: (1 - seg(Math.abs(degrees), 60, 62)) * (1 - seg(Math.abs(slot), n / 2 - 0.35, n / 2)),
      z: 20 - Math.round(Math.abs(slot)),
    };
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

  // [time, x % of stage width, y % of stage height]; the last leg lands on slot one.
  const FLIGHT = [
    [0.33, -3, 73], [0.45, 4, 71], [0.6, 13, 65], [0.7, 22, 55], [0.8, 31, 44],
    [0.87, 32.5, 47.5], [0.93, 26, 48], [1, 21.5, 45], [1.07, 22.5, 51.5], [1.15, 27, 52],
  ];
  const LANDING = 1.27;

  function flightAt(points, t) {
    let i = 0;
    while (i < points.length - 2 && t > points[i + 1][0]) i += 1;
    const u = seg(t, points[i][0], points[i + 1][0]);
    const [p0, p1, p2, p3] = [i - 1, i, i + 1, i + 2].map((k) => points[clamp(k, 0, points.length - 1)]);
    return [1, 2].map(
      (k) =>
        0.5 *
        (2 * p1[k] +
          (p2[k] - p0[k]) * u +
          (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u +
          (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u)
    );
  }

  const lettersLeft = (shown) => TITLE.slice(shown).replace(/ /g, "").length;

  // Letters shown plus the icons still waiting are kept as one centred group.
  function rowLayout(shown) {
    const gap = geo.ic * 0.2;
    const left = Math.ceil((ICONS.length * lettersLeft(shown)) / lettersLeft(0));
    const last = letters.get(shown - 1) || letters.get(shown - 2);
    const space = shown && !letters.has(shown - 1) ? geo.hfs * 0.22 : 0;
    // A translated .jx-word becomes the offsetParent of its letters.
    const wordLeft = last && last.offsetParent !== title ? last.offsetParent.offsetLeft : 0;
    const prefix = last ? wordLeft + last.offsetLeft + last.offsetWidth + space : 0;
    const start = shown ? prefix + gap * 1.6 : 0;
    const width = left ? start + left * geo.ic + (left - 1) * gap : prefix;
    return { left, start, shift: (title.offsetWidth - width) / 2 };
  }

  const iconX = (row, index) =>
    row.shift + row.start + (index - (ICONS.length - row.left)) * geo.ic * 1.2 + geo.ic / 2;

  function placeIcon(icon, x, y, transform = "", opacity = 1) {
    icon.style.transform = `translate(${x - geo.ic / 2}px, ${y - geo.ic / 2}px) ${transform}`;
    icon.style.opacity = String(opacity);
  }

  function drawIntro(t) {
    if (t >= INTRO_END) {
      letters.forEach((el) => {
        el.style.clipPath = "";
        el.classList.add("is-on");
      });
      title.style.setProperty("--jx-shift", "0px");
      introDone = true;
      story.classList.add("is-settled");
      return;
    }
    story.classList.remove("is-settled");
    const step = Math.floor((t - MORPH_AT) / MORPH_STEP);
    const morphing = step >= 0;
    const q = morphing ? (t - MORPH_AT) / MORPH_STEP - step : 0;
    const before = rowLayout(Math.max(0, step));
    const after = morphing ? rowLayout(step + 1) : before;
    const glide = eOut(q);
    const shift = lerp(before.shift, after.shift, glide);
    const midY = title.offsetHeight / 2;
    title.style.setProperty("--jx-shift", `${shift}px`);

    letters.forEach((el, index) => {
      const shown = morphing && index <= step;
      el.classList.toggle("is-on", shown);
      el.style.clipPath = shown && index === step ? `inset(-20% ${100 - seg(q, 0.32, 0.9) * 100}% -20% 0)` : "";
    });

    icons.forEach((icon, index) => {
      if (index < ICONS.length - before.left) {
        icon.style.opacity = "0";
        return;
      }
      if (index < ICONS.length - after.left) {
        // This icon squashes into an ink stroke and makes way for the letter.
        const squash = seg(q, 0, 0.45);
        const spin = -28 * squash - 62 * seg(q, 0.45, 1);
        placeIcon(
          icon,
          iconX(before, index) - before.shift + shift,
          midY,
          `rotate(${spin}deg) scale(${1 + 0.25 * squash}, ${1 - 0.84 * squash})`,
          1 - seg(q, 0.45, 1)
        );
        icon.style.filter = `brightness(${1 - squash})`;
        return;
      }
      icon.style.filter = "";
      const x = lerp(iconX(before, index), iconX(after, index), glide);
      if (index > 0) {
        const from = LANDING + 0.03 + (index - 1) * 0.07;
        placeIcon(icon, x, midY, `scale(${backOut(seg(t, from, from + 0.32), 1.7)})`, seg(t, from, from + 0.12));
        return;
      }
      if (t >= LANDING) {
        placeIcon(icon, x, midY);
        return;
      }
      // The car flies the reference loop in stage space and parks in slot one.
      const { W, H } = geo;
      const points = FLIGHT.map(([at, px, py]) => [at, (px / 100) * W - title.offsetLeft, (py / 100) * H - title.offsetTop]);
      points.push([LANDING, x, midY]);
      const [cx, cy] = flightAt(points, t);
      const [nx, ny] = flightAt(points, Math.min(LANDING, t + 0.02));
      const heading = Math.atan2(ny - cy, nx - cx) / RAD;
      const flip = Math.abs(heading) > 90 && t < 1.18 ? -1 : 1;
      const tilt = clamp(flip < 0 ? heading - Math.sign(heading) * 180 : heading, -28, 28) * (1 - seg(t, 1.15, LANDING));
      placeIcon(icon, cx, cy, `rotate(${tilt}deg) scaleX(${flip})`, t >= FLIGHT[0][0] ? 1 : 0);
    });
  }

  /* ----------------------------------------------------------------- frame */

  // When each card starts rising from below the screen, in seconds.
  const RISE_AT = [0.63, 0.7, 0.6, 0.8, 0.86, 0.53, 0.66, 0.76, 0.9];

  function draw(now) {
    frame = 0;
    if (!geo) return;
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 1 / 60;
    lastTime = now;
    const still = reduced.matches;
    const live = Boolean(startedAt) || still;
    const t = still ? INTRO_END : startedAt ? (now - startedAt) / 1000 : 0;
    if (!introDone && live) drawIntro(t);

    const p = progress();
    const n = cards.length;

    const wheelNow = p >= 0.55 && wheelItems.length > 0;
    if (wheelNow !== wheelActive) {
      wheelActive = wheelNow;
      story.classList.toggle("is-wheel", wheelNow);
    }

    const scrollRot = n ? -n * eInOut(seg(p, 0.62, 0.92)) : 0;
    const rot = scrollRot + manualRot;

    if (wheelNow && n) {
      const nextActive = mod(Math.round(n / 2 - 0.5 - rot), n);
      if (nextActive !== activeIndex) {
        activeIndex = nextActive;
        updateWheelNav(nextActive);
        cards.forEach((card, index) => card.el.classList.toggle("is-active", index === nextActive));
      }
    } else if (activeIndex !== -1) {
      activeIndex = -1;
      cards.forEach((card) => card.el.classList.remove("is-active"));
    }

    hero.style.opacity = String(1 - seg(p, 0, 0.08));
    hero.style.visibility = p >= 0.08 ? "hidden" : "";
    // The headline is gone before it reaches the top bar.
    const clear = title.getBoundingClientRect().top - (topbar?.offsetHeight || 0);
    title.style.opacity = String(still || p === 0 ? 1 : seg(clear, geo.hfs * 0.55, geo.hfs * 1.9));

    const shown = seg(p, 0.12, 0.18);
    processBlock.style.opacity = String(shown);
    processBlock.style.visibility = shown ? "visible" : "hidden";
    processBlock.classList.toggle("is-revealed", p >= 0.12);

    const toScatter = eInOut(seg(p, 0.01, 0.16));
    const toPile = eInOut(seg(p, 0.3, 0.45));
    const toWheel = eGlide(seg(p, 0.45, 0.62));
    let moving = false;

    cards.forEach((card, i) => {
      let target = mix(fanPose(i, n), scatterPose(i), toScatter);
      if (toPile) target = mix(target, pilePose(i), toPile);
      if (toWheel) target = mix(target, wheelPose(i, n, rot), toWheel);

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

      const at = RISE_AT[i % RISE_AT.length];
      const rise = still ? 1 : backOut(seg(t, at, at + 0.7), 1.15);
      const y = lerp(geo.H + geo.cw * 1.2, next.y, rise);
      const r = next.r + 8 * (1 - rise);
      const style = card.el.style;
      style.transform = `translate3d(${next.x - geo.cw / 2}px, ${y - geo.ch / 2}px, 0) rotate(${r}deg) scale(${next.s})`;
      style.opacity = String(live ? next.o : 0);
      style.visibility = live && next.o >= 0.03 ? "visible" : "hidden";
      style.zIndex = String(next.z);
    });

    if (visible && (moving || (startedAt && !introDone))) schedule();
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
    wheelDrag = wheelActive
      ? { id: event.pointerId, x: event.clientX, y: event.clientY, base: manualRot, moved: false }
      : null;
  });
  cardLayer.addEventListener("pointermove", (event) => {
    if (!wheelDrag || wheelDrag.id !== event.pointerId || !wheelActive) return;
    const dx = event.clientX - wheelDrag.x;
    const dy = event.clientY - wheelDrag.y;
    if (!wheelDrag.moved && Math.abs(dx) < 6) return;
    if (Math.abs(dx) <= Math.abs(dy)) return;
    wheelDrag.moved = true;
    try {
      cardLayer.setPointerCapture?.(event.pointerId);
    } catch (error) {
      /* synthetic pointer */
    }
    manualRot = wheelDrag.base + dx * 0.005;
    schedule();
  });
  const endWheelDrag = () => {
    if (wheelDrag?.moved) {
      manualRot = Math.round(manualRot);
      schedule();
    }
    wheelDrag = null;
  };
  cardLayer.addEventListener("pointerup", endWheelDrag);
  cardLayer.addEventListener("pointercancel", endWheelDrag);
  cardLayer.addEventListener("wheel", (event) => {
    if (!wheelActive) return;
    if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
    event.preventDefault();
    manualRot -= event.deltaX * 0.004;
    schedule();
  }, { passive: false });
  cardLayer.addEventListener("keydown", (event) => {
    if (!wheelActive) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      manualRot -= 1;
      schedule();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      manualRot += 1;
      schedule();
    }
  });
  wheelPrev?.addEventListener("click", () => {
    if (!wheelActive) return;
    manualRot += 1;
    schedule();
  });
  wheelNext?.addEventListener("click", () => {
    if (!wheelActive) return;
    manualRot -= 1;
    schedule();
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
