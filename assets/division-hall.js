import * as THREE from "./three.module.min.js";

/* ==========================================================================
   JETRO Division Hall
   Overlay berisi koridor melengkung: setiap bingkai adalah satu anggota dari
   divisi yang dipilih. Scroll / geser untuk berjalan, klik bingkai untuk
   mendekat, klik lagi untuk membuka profil. Tanpa WebGL: tampilan daftar.
   Dimuat lazy oleh jh.html; data dan foto datang dari window.JetroAngkatan.
   ========================================================================== */

const TAU = Math.PI * 2;
const HALF = Math.PI / 2;
const OUTER = 18;
const INNER = 12.2;
const WALL = 6.2;
const PW = 1.36;
const PH = 1.83;
const PY = 1.95;
const DARK = 0x05070f;
const CREAM = "#F2ECE2";
const INK = "#071A36";
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");
const SMALL = window.matchMedia(
  "(max-width: 819px), (orientation: portrait) and (max-width: 1100px), (orientation: landscape) and (max-height: 500px)"
);

const expoOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const power = (n) => (t) => 1 - Math.pow(1 - t, n);
const FOCUS_EASE = { th: power(4), yaw: power(2), r: power(3), y: power(3), pitch: power(3) };
const INTRO_EASE = { th: expoOut, yaw: expoOut, r: expoOut, y: expoOut, pitch: expoOut };

const $ = (id) => document.getElementById(id);
const mod = (v, n) => ((v % n) + n) % n;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const pad = (v) => String(v).padStart(2, "0");
const safeColor = (v) => (/^#[0-9a-f]{3,8}$/i.test(String(v || "")) ? v : "#0F766E");
const app = () => window.JetroAngkatan;

const state = {
  open: false,
  id: "",
  view: "gallery",
  members: [],
  signature: "",
  pushed: false,
  closing: false,
  opener: null,
  listeners: null,
  hideTimer: 0,
  build: 0,
  // 3D
  gl: null, // { renderer, scene, camera, ring, shared }
  glFailed: false,
  prints: [],
  textures: [],
  materials: [],
  step: TAU / 36,
  cam: { th: 0.14, r: 15.6, yaw: -0.3, y: 1.92, pitch: -0.12 },
  target: 0.14,
  glide: null,
  focus: null,
  drag: null,
  dirty: true,
  last: 0,
};

const dom = {};
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const tmp = new THREE.Vector3();

function cacheDom() {
  if (dom.root) return;
  Object.assign(dom, {
    root: $("divisionHall"),
    canvas: $("dhCanvas"),
    list: $("dhList"),
    listTitle: $("dhListTitle"),
    grid: $("dhGrid"),
    kicker: $("dhKicker"),
    title: $("dhTitle"),
    hint1: $("dhHint1"),
    hint2: $("dhHint2"),
    prev: $("dhPrevDivision"),
    next: $("dhNextDivision"),
    pill: $("dhPill"),
    status: $("dhStatus"),
  });
}

/* --------------------------------------------------------------------------
   Open / close / history
   -------------------------------------------------------------------------- */

const hashFor = (id) => `#divisi/${id}`;
const hashId = () => /^#divisi\/([\w-]+)$/.exec(location.hash)?.[1] || "";
const divisionById = (id) => app()?.cohort?.divisions?.find((d) => d.id === id) || null;

export function open(id) {
  cacheDom();
  if (!dom.root || !app()?.cohort?.available || !divisionById(id)) return;
  if (state.open) {
    if (id !== state.id) show(id);
    return;
  }
  if (location.hash === hashFor(id)) {
    state.pushed = Boolean(history.state?.hall) && state.pushed;
  } else {
    history.scrollRestoration = "manual";
    history.pushState({ hall: id }, "", hashFor(id));
    state.pushed = true;
  }
  reveal(id);
}

function reveal(id) {
  window.clearTimeout(state.hideTimer);
  state.open = true;
  state.closing = false;
  state.opener = document.activeElement;
  document.documentElement.classList.add("dh-open");
  const shell = document.querySelector(".app");
  if (shell) shell.inert = true;
  dom.root.hidden = false;
  dom.root.classList.remove("is-lit");
  bind();
  initGl();
  state.view = state.gl ? "gallery" : "list";
  applyView();
  show(id, true);
  void dom.root.offsetWidth; // start the fade from opacity 0
  dom.root.classList.add("is-open");
  (state.gl ? dom.canvas : dom.root.querySelector('[data-dh="close"]')).focus({ preventScroll: true });
  if (state.glFailed) app().toast?.("Galeri 3D tidak tersedia di perangkat ini. Menampilkan daftar anggota.");
}

function hide() {
  if (!state.open) return;
  state.open = false;
  state.closing = false;
  state.build += 1;
  state.listeners?.abort();
  state.gl?.renderer.setAnimationLoop(null);
  state.drag = null;
  dom.root.classList.remove("is-open", "is-in");
  document.documentElement.classList.remove("dh-open");
  const shell = document.querySelector(".app");
  if (shell) shell.inert = false;
  if (state.opener?.isConnected) state.opener.focus({ preventScroll: true });
  state.hideTimer = window.setTimeout(() => (dom.root.hidden = true), REDUCED.matches ? 0 : 300);
}

function requestClose() {
  if (state.closing) return;
  if (state.pushed && history.state?.hall) {
    state.closing = true;
    history.back(); // popstate hides
    return;
  }
  history.replaceState(null, "", location.pathname + location.search);
  hide();
}

function onPopState() {
  const member = $("memberDialog");
  if (member?.open && !state.closing) {
    // Back peels one layer at a time: profile first, hall second.
    app().closeMember();
    history.pushState({ hall: state.id }, "", hashFor(state.id));
    state.pushed = true;
    return;
  }
  const id = hashId();
  if (id && divisionById(id)) show(id);
  else hide();
}

/* --------------------------------------------------------------------------
   Division content
   -------------------------------------------------------------------------- */

function signatureOf(division, members) {
  return JSON.stringify([
    division.id,
    division.name,
    division.color,
    members.map((m) => [m.id, m.name, m.idJetro, app().positionOf(m), app().photoSrc(m)]),
  ]);
}

function show(id, first = false) {
  const api = app();
  const division = divisionById(id);
  if (!division) return requestClose();
  const divisions = api.cohort.divisions;
  const index = divisions.indexOf(division);
  const members = api.divisionMembers(id);
  state.id = id;
  state.members = members;
  state.signature = signatureOf(division, members);

  dom.root.style.setProperty("--accent", safeColor(division.color));
  dom.kicker.textContent = `JETRO · DIVISI ${pad(index + 1)} / ${pad(divisions.length)}`;
  dom.title.firstElementChild.textContent = division.name;
  for (const [button, offset, label] of [
    [dom.prev, -1, "Divisi sebelumnya"],
    [dom.next, 1, "Divisi berikutnya"],
  ]) {
    const other = divisions[mod(index + offset, divisions.length)];
    button.querySelector("b").textContent = other.name;
    button.setAttribute("aria-label", `${label}: ${other.name}`);
    button.hidden = divisions.length < 2;
  }
  dom.status.textContent = `Divisi ${division.name}, ${members.length} anggota.`;
  renderList(division);
  layoutTitle();

  dom.root.classList.remove("is-in");
  void dom.root.offsetWidth;
  dom.root.classList.add("is-in");

  if (state.gl) buildDivision(division, first);
}

function renderList(division) {
  const api = app();
  dom.listTitle.textContent = `Anggota ${division.name} · ${state.members.length}`;
  dom.grid.innerHTML = state.members.length
    ? state.members.map((member) => api.memberCardMarkup(member)).join("")
    : "<p>Belum ada anggota di divisi ini.</p>";
  api.fadeInPhotos(dom.grid);
  // Keep the scroll position when the same division re-renders.
  if (dom.list.dataset.division !== division.id) dom.list.scrollTop = 0;
  dom.list.dataset.division = division.id;
}

// Signed photo URLs or editor changes arrive after the hall is already open.
function onDataRender() {
  const division = divisionById(state.id);
  if (!division) return requestClose();
  const members = app().divisionMembers(state.id);
  if (signatureOf(division, members) !== state.signature) show(state.id);
}

function applyView() {
  const list = state.view === "list";
  dom.root.classList.toggle("is-list", list);
  dom.list.hidden = !list;
  dom.root.querySelectorAll(".dh-toggle button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.dh === state.view));
    button.disabled = button.dataset.dh === "gallery" && !state.gl;
  });
  setPill(null);
  if (!state.gl) return;
  state.dirty = true;
  state.last = performance.now();
  state.gl.renderer.setAnimationLoop(list ? null : animate);
}

function setView(view) {
  if (view === "gallery" && !state.gl) return;
  state.view = view;
  applyView();
  if (view === "gallery") {
    resize();
    dom.canvas.focus({ preventScroll: true });
  }
}

function layoutTitle() {
  // scaleX does not shrink the layout box, so pull the link back by hand.
  dom.title.style.marginRight = "";
  if (!SMALL.matches) dom.title.style.marginRight = `${-dom.title.offsetWidth * 0.145}px`;
}

/* --------------------------------------------------------------------------
   Textures
   -------------------------------------------------------------------------- */

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function toTexture(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = state.gl ? state.gl.renderer.capabilities.getMaxAnisotropy() : 1;
  return texture;
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "JH";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function loadImage(source) {
  return new Promise((resolve, reject) => {
    if (!source) {
      reject(new Error("No photo"));
      return;
    }
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.decoding = "async";
    const timer = window.setTimeout(() => reject(new Error("Photo timeout")), 12000);
    image.onload = () => {
      window.clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("Photo failed"));
    };
    image.src = source;
  });
}

// The print stays clean: the photo only, no shade or caption on top of it.
function artCanvas(member, color, photo) {
  const width = 640;
  const height = 860;
  const canvas = makeCanvas(width, height);
  const context = canvas.getContext("2d");
  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, INK);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  if (photo) {
    const scale = Math.max(width / photo.width, height / photo.height);
    const w = photo.width * scale;
    const h = photo.height * scale;
    context.drawImage(photo, (width - w) / 2, (height - h) * 0.2, w, h);
  } else {
    context.fillStyle = "rgba(255,249,239,.85)";
    context.font = '600 220px "Oswald", "Arial Narrow", sans-serif';
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(initials(member.name), width / 2, height / 2);
  }
  return canvas;
}

function fitText(context, text, font, size, min, width) {
  let px = size;
  context.font = font(px);
  while (px > min && context.measureText(text).width > width) context.font = font((px -= 2));
  let out = text;
  while (out.length > 4 && context.measureText(out).width > width) out = `${out.slice(0, -2).trimEnd()}…`;
  return out;
}

function plaqueTexture(member, division) {
  const canvas = makeCanvas(800, 260);
  const context = canvas.getContext("2d");
  const position = app().positionOf(member);
  context.fillStyle = CREAM;
  const name = fitText(context, member.name, (px) => `500 ${px}px "Newsreader", Georgia, serif`, 62, 44, 780);
  context.fillText(name, 4, 72);
  let y = 134;
  if (position && position !== "Anggota") {
    const line = fitText(context, position, (px) => `italic 400 ${px}px "Newsreader", Georgia, serif`, 52, 38, 780);
    context.fillText(line, 4, y);
    y += 62;
  }
  context.fillStyle = "rgba(242,236,226,.72)";
  const meta = [member.idJetro, String(division.name || "").toUpperCase()].filter(Boolean).join(" · ");
  context.fillText(fitText(context, meta, (px) => `400 ${px}px "DM Mono", monospace`, 34, 26, 780), 4, y);
  return toTexture(canvas);
}

function gradientCanvas(width, height, stops) {
  const canvas = makeCanvas(width, height);
  const context = canvas.getContext("2d");
  const gradient = context.createLinearGradient(0, 0, 0, height);
  stops.forEach(([at, color]) => gradient.addColorStop(at, color));
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
  return canvas;
}

function grain(canvas, amount, alpha) {
  const context = canvas.getContext("2d");
  for (let i = 0; i < amount; i += 1) {
    context.fillStyle = `rgba(255,255,255,${Math.random() * alpha})`;
    context.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1, 1);
  }
}

function wallTexture(inner) {
  const canvas = gradientCanvas(1024, 512, [
    [0, inner ? "#16151B" : "#1B1A21"],
    [0.45, inner ? "#0E0D12" : "#111016"],
    [1, "#05060A"],
  ]);
  const context = canvas.getContext("2d");
  for (let x = 0; x <= 1024; x += 128) {
    context.fillStyle = "rgba(255,255,255,.035)";
    context.fillRect(x, 0, 1, 512);
    context.fillStyle = "rgba(0,0,0,.18)";
    context.fillRect(x + 1, 0, 2, 512);
  }
  grain(canvas, 1400, 0.018);
  const texture = toTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.repeat.set(inner ? 5 : 7, 1);
  return texture;
}

function radialCanvas(size, stops) {
  const canvas = makeCanvas(size, size);
  const context = canvas.getContext("2d");
  const half = size / 2;
  const gradient = context.createRadialGradient(half, half, 0, half, half, half);
  stops.forEach(([at, color]) => gradient.addColorStop(at, color));
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return canvas;
}

// Picture light from above: an elongated warm pool that fades out downwards.
function glowTexture() {
  const canvas = makeCanvas(256, 512);
  const context = canvas.getContext("2d");
  context.save();
  context.translate(128, 186);
  context.scale(1, 1.3);
  const light = context.createRadialGradient(0, 0, 0, 0, 0, 128);
  light.addColorStop(0, "rgba(255,255,255,.95)");
  light.addColorStop(0.32, "rgba(255,255,255,.59)");
  light.addColorStop(0.66, "rgba(255,255,255,.19)");
  light.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = light;
  context.fillRect(-128, -200, 256, 460);
  context.restore();
  const mask = context.createLinearGradient(0, 0, 0, 512);
  mask.addColorStop(0.4, "#000");
  mask.addColorStop(0.7, "rgba(0,0,0,.16)");
  mask.addColorStop(0.9, "rgba(0,0,0,0)");
  context.globalCompositeOperation = "destination-in";
  context.fillStyle = mask;
  context.fillRect(0, 0, 256, 512);
  return toTexture(canvas);
}

/* --------------------------------------------------------------------------
   Scene
   -------------------------------------------------------------------------- */

function initGl() {
  if (state.gl || state.glFailed) return;
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas: dom.canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    state.gl = { renderer, camera: new THREE.PerspectiveCamera(56, 1, 0.05, 100) };
    buildRoom();
    dom.canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      loseGl();
    });
  } catch (error) {
    console.warn("Galeri 3D tidak dapat dimuat:", error);
    loseGl();
  }
}

function loseGl() {
  state.gl?.renderer.setAnimationLoop(null);
  state.gl = null;
  state.glFailed = true;
  if (!state.open) return;
  state.view = "list";
  applyView();
}

function buildRoom() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(DARK);
  scene.fog = new THREE.FogExp2(DARK, 0.028);
  const basic = (options) => new THREE.MeshBasicMaterial(options);
  const add = (geometry, material, y = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = y;
    scene.add(mesh);
    return mesh;
  };
  const band = (radius, height, color, y) =>
    add(new THREE.CylinderGeometry(radius, radius, height, 192, 1, true), basic({ color, side: THREE.BackSide }), y);

  add(
    new THREE.CylinderGeometry(OUTER, OUTER, WALL, 192, 1, true),
    basic({ map: wallTexture(false), side: THREE.BackSide }),
    WALL / 2
  );
  add(new THREE.CylinderGeometry(INNER, INNER, WALL, 160, 1, true), basic({ map: wallTexture(true) }), WALL / 2);

  const floor = radialCanvas(1024, [
    [0, "#0B0B0E"],
    [0.55, "#110F12"],
    [0.82, "#33251A"],
    [0.92, "#1B1510"],
    [1, "#05070A"],
  ]);
  grain(floor, 900, 0.02);
  add(new THREE.CircleGeometry(OUTER, 192), basic({ map: toTexture(floor) })).rotation.x = -HALF;
  add(new THREE.CircleGeometry(OUTER, 192), basic({ color: DARK, side: THREE.DoubleSide }), WALL).rotation.x = HALF;

  band(OUTER - 0.08, 0.14, 0x3d2d1b, WALL - 0.34);
  band(OUTER - 0.14, 0.035, 0x8d6b39, WALL - 0.43);
  band(OUTER - 0.04, 0.22, 0x07080c, 0.11);
  band(OUTER - 0.05, 0.022, 0x785a34, 0.235);

  const lamp = new THREE.SpriteMaterial({
    map: toTexture(
      radialCanvas(256, [
        [0, "rgba(255,232,184,.78)"],
        [0.28, "rgba(255,205,126,.34)"],
        [0.62, "rgba(255,188,98,.07)"],
        [1, "rgba(255,188,98,0)"],
      ])
    ),
    transparent: true,
    opacity: 0.44,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let i = 0; i < 18; i += 1) {
    const sprite = new THREE.Sprite(lamp);
    const angle = (i * TAU) / 18 + 0.1;
    sprite.position.set(OUTER * 0.91 * Math.cos(angle), WALL - 0.28, OUTER * 0.91 * Math.sin(angle));
    sprite.scale.set(1.1, 1.1, 1);
    scene.add(sprite);
  }

  // Pieces shared by every frame.
  const bent = (radius, sign) => {
    const geometry = new THREE.PlaneGeometry(PW * 1.75, PH * 1.6, 32, 1);
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      position.setZ(i, sign * (radius - Math.sqrt(radius * radius - x * x)));
    }
    return geometry;
  };
  const gold = gradientCanvas(64, 256, [
    [0, "#F0D49A"],
    [0.16, "#D0A863"],
    [0.36, "#A98345"],
    [0.58, "#7D5E2D"],
    [0.78, "#A57D43"],
    [0.92, "#D5B271"],
    [1, "#8C6938"],
  ]);
  const glow = basic({
    map: glowTexture(),
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  state.gl.shared = {
    glowOuter: bent(OUTER - 0.02, 1),
    glowInner: bent(INNER + 0.02, -1),
    glow,
    shadowGeometry: new THREE.PlaneGeometry(PW * 1.25, PH * 1.18),
    shadow: basic({
      map: toTexture(
        radialCanvas(256, [
          [0.25, "rgba(0,0,0,.5)"],
          [1, "rgba(0,0,0,0)"],
        ])
      ),
      transparent: true,
      depthWrite: false,
    }),
    frameGeometry: new THREE.BoxGeometry(PW + 0.07, PH + 0.07, 0.06),
    frame: basic({ map: toTexture(gold) }),
    artGeometry: new THREE.PlaneGeometry(PW, PH),
    plaqueGeometry: new THREE.PlaneGeometry(PW, (PW * 260) / 800),
  };
  state.gl.scene = scene;
  state.gl.ring = new THREE.Group();
  scene.add(state.gl.ring);
}

function addFrame({ inner, angle, art, plaque, memberId }) {
  const { ring, shared } = state.gl;
  const group = new THREE.Group();
  const add = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  add(inner ? shared.glowInner : shared.glowOuter, shared.glow, 0, PY + 0.276 * PH, 0.005);
  add(shared.shadowGeometry, shared.shadow, 0.05, PY - 0.06, 0.01);
  add(shared.frameGeometry, shared.frame, 0, PY, 0.045);
  const print = add(shared.artGeometry, art, 0, PY, 0.077);
  add(shared.plaqueGeometry, plaque, 0, PY - PH / 2 - 0.42, 0.02);

  const radius = inner ? INNER + 0.02 : OUTER - 0.02;
  group.position.set(radius * Math.cos(angle), 0, radius * Math.sin(angle));
  group.lookAt(inner ? group.position.x * 2 : 0, 0, inner ? group.position.z * 2 : 0);
  ring.add(group);
  print.userData = { memberId, inner, angle };
  state.prints.push(print);
}

function disposeDivision() {
  state.gl.ring.clear();
  state.textures.forEach((texture) => texture.dispose());
  state.materials.forEach((material) => material.dispose());
  state.textures = [];
  state.materials = [];
  state.prints = [];
}

async function buildDivision(division, first) {
  const token = (state.build += 1);
  const members = state.members;
  const color = safeColor(division.color);
  dom.root.classList.remove("is-lit");

  await Promise.all(
    ['500 62px "Newsreader"', 'italic 400 52px "Newsreader"', '400 34px "DM Mono"', '600 220px "Oswald"'].map((font) =>
      document.fonts.load(font)
    )
  ).catch(() => {});
  if (token !== state.build || !state.gl) return;

  disposeDivision();
  state.focus = null;
  state.glide = null;
  setPill(null);
  setHint(false);

  const { shared } = state.gl;
  const accent = new THREE.Color(color);
  shared.glow.color.set("#FFC478").lerp(accent, 0.4);
  shared.frame.color.set("#ffffff").lerp(accent, 0.28);

  const pieces = members.map((member) => {
    const art = new THREE.MeshBasicMaterial({ map: toTexture(artCanvas(member, color, null)) });
    const plaque = new THREE.MeshBasicMaterial({
      map: plaqueTexture(member, division),
      transparent: true,
      depthWrite: false,
    });
    state.textures.push(art.map, plaque.map);
    state.materials.push(art, plaque);
    return { memberId: member.id, art, plaque };
  });

  const n = pieces.length;
  if (n) {
    // Whole multiples of n so the ring has no seam.
    const outerCount = n * Math.max(1, Math.round(36 / n));
    const innerCount = Math.min(48, n * Math.max(1, Math.round(24 / n)));
    state.step = TAU / outerCount;
    for (let s = 0; s < outerCount; s += 1) {
      addFrame({ inner: false, angle: -s * state.step, ...pieces[s % n] });
    }
    for (let k = 0; k < innerCount; k += 1) {
      addFrame({ inner: true, angle: -(k + 0.5) * (TAU / innerCount), ...pieces[(k + Math.ceil(n / 2)) % n] });
    }
  }

  const pose = walkPose();
  state.target = startAngle();
  Object.assign(state.cam, pose, { th: state.target });
  resize();

  const photos = loadPhotos(token, members, pieces, color);
  await Promise.race([photos, new Promise((resolve) => window.setTimeout(resolve, first ? 2500 : 900))]);
  if (token !== state.build || !state.gl) return;
  dom.root.classList.add("is-lit");
  if (!REDUCED.matches && !state.focus) {
    Object.assign(state.cam, { th: state.target + 0.16, r: pose.r - 0.35 });
    glideTo({ ...pose, th: state.target }, 1400, INTRO_EASE);
  }
  state.dirty = true;
}

async function loadPhotos(token, members, pieces, color) {
  await app().hydrateMedia?.();
  await Promise.all(
    members.map(async (member, index) => {
      const photo = await loadImage(app().photoSrc(member)).catch(() => null);
      if (!photo || token !== state.build) return;
      const material = pieces[index].art;
      const texture = toTexture(artCanvas(member, color, photo));
      state.textures.splice(state.textures.indexOf(material.map), 1, texture);
      material.map.dispose();
      material.map = texture;
      state.dirty = true;
    })
  );
}

/* --------------------------------------------------------------------------
   Camera
   -------------------------------------------------------------------------- */

const portraitSmall = () => SMALL.matches && window.innerHeight > window.innerWidth;
const startAngle = () => 0.14 + (portraitSmall() ? 0.9 * state.step : 0);

function walkPose() {
  return portraitSmall()
    ? { r: 15.4, yaw: -0.42, y: 1.9, pitch: -0.1 }
    : { r: 15.6, yaw: -0.3, y: 1.92, pitch: -0.12 };
}

function focusPose(print) {
  const { inner, angle } = print.userData;
  const portrait = portraitSmall();
  const distance = portrait ? 5.2 : 4.26;
  return {
    th: angle + TAU * Math.round((state.cam.th - angle) / TAU),
    r: inner ? INNER + distance : OUTER - distance,
    yaw: inner ? -HALF : HALF,
    y: portrait ? PY - 1.05 : PY - 0.52,
    pitch: 0,
  };
}

function glideTo(to, duration, ease) {
  state.glide = { from: { ...state.cam }, to, ease, start: performance.now(), duration: REDUCED.matches ? 0 : duration };
  state.dirty = true;
}

function setHint(focused) {
  dom.hint1.textContent = focused
    ? "Geser kiri/kanan atau pakai panah untuk foto lain"
    : "Scroll atau geser untuk berjalan";
  dom.hint2.textContent = focused
    ? "Klik foto untuk membuka profil · Esc untuk mundur"
    : "Klik foto untuk melihat lebih dekat";
}

function focusOn(print) {
  state.focus = print;
  setPill(null);
  setHint(true);
  glideTo(focusPose(print), 950, FOCUS_EASE);
  const member = state.members.find((m) => m.id === print.userData.memberId);
  if (member) dom.status.textContent = `${member.name}. Geser kiri/kanan untuk foto lain. Enter untuk membuka profil, Esc untuk mundur.`;
}

function stepBack() {
  state.focus = null;
  setPill(null);
  setHint(false);
  state.target = state.cam.th + startAngle();
  glideTo({ ...walkPose(), th: state.target }, 950, FOCUS_EASE);
}

function slideFocus(direction) {
  if (!state.focus) return false;
  const wall = state.prints.filter((print) => print.userData.inner === state.focus.userData.inner);
  const index = wall.indexOf(state.focus);
  if (index < 0 || wall.length < 2) return false;
  const next = wall[(index + direction + wall.length) % wall.length];
  if (!next) return false;
  focusOn(next);
  return true;
}

function walk(direction) {
  if (state.focus) {
    slideFocus(direction);
    return;
  }
  const base = startAngle();
  state.target = (Math.round((state.target - base) / state.step) - direction) * state.step + base;
  state.dirty = true;
}

function printAhead() {
  const angle = state.target - startAngle();
  let best = null;
  let bestGap = Infinity;
  state.prints.forEach((print) => {
    if (print.userData.inner) return;
    const gap = Math.abs(print.userData.angle - angle - TAU * Math.round((print.userData.angle - angle) / TAU));
    if (gap < bestGap) {
      bestGap = gap;
      best = print;
    }
  });
  return best;
}

function openProfile() {
  if (!state.focus) return;
  app().openMember(
    state.focus.userData.memberId,
    state.members.map((member) => member.id)
  );
}

function updateCamera() {
  const { th, r, yaw, y, pitch } = state.cam;
  const camera = state.gl.camera;
  camera.position.set(r * Math.cos(th), y, r * Math.sin(th));
  // forward tangent (sin, -cos), outward normal (cos, sin)
  const x = Math.cos(yaw) * Math.sin(th) + Math.sin(yaw) * Math.cos(th);
  const z = -Math.cos(yaw) * Math.cos(th) + Math.sin(yaw) * Math.sin(th);
  camera.lookAt(camera.position.x + x, y + pitch, camera.position.z + z);
  camera.updateMatrixWorld();
}

function animate(now) {
  if (!state.gl) return;
  const dt = clamp((now - state.last) / 1000, 0, 0.05);
  state.last = now;
  let moved = state.dirty;
  const cam = state.cam;

  if (state.glide) {
    const { from, to, ease, start, duration } = state.glide;
    const t = duration ? clamp((now - start) / duration, 0, 1) : 1;
    for (const key in to) cam[key] = from[key] + (to[key] - from[key]) * ease[key](t);
    if (t >= 1) state.glide = null;
    moved = true;
  } else if (!state.focus) {
    const diff = state.target - cam.th;
    if (Math.abs(diff) > 1e-4) {
      cam.th += diff * (REDUCED.matches ? 1 : 1 - Math.exp(-dt / 0.36));
      moved = true;
    }
  }
  if (!moved) return;

  state.dirty = false;
  updateCamera();
  state.gl.renderer.render(state.gl.scene, state.gl.camera);
  if (SMALL.matches && state.focus) placeTapPill();
}

function resize() {
  layoutTitle();
  if (!state.gl) return;
  const { renderer, camera } = state.gl;
  const width = dom.root.clientWidth;
  const height = dom.root.clientHeight;
  if (!width || !height) return;
  camera.aspect = width / height;
  camera.fov = width >= height ? 56 : 70;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height, false);
  state.glide = null;
  Object.assign(state.cam, state.focus ? focusPose(state.focus) : { ...walkPose(), th: state.target });
  state.dirty = true;
}

/* --------------------------------------------------------------------------
   Pointer
   -------------------------------------------------------------------------- */

function pick(event) {
  if (!state.gl) return null;
  const rect = dom.canvas.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, state.gl.camera);
  return raycaster.intersectObjects(state.prints, false)[0]?.object || null;
}

function setPill(point, tap = false) {
  dom.pill.classList.toggle("is-on", Boolean(point));
  dom.pill.classList.toggle("is-tap", Boolean(point) && tap);
  if (point) {
    dom.pill.style.left = `${point.x}px`;
    dom.pill.style.top = `${point.y}px`;
  }
}

function placeTapPill() {
  if (state.glide) return setPill(null);
  state.focus.getWorldPosition(tmp);
  tmp.y -= PH * 0.05; // 55% down the print
  tmp.project(state.gl.camera);
  setPill(
    { x: ((tmp.x + 1) / 2) * dom.canvas.clientWidth, y: ((1 - tmp.y) / 2) * dom.canvas.clientHeight },
    true
  );
}

function onPointerDown(event) {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  dom.canvas.focus({ preventScroll: true });
  try {
    dom.canvas.setPointerCapture(event.pointerId);
  } catch (error) {
    /* synthetic pointers cannot be captured */
  }
  state.drag = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    from: state.target,
    moved: false,
    focus: Boolean(state.focus),
    slid: false,
  };
}

function onPointerMove(event) {
  const drag = state.drag;
  if (drag && drag.id === event.pointerId) {
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) <= 6) return;
    if (!drag.moved) {
      drag.moved = true;
      dom.canvas.style.cursor = "grabbing";
      if (!state.focus) {
        state.glide = null;
        Object.assign(state.cam, walkPose());
      }
    }
    if (drag.focus) {
      // A focused portrait is a carousel: horizontal swipe slides to the next
      // or previous person, vertical swipe steps back to the room.
      if (!drag.slid && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 36) {
        drag.slid = true;
        slideFocus(dx < 0 ? 1 : -1);
      } else if (!drag.slid && Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) > 46) {
        drag.slid = true;
        stepBack();
      }
      return;
    }
    // The step-back glide finishes first; walking takes over right after.
    const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
    state.target = drag.from + delta * (SMALL.matches ? 0.0042 : 0.0022);
    if (state.glide) state.glide.to.th = state.target;
    state.dirty = true;
    return;
  }
  if (event.pointerType !== "mouse") return;
  const print = pick(event);
  dom.canvas.style.cursor = print ? "pointer" : "grab";
  if (SMALL.matches) return;
  const rect = dom.canvas.getBoundingClientRect();
  setPill(print && print === state.focus ? { x: event.clientX - rect.left, y: event.clientY - rect.top } : null);
}

function onPointerUp(event) {
  const drag = state.drag;
  if (!drag || drag.id !== event.pointerId) return;
  state.drag = null;
  dom.canvas.style.cursor = "grab";
  if (drag.moved || event.type === "pointercancel") return;
  const print = pick(event);
  if (!print) {
    if (state.focus) stepBack();
  } else if (print === state.focus) {
    openProfile();
  } else {
    focusOn(print);
  }
}

function onWheel(event) {
  if (state.view !== "gallery") return;
  event.preventDefault();
  if (state.focus) return stepBack();
  const delta = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
  state.target -= delta * 0.0016;
  if (state.glide) {
    state.glide = null;
    Object.assign(state.cam, walkPose());
  }
  state.dirty = true;
}

/* --------------------------------------------------------------------------
   Controls
   -------------------------------------------------------------------------- */

function switchDivision(offset) {
  const divisions = app().cohort.divisions;
  const index = divisions.findIndex((d) => d.id === state.id);
  const id = divisions[mod(index + offset, divisions.length)].id;
  history.replaceState(history.state ? { hall: id } : null, "", hashFor(id));
  show(id);
}

const ACTIONS = {
  close: requestClose,
  prevDivision: () => switchDivision(-1),
  nextDivision: () => switchDivision(1),
  back: () => walk(-1),
  forward: () => walk(1),
  gallery: () => setView("gallery"),
  list: () => setView("list"),
  profile: openProfile,
};

function onClick(event) {
  const member = event.target.closest("#dhGrid [data-member]");
  if (member) {
    app().openMember(
      member.dataset.member,
      state.members.map((m) => m.id)
    );
    return;
  }
  const control = event.target.closest("[data-dh]");
  if (control) ACTIONS[control.dataset.dh]?.();
}

function onKeyDown(event) {
  // The profile and editor dialogs own the keyboard while they are open.
  if (document.querySelector("dialog[open]")) return;
  if (event.key === "Escape") {
    event.preventDefault();
    if (state.view === "gallery" && state.focus) stepBack();
    else requestClose();
    return;
  }
  if (state.view !== "gallery") return;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") {
    event.preventDefault();
    walk(1);
  } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
    event.preventDefault();
    walk(-1);
  } else if ((event.key === "Enter" || event.key === " ") && event.target === dom.canvas) {
    event.preventDefault();
    if (state.focus) openProfile();
    else if (state.prints.length) focusOn(printAhead());
  }
}

function bind() {
  state.listeners = new AbortController();
  const { signal } = state.listeners;
  const on = (target, type, handler, options = {}) => target.addEventListener(type, handler, { ...options, signal });
  on(dom.root, "click", onClick);
  on(dom.root, "wheel", onWheel, { passive: false });
  on(dom.canvas, "pointerdown", onPointerDown);
  on(dom.canvas, "pointermove", onPointerMove);
  on(dom.canvas, "pointerup", onPointerUp);
  on(dom.canvas, "pointercancel", onPointerUp);
  on(dom.canvas, "pointerleave", () => !SMALL.matches && !state.drag && setPill(null));
  on(window, "keydown", onKeyDown);
  on(window, "popstate", onPopState);
  on(window, "resize", resize);
  on(window, "jh:angkatan-render", onDataRender);
}
