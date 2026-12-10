import * as THREE from "./three.module.min.js";

/* ==========================================================================
   JETRO Division Gallery
   A small, self-contained Three.js corridor: nine divisions framed along a
   curved archive wall. Drag / wheel to walk, click a painting to open the
   existing division dialog.
   ========================================================================== */

const TAU = Math.PI * 2;
const STEP = TAU / 27;
const START = 0.14;
const WALK_RADIUS = 13.8;
const OUTER_RADIUS = 18;
const INNER_RADIUS = 11.2;
const WALL_HEIGHT = 6.4;
const CREAM = "#FFF9EF";
const GOLD = "#F5C400";
const INK = "#071A36";
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)");

const PARTNERS = {
  bisnis: "#7DA3BB",
  "bisnis-support": "#7DA3BB",
  finance: "#DDAD95",
  risk: "#BF9FA5",
  it: "#B0AEC6",
  operation: "#BAD9E6",
  engineering: "#EBC9AE",
  hukum: "#B0AEC6",
  marcomm: "#EFCEBE",
};

const state = {
  booting: false,
  ready: false,
  active: false,
  visible: true,
  reducing: REDUCED.matches,
  cohort: null,
  divisions: [],
  membersByDivision: [],
  artTextures: [],
  plaqueTextures: [],
  artMeshes: [],
  plaqueMeshes: [],
  frameAnchors: [],
  artTokens: [],
  mediaSigns: new Map(),
  haloTexture: null,
  renderer: null,
  scene: null,
  camera: null,
  frameCount: 27,
  currentIndex: -1,
  target: START,
  theta: START + 0.22,
  dragging: false,
  drag: null,
  hoveredId: null,
  lastFrame: 0,
  visibleObserver: null,
  resizeObserver: null,
  refreshTimer: 0,
  dots: [],
};

const dom = {};
const tmpTangent = new THREE.Vector3();
const tmpNormal = new THREE.Vector3();
const tmpLook = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const tmpProject = new THREE.Vector3();

function $(id) {
  return document.getElementById(id);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function mod(value, length) {
  return ((value % length) + length) % length;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function safeColor(value, fallback = "#0F766E") {
  return /^#[0-9a-f]{3,8}$/i.test(String(value || "")) ? value : fallback;
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "JH";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getCohort() {
  const cohort = window.JetroAngkatan?.cohort;
  return cohort && cohort.available && Array.isArray(cohort.divisions) ? cohort : null;
}

function membersOf(cohort, division) {
  const index = new Map((cohort.members || []).map((member) => [member.id, member]));
  return (division.memberIds || []).map((id) => index.get(id)).filter(Boolean);
}

function leadOf(cohort, division, members) {
  return (division.leadId && cohort.members.find((member) => member.id === division.leadId)) || null;
}

function spotlightOf(cohort, division, members) {
  return leadOf(cohort, division, members) || members[0] || null;
}

function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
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

/* --------------------------------------------------------------------------
   Boot / data
   -------------------------------------------------------------------------- */

function boot() {
  if (state.booting) return;
  const cohort = getCohort();
  if (!cohort) return;
  state.booting = true;
  init(cohort).catch(fail);
}

async function init(cohort) {
  state.cohort = cohort;
  state.divisions = cohort.divisions.slice(0, 9);
  if (!state.divisions.length) throw new Error("No divisions");
  state.membersByDivision = state.divisions.map((division) => membersOf(cohort, division));
  state.artTokens = state.divisions.map(() => 0);
  state.frameCount = state.divisions.length * 3;

  dom.gallery = $("divisionGallery");
  dom.canvas = $("divisionGalleryCanvas");
  dom.title = $("galleryTitle");
  dom.meta = $("galleryMeta");
  dom.index = $("galleryIndex");
  dom.dots = $("galleryDots");
  dom.status = $("galleryStatus");
  dom.open = $("galleryOpen");
  dom.prev = $("galleryPrev");
  dom.next = $("galleryNext");
  dom.skip = $("gallerySkip");
  dom.tip = $("galleryTip");
  dom.loader = $("galleryLoader");
  dom.section = $("divisionsSection");

  if (!dom.gallery || !dom.canvas) throw new Error("Gallery DOM missing");

  dom.gallery.classList.add("is-loading");
  dom.gallery.classList.remove("is-fallback", "is-ready");

  const renderer = new THREE.WebGLRenderer({
    canvas: dom.canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setClearColor(0x05070f, 1);
  state.renderer = renderer;

  await document.fonts.ready.catch(() => {});
  await Promise.all([
    document.fonts.load('600 62px "Oswald"'),
    document.fonts.load('400 19px "DM Mono"'),
    document.fonts.load('italic 400 16px "Newsreader"'),
  ]).catch(() => {});

  state.artTextures = state.divisions.map((division, index) =>
    makeArtTexture(division, state.membersByDivision[index], null, index)
  );
  state.plaqueTextures = state.divisions.map((division, index) =>
    makePlaqueTexture(division, state.membersByDivision[index], index)
  );

  buildScene();
  buildDots();

  dom.gallery.classList.add("is-3d");
  dom.section?.classList.add("is-gallery");
  resize();
  updateCamera();
  renderer.render(state.scene, state.camera);
  dom.gallery.classList.add("is-ready");
  dom.gallery.classList.remove("is-loading");

  state.ready = true;
  state.active = true;
  state.lastFrame = performance.now();
  updateCaption(true);
  bindEvents();
  observeVisibility();
  hydrateAll();
  window.setTimeout(hydrateAll, 1200);
  window.setTimeout(hydrateAll, 3200);
  renderer.setAnimationLoop(animate);
  window.JetroDivisionGallery = api();
}

function api() {
  return {
    isActive() {
      return state.ready && state.active;
    },
    step,
    open: openCurrent,
    refresh,
    focus(index) {
      const count = state.divisions.length || 1;
      const current = currentFrameIndex();
      const wanted = clamp(Number(index) || 0, 0, count - 1);
      let delta = wanted - (current % count);
      if (delta > count / 2) delta -= count;
      if (delta < -count / 2) delta += count;
      state.target -= delta * STEP;
      updateCaption(true);
    },
  };
}

function fail(error) {
  console.warn("Galeri 3D tidak dapat dimuat:", error);
  state.ready = false;
  state.active = false;
  state.booting = false;
  if (dom.gallery) {
    dom.gallery.classList.remove("is-loading", "is-3d", "is-ready");
    dom.gallery.classList.add("is-fallback");
  }
  dom.section?.classList.remove("is-gallery");
  if (dom.loader) dom.loader.hidden = true;
  if (state.renderer) {
    state.renderer.setAnimationLoop(null);
    state.renderer.dispose();
    state.renderer = null;
  }
  window.JetroDivisionGallery = {
    isActive() {
      return false;
    },
    step() {},
    open() {},
    refresh() {},
    focus() {},
  };
}

function scheduleRefresh() {
  window.clearTimeout(state.refreshTimer);
  state.refreshTimer = window.setTimeout(refresh, 180);
}

function refresh() {
  if (!state.ready) {
    boot();
    return;
  }
  const cohort = getCohort();
  if (!cohort) return;
  state.cohort = cohort;
  state.divisions = cohort.divisions.slice(0, 9);
  state.membersByDivision = state.divisions.map((division) => membersOf(cohort, division));
  state.mediaSigns.clear();
  if (state.divisions.length !== state.artTextures.length) {
    window.location.reload();
    return;
  }
  state.divisions.forEach((division, index) => {
    const members = state.membersByDivision[index];
    applyPlaqueTexture(index, makePlaqueTexture(division, members, index));
    applyArtTexture(index, makeArtTexture(division, members, null, index));
  });
  hydrateAll();
  updateCaption(true);
}

/* --------------------------------------------------------------------------
   Textures
   -------------------------------------------------------------------------- */

function makeArtTexture(division, members, photo, index) {
  const width = 640;
  const height = 860;
  const canvas = makeCanvas(width, height);
  const context = canvas.getContext("2d");
  const accent = safeColor(division.color);
  const partner = PARTNERS[division.id] || "#B0AEC6";
  const spotlight = spotlightOf(state.cohort, division, members);

  const gradient = context.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, accent);
  gradient.addColorStop(0.52, partner);
  gradient.addColorStop(1, INK);
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);

  const glow = context.createRadialGradient(width * 0.82, height * 0.08, 0, width * 0.82, height * 0.08, width * 0.8);
  glow.addColorStop(0, "rgba(255,249,239,.22)");
  glow.addColorStop(0.55, "rgba(255,249,239,.04)");
  glow.addColorStop(1, "rgba(255,249,239,0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);

  if (photo) {
    const scale = Math.max(width / photo.width, height / photo.height);
    const drawWidth = photo.width * scale;
    const drawHeight = photo.height * scale;
    context.save();
    context.globalAlpha = 0.95;
    context.filter = "grayscale(.92) contrast(1.06) brightness(.92)";
    context.drawImage(photo, (width - drawWidth) / 2, (height - drawHeight) * 0.02, drawWidth, drawHeight);
    context.restore();
  } else {
    context.fillStyle = "rgba(255,249,239,.18)";
    context.font = '600 220px "Oswald", "Arial Narrow", sans-serif';
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(initials(spotlight?.name || division.name), width / 2, height * 0.44);
  }

  const topShade = context.createLinearGradient(0, 0, 0, 190);
  topShade.addColorStop(0, "rgba(7,26,54,.58)");
  topShade.addColorStop(1, "rgba(7,26,54,0)");
  context.fillStyle = topShade;
  context.fillRect(0, 0, width, 210);

  const shade = context.createLinearGradient(0, height * 0.28, 0, height);
  shade.addColorStop(0, "rgba(7,26,54,0)");
  shade.addColorStop(0.44, "rgba(7,26,54,.24)");
  shade.addColorStop(0.7, "rgba(7,26,54,.74)");
  shade.addColorStop(1, "rgba(7,26,54,.97)");
  context.fillStyle = shade;
  context.fillRect(0, 0, width, height);

  context.globalCompositeOperation = "soft-light";
  context.globalAlpha = 0.26;
  context.fillStyle = accent;
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = "source-over";
  context.globalAlpha = 1;

  for (let grain = 0; grain < 700; grain += 1) {
    context.fillStyle = `rgba(255,255,255,${Math.random() * 0.032})`;
    context.fillRect(Math.random() * width, Math.random() * height, 1, 1);
  }

  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillStyle = "rgba(255,249,239,.7)";
  context.font = '500 21px "DM Mono", monospace';
  context.fillText(pad(index + 1), 44, 58);
  context.textAlign = "right";
  context.fillStyle = "rgba(255,249,239,.38)";
  context.font = '400 15px "DM Mono", monospace';
  context.fillText("JETRO · 2026", width - 44, 56);
  context.textAlign = "left";

  context.fillStyle = "rgba(255,249,239,.26)";
  context.font = '400 13px "DM Mono", monospace';
  context.textAlign = "right";
  context.fillText("JETRO ARCHIVE", width - 44, height - 34);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = state.renderer ? state.renderer.capabilities.getMaxAnisotropy() : 1;
  texture.needsUpdate = true;
  return texture;
}

function makePlaqueTexture(division, members, index) {
  const width = 512;
  const height = 112;
  const canvas = makeCanvas(width, height);
  const context = canvas.getContext("2d");
  roundRect(context, 4, 6, width - 8, height - 12, 12);
  context.fillStyle = "rgba(5,11,22,.62)";
  context.fill();
  context.strokeStyle = "rgba(245,196,0,.32)";
  context.lineWidth = 1;
  context.stroke();

  context.fillStyle = "rgba(245,196,0,.86)";
  context.fillRect(20, 28, 3, 56);

  context.fillStyle = CREAM;
  context.font = '600 27px "Oswald", "Arial Narrow", sans-serif';
  context.textAlign = "left";
  context.fillText(String(division.name || "").toUpperCase(), 38, 50);
  context.fillStyle = "rgba(255,249,239,.56)";
  context.font = '400 15px "DM Mono", monospace';
  context.fillText(`${pad(index + 1)} · ${members.length} ANGGOTA`, 38, 79);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = state.renderer ? state.renderer.capabilities.getMaxAnisotropy() : 1;
  texture.needsUpdate = true;
  return texture;
}

function roundRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function makeGoldTexture() {
  const canvas = makeCanvas(64, 256);
  const context = canvas.getContext("2d");
  const gradient = context.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, "#F0D49A");
  gradient.addColorStop(0.16, "#D0A863");
  gradient.addColorStop(0.36, "#A98345");
  gradient.addColorStop(0.58, "#7D5E2D");
  gradient.addColorStop(0.78, "#A57D43");
  gradient.addColorStop(0.92, "#D5B271");
  gradient.addColorStop(1, "#8C6938");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 256);
  context.fillStyle = "rgba(255,255,255,.16)";
  context.fillRect(0, 0, 64, 2);
  for (let line = 0; line < 28; line += 1) {
    context.fillStyle = `rgba(50,35,15,${0.03 + Math.random() * 0.05})`;
    context.fillRect(0, Math.random() * 256, 64, 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = state.renderer ? state.renderer.capabilities.getMaxAnisotropy() : 1;
  return texture;
}

function makeWallTexture(inner) {
  const canvas = makeCanvas(1024, 512);
  const context = canvas.getContext("2d");
  const gradient = context.createLinearGradient(0, 0, 0, 512);
  if (inner) {
    gradient.addColorStop(0, "#16151B");
    gradient.addColorStop(0.5, "#0E0D12");
    gradient.addColorStop(1, "#05060A");
  } else {
    gradient.addColorStop(0, "#1B1A21");
    gradient.addColorStop(0.42, "#111016");
    gradient.addColorStop(1, "#05060A");
  }
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1024, 512);

  const topGlow = context.createLinearGradient(0, 0, 0, 150);
  topGlow.addColorStop(0, "rgba(255,198,120,.075)");
  topGlow.addColorStop(1, "rgba(255,198,120,0)");
  context.fillStyle = topGlow;
  context.fillRect(0, 0, 1024, 160);

  for (let x = 0; x <= 1024; x += 128) {
    context.fillStyle = "rgba(255,255,255,.035)";
    context.fillRect(x, 0, 1, 512);
    context.fillStyle = "rgba(0,0,0,.18)";
    context.fillRect(x + 1, 0, 2, 512);
  }

  for (let grain = 0; grain < 1400; grain += 1) {
    context.fillStyle = `rgba(255,255,255,${Math.random() * 0.018})`;
    context.fillRect(Math.random() * 1024, Math.random() * 512, 1, 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(inner ? 5 : 7, 1);
  texture.anisotropy = state.renderer ? state.renderer.capabilities.getMaxAnisotropy() : 1;
  return texture;
}

function makeFloorTexture() {
  const canvas = makeCanvas(1024, 1024);
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(512, 512, 0, 512, 512, 512);
  gradient.addColorStop(0, "#0B0B0E");
  gradient.addColorStop(0.5, "#110F12");
  gradient.addColorStop(0.7, "#33251A");
  gradient.addColorStop(0.84, "#1B1510");
  gradient.addColorStop(1, "#05070A");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 1024, 1024);

  context.globalCompositeOperation = "soft-light";
  const sheen = context.createLinearGradient(0, 0, 1024, 1024);
  sheen.addColorStop(0, "rgba(255,214,160,.08)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(120,160,220,.05)");
  context.fillStyle = sheen;
  context.fillRect(0, 0, 1024, 1024);
  context.globalCompositeOperation = "source-over";

  for (let grain = 0; grain < 900; grain += 1) {
    context.fillStyle = `rgba(255,255,255,${Math.random() * 0.02})`;
    context.fillRect(Math.random() * 1024, Math.random() * 1024, 1, 1);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = state.renderer ? state.renderer.capabilities.getMaxAnisotropy() : 1;
  return texture;
}

function makeHaloTexture() {
  const canvas = makeCanvas(256, 256);
  const context = canvas.getContext("2d");
  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
  gradient.addColorStop(0, "rgba(255,232,184,.78)");
  gradient.addColorStop(0.28, "rgba(255,205,126,.34)");
  gradient.addColorStop(0.62, "rgba(255,188,98,.07)");
  gradient.addColorStop(1, "rgba(255,188,98,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 256);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/* --------------------------------------------------------------------------
   Scene
   -------------------------------------------------------------------------- */

function buildScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070f);
  scene.fog = new THREE.FogExp2(0x05070f, 0.028);

  const camera = new THREE.PerspectiveCamera(58, 1, 0.05, 100);
  camera.position.set(WALK_RADIUS, 1.95, 0);
  state.scene = scene;
  state.camera = camera;
  state.haloTexture = makeHaloTexture();

  const wallTexture = makeWallTexture(false);
  const innerTexture = makeWallTexture(true);
  const goldTexture = makeGoldTexture();
  const floorTexture = makeFloorTexture();

  const wall = new THREE.Mesh(
    new THREE.CylinderGeometry(OUTER_RADIUS, OUTER_RADIUS, WALL_HEIGHT, 192, 1, true),
    new THREE.MeshBasicMaterial({ map: wallTexture, side: THREE.BackSide })
  );
  wall.position.y = WALL_HEIGHT / 2;
  scene.add(wall);

  const innerWall = new THREE.Mesh(
    new THREE.CylinderGeometry(INNER_RADIUS, INNER_RADIUS, WALL_HEIGHT, 160, 1, true),
    new THREE.MeshBasicMaterial({ map: innerTexture, side: THREE.FrontSide })
  );
  innerWall.position.y = WALL_HEIGHT / 2;
  scene.add(innerWall);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(OUTER_RADIUS, 192),
    new THREE.MeshBasicMaterial({ map: floorTexture })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const ceiling = new THREE.Mesh(
    new THREE.CircleGeometry(OUTER_RADIUS, 192),
    new THREE.MeshBasicMaterial({ color: 0x05070f, side: THREE.DoubleSide })
  );
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = WALL_HEIGHT;
  scene.add(ceiling);

  const cornice = new THREE.Mesh(
    new THREE.CylinderGeometry(OUTER_RADIUS - 0.08, OUTER_RADIUS - 0.08, 0.14, 192, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x3D2D1B, side: THREE.BackSide })
  );
  cornice.position.y = WALL_HEIGHT - 0.34;
  scene.add(cornice);

  const corniceLine = new THREE.Mesh(
    new THREE.CylinderGeometry(OUTER_RADIUS - 0.14, OUTER_RADIUS - 0.14, 0.035, 192, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x8D6B39, side: THREE.BackSide })
  );
  corniceLine.position.y = WALL_HEIGHT - 0.43;
  scene.add(corniceLine);

  const baseboard = new THREE.Mesh(
    new THREE.CylinderGeometry(OUTER_RADIUS - 0.04, OUTER_RADIUS - 0.04, 0.22, 192, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x07080C, side: THREE.BackSide })
  );
  baseboard.position.y = 0.11;
  scene.add(baseboard);

  const baseLight = new THREE.Mesh(
    new THREE.CylinderGeometry(OUTER_RADIUS - 0.05, OUTER_RADIUS - 0.05, 0.022, 192, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x785A34, side: THREE.BackSide })
  );
  baseLight.position.y = 0.235;
  scene.add(baseLight);

  const goldMaterial = new THREE.MeshBasicMaterial({ map: goldTexture });
  const matMaterial = new THREE.MeshBasicMaterial({ color: 0x0B0A09 });
  const haloMaterial = new THREE.MeshBasicMaterial({
    map: state.haloTexture,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const innerHaloMaterial = haloMaterial.clone();
  innerHaloMaterial.opacity = 0.26;

  state.artMeshes = [];
  state.plaqueMeshes = [];
  const count = state.divisions.length;

  for (let slot = 0; slot < 27; slot += 1) {
    const divisionIndex = slot % count;
    const division = state.divisions[divisionIndex];
    const angle = -(slot + 1) * STEP;
    const group = createFrame({
      division,
      divisionIndex,
      inner: false,
      goldMaterial,
      matMaterial,
      haloMaterial,
    });
    const radius = OUTER_RADIUS * 0.991;
    group.position.set(radius * Math.cos(angle), 0, radius * Math.sin(angle));
    group.lookAt(0, 0, 0);
    scene.add(group);
    state.frameAnchors.push(new THREE.Vector3(radius * Math.cos(angle), 2.35, radius * Math.sin(angle)));
  }

  for (let slot = 0; slot < 18; slot += 1) {
    const divisionIndex = slot % count;
    const division = state.divisions[divisionIndex];
    const angle = -slot * (TAU / 18) - STEP * 0.48;
    const group = createFrame({
      division,
      divisionIndex,
      inner: true,
      goldMaterial,
      matMaterial,
      haloMaterial: innerHaloMaterial,
    });
    group.position.set(INNER_RADIUS * 1.008 * Math.cos(angle), 0, INNER_RADIUS * 1.008 * Math.sin(angle));
    group.lookAt(
      INNER_RADIUS * 2.02 * Math.cos(angle),
      0,
      INNER_RADIUS * 2.02 * Math.sin(angle)
    );
    scene.add(group);
  }

  addCeilingLights(scene);
  addDust(scene);
}

function createFrame({ division, divisionIndex, inner, goldMaterial, matMaterial, haloMaterial }) {
  const group = new THREE.Group();
  const width = inner ? 1.55 : 2.35;
  const height = inner ? 2.08 : 3.15;
  const centerY = inner ? 2.2 : 2.35;

  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(width * (inner ? 1.55 : 1.8), height * (inner ? 1.4 : 1.5)),
    haloMaterial
  );
  halo.position.set(0, centerY, -0.06);
  group.add(halo);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.14, height + 0.14, 0.1), goldMaterial);
  frame.position.set(0, centerY, 0);
  group.add(frame);

  const mat = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.018, height + 0.018), matMaterial);
  mat.position.set(0, centerY, 0.053);
  group.add(mat);

  const art = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ map: state.artTextures[divisionIndex] })
  );
  art.position.set(0, centerY, 0.061);
  art.userData.divisionId = division.id;
  art.userData.divisionIndex = divisionIndex;
  group.add(art);
  state.artMeshes.push(art);

  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(width * 0.95, width * 0.95 * (112 / 512)),
    new THREE.MeshBasicMaterial({
      map: state.plaqueTextures[divisionIndex],
      transparent: true,
      depthWrite: false,
    })
  );
  plaque.position.set(0, centerY - height / 2 - 0.2, 0.045);
  group.add(plaque);
  plaque.userData.divisionIndex = divisionIndex;
  state.plaqueMeshes.push(plaque);

  group.userData.divisionId = division.id;
  group.userData.divisionIndex = divisionIndex;
  return group;
}

function addCeilingLights(scene) {
  if (!state.haloTexture) return;
  const material = new THREE.SpriteMaterial({
    map: state.haloTexture,
    color: 0xFFD9A0,
    transparent: true,
    opacity: 0.44,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let slot = 0; slot < 18; slot += 1) {
    const angle = -slot * (TAU / 18) - STEP * 0.5;
    const sprite = new THREE.Sprite(material);
    sprite.position.set(
      OUTER_RADIUS * 0.91 * Math.cos(angle),
      WALL_HEIGHT - 0.28,
      OUTER_RADIUS * 0.91 * Math.sin(angle)
    );
    sprite.scale.set(1.1, 1.1, 1);
    scene.add(sprite);
  }
}

function addDust(scene) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(240 * 3);
  for (let i = 0; i < 240; i += 1) {
    const radius = 11.7 + Math.random() * 6.1;
    const angle = Math.random() * TAU;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = 0.35 + Math.random() * 5.4;
    positions[i * 3 + 2] = Math.sin(angle) * radius;
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color: 0xFFE2B0,
    size: 0.022,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(geometry, material);
  dust.userData.base = positions.slice();
  scene.add(dust);
  state.dust = dust;
}

/* --------------------------------------------------------------------------
   Textures updates
   -------------------------------------------------------------------------- */

function applyArtTexture(index, texture) {
  const previous = state.artTextures[index];
  state.artTextures[index] = texture;
  state.artMeshes.forEach((mesh) => {
    if (mesh.userData.divisionIndex !== index) return;
    mesh.material.map = texture;
    mesh.material.needsUpdate = true;
  });
  if (previous && previous !== texture) previous.dispose();
}

function applyPlaqueTexture(index, texture) {
  const previous = state.plaqueTextures[index];
  state.plaqueTextures[index] = texture;
  state.plaqueMeshes.forEach((mesh) => {
    if (mesh.userData.divisionIndex !== index) return;
    mesh.material.map = texture;
    mesh.material.needsUpdate = true;
  });
  if (previous && previous !== texture) previous.dispose();
}

function freshMedia(path) {
  if (!path) return "";
  const hit = state.mediaSigns.get(path);
  if (!hit || hit.expires < Date.now() + 60 * 1000) return "";
  return hit.url;
}

async function ensureMediaUrls() {
  const supabase = window.JH_SUPABASE;
  const session = window.JetroAngkatan?.getSession?.();
  const bucket = state.cohort?.media?.bucket || "jetro-angkatan";
  if (!supabase || !session?.access_token) return;
  const paths = new Set();
  state.divisions.forEach((division, index) => {
    const spotlight = spotlightOf(state.cohort, division, state.membersByDivision[index] || []);
    if (spotlight?.thumbPath) paths.add(spotlight.thumbPath);
    if (spotlight?.photoPath) paths.add(spotlight.photoPath);
  });
  const missing = [...paths].filter((path) => {
    const hit = state.mediaSigns.get(path);
    return !hit || hit.expires < Date.now() + 5 * 60 * 1000;
  });
  if (!missing.length) return;
  try {
    const response = await fetch(`${supabase.url}/storage/v1/object/sign/${bucket}`, {
      method: "POST",
      headers: {
        apikey: supabase.key,
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expiresIn: 3600, paths: missing }),
    });
    if (!response.ok) return;
    const rows = await response.json();
    if (!Array.isArray(rows)) return;
    const expires = Date.now() + 50 * 60 * 1000;
    rows.forEach((row) => {
      if (!row || row.error || !row.signedURL || !row.path) return;
      const signed = String(row.signedURL);
      const url = /^https?:\/\//i.test(signed)
        ? signed
        : `${supabase.url}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;
      state.mediaSigns.set(row.path, { url, expires });
    });
  } catch (error) {
    /* fall back to the URL exposed by the main app */
  }
}

async function hydrateArt(index, division, members) {
  const token = (state.artTokens[index] || 0) + 1;
  state.artTokens[index] = token;
  const spotlight = spotlightOf(state.cohort, division, members);
  let photo = null;
  const candidates = [
    freshMedia(spotlight?.photoPath),
    freshMedia(spotlight?.thumbPath),
    spotlight?.photoUrl,
    spotlight?.thumbUrl,
  ].filter(Boolean);
  for (const source of candidates) {
    try {
      photo = await loadImage(source);
      if (photo) break;
    } catch (error) {
      photo = null;
    }
  }
  if (!state.ready || state.artTokens[index] !== token) return;
  applyArtTexture(index, makeArtTexture(division, members, photo, index));
}

async function hydrateAll() {
  if (!state.ready) return;
  await ensureMediaUrls();
  state.divisions.forEach((division, index) => {
    hydrateArt(index, division, state.membersByDivision[index]).catch(() => {});
  });
}

/* --------------------------------------------------------------------------
   Camera / UI
   -------------------------------------------------------------------------- */

function currentFrameIndex() {
  if (!state.camera || !state.frameAnchors.length) return 0;
  state.camera.updateMatrixWorld();
  let best = -1;
  let bestScore = Infinity;
  state.frameAnchors.forEach((anchor, index) => {
    const projected = tmpProject.copy(anchor).project(state.camera);
    if (projected.z < -1 || projected.z > 1) return;
    if (Math.abs(projected.x) > 1.15) return;
    const score = Math.abs(projected.x) + Math.abs(projected.y) * 0.12;
    if (score < bestScore) {
      bestScore = score;
      best = index;
    }
  });
  return best >= 0 ? best : mod(Math.round((START - state.theta) / STEP), state.frameCount);
}

function updateCamera() {
  const theta = state.theta;
  const camera = state.camera;
  if (!camera) return;
  camera.position.set(WALK_RADIUS * Math.cos(theta), 1.95, WALK_RADIUS * Math.sin(theta));
  tmpTangent.set(Math.sin(theta), 0, -Math.cos(theta));
  tmpNormal.set(Math.cos(theta), 0, Math.sin(theta));
  const yaw = 0.36;
  tmpLook
    .copy(tmpTangent)
    .multiplyScalar(Math.cos(yaw))
    .addScaledVector(tmpNormal, Math.sin(yaw))
    .normalize();
  camera.lookAt(camera.position.x + tmpLook.x, 1.99, camera.position.z + tmpLook.z);
}

function updateCaption(force = false) {
  if (!state.divisions.length) return;
  const frame = currentFrameIndex();
  const index = frame % state.divisions.length;
  if (!force && index === state.currentIndex) return;
  state.currentIndex = index;
  const division = state.divisions[index];
  const members = state.membersByDivision[index] || [];
  const lead = leadOf(state.cohort, division, members);
  if (dom.index) dom.index.textContent = `${pad(index + 1)} / ${pad(state.divisions.length)}`;
  if (dom.title) dom.title.textContent = division.name;
  if (dom.meta) {
    dom.meta.textContent = `${members.length} anggota · ${
      lead ? `Koordinator ${lead.name}` : "Koordinator belum tercatat"
    }`;
  }
  if (dom.status) {
    dom.status.textContent = `Divisi ${index + 1} dari ${state.divisions.length}: ${division.name}, ${
      members.length
    } anggota.`;
  }
  state.dots.forEach((dot, dotIndex) => {
    dot.classList.toggle("is-on", dotIndex === index);
  });
  if (dom.tip && !dom.tip.hidden && state.hoveredId) {
    const hovered = state.divisions.find((item) => item.id === state.hoveredId);
    if (hovered) dom.tip.textContent = `Buka ${hovered.name}`;
  }
}

function buildDots() {
  if (!dom.dots) return;
  dom.dots.innerHTML = state.divisions.map(() => "<i></i>").join("");
  state.dots = Array.from(dom.dots.children);
}

function step(direction) {
  if (!state.ready) return;
  state.target -= direction * STEP;
  updateCaption();
}

function openCurrent() {
  const frame = currentFrameIndex();
  const division = state.divisions[frame % state.divisions.length];
  if (division) window.JetroAngkatan?.openDivisionDialog?.(division.id);
}

function openDivision(id) {
  if (id) window.JetroAngkatan?.openDivisionDialog?.(id);
}

function pointToCanvas(event) {
  const rect = dom.canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
    width: rect.width,
    height: rect.height,
  };
}

function pickDivision(event) {
  if (!state.camera) return null;
  const point = pointToCanvas(event);
  pointer.x = (point.x / point.width) * 2 - 1;
  pointer.y = -(point.y / point.height) * 2 + 1;
  raycaster.setFromCamera(pointer, state.camera);
  const hits = raycaster.intersectObjects(state.artMeshes, false);
  if (!hits.length) return null;
  const divisionId = hits[0].object.userData.divisionId;
  return state.divisions.find((division) => division.id === divisionId) || null;
}

function updateTip(division, event) {
  if (!dom.tip) return;
  if (!division) {
    dom.tip.hidden = true;
    state.hoveredId = null;
    dom.canvas.style.cursor = state.dragging ? "grabbing" : "grab";
    return;
  }
  state.hoveredId = division.id;
  const point = pointToCanvas(event);
  dom.tip.textContent = `Buka ${division.name}`;
  dom.tip.hidden = false;
  dom.tip.style.left = `${clamp(point.x, 46, point.width - 46)}px`;
  dom.tip.style.top = `${clamp(point.y, 28, point.height - 16)}px`;
  dom.canvas.style.cursor = "pointer";
}

/* --------------------------------------------------------------------------
   Events
   -------------------------------------------------------------------------- */

function bindEvents() {
  dom.open?.addEventListener("click", openCurrent);
  dom.prev?.addEventListener("click", () => step(-1));
  dom.next?.addEventListener("click", () => step(1));
  dom.skip?.addEventListener("click", () => {
    document.querySelector("#membersSection")?.scrollIntoView({
      behavior: state.reducing ? "auto" : "smooth",
      block: "start",
    });
  });

  dom.canvas.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dom.canvas.focus({ preventScroll: true });
    try {
      dom.canvas.setPointerCapture?.(event.pointerId);
    } catch (error) {
      /* synthetic pointers and some touch browsers cannot be captured */
    }
    state.dragging = false;
    state.drag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      moved: 0,
    };
  });

  dom.canvas.addEventListener("pointermove", (event) => {
    const drag = state.drag;
    if (drag && drag.id === event.pointerId) {
      const dx = event.clientX - drag.lastX;
      const dy = event.clientY - drag.lastY;
      drag.lastX = event.clientX;
      drag.lastY = event.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.moved > 4) {
        state.dragging = true;
        state.target += dx * 0.0032;
        if (Math.abs(dx) > 0.4) state.target += dy * 0.0004;
        updateTip(null, event);
      }
      return;
    }
    if (event.pointerType === "mouse") {
      updateTip(pickDivision(event), event);
    }
  });

  const endDrag = (event) => {
    const drag = state.drag;
    if (!drag || drag.id !== event.pointerId) return;
    const moved = drag.moved;
    state.drag = null;
    state.dragging = false;
    if (moved < 7) {
      const division = pickDivision(event);
      if (division) openDivision(division.id);
    }
    updateTip(null, event);
  };

  dom.canvas.addEventListener("pointerup", endDrag);
  dom.canvas.addEventListener("pointercancel", (event) => {
    state.drag = null;
    state.dragging = false;
    updateTip(null, event);
  });
  dom.canvas.addEventListener("pointerleave", (event) => {
    if (!state.drag) updateTip(null, event);
  });

  dom.canvas.addEventListener("wheel", (event) => {
    if (!state.ready) return;
    const delta = event.deltaMode === 1 ? event.deltaY * 18 : event.deltaY;
    if (!delta) return;
    event.preventDefault();
    state.target -= delta * 0.0016;
    updateCaption();
  }, { passive: false });

  dom.canvas.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      step(1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openCurrent();
    }
  });

  state.resizeObserver = new ResizeObserver(resize);
  state.resizeObserver.observe(dom.gallery);

  const onMotionChange = () => {
    state.reducing = REDUCED.matches;
    if (state.reducing) state.theta = state.target;
  };
  REDUCED.addEventListener?.("change", onMotionChange);
}

function observeVisibility() {
  if (!("IntersectionObserver" in window)) return;
  state.visibleObserver = new IntersectionObserver(
    (entries) => {
      state.visible = entries.some((entry) => entry.isIntersecting);
      if (state.visible) state.lastFrame = performance.now();
    },
    { threshold: 0.02 }
  );
  state.visibleObserver.observe(dom.gallery);
}

function resize() {
  if (!state.renderer || !state.camera || !dom.gallery) return;
  const width = dom.gallery.clientWidth;
  const height = dom.gallery.clientHeight;
  if (!width || !height) return;
  state.camera.aspect = width / height;
  state.camera.fov = width / height < 0.95 ? 68 : 58;
  state.camera.updateProjectionMatrix();
  state.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  state.renderer.setSize(width, height, false);
}

function animate(now) {
  if (!state.ready) return;
  const delta = Math.min(0.05, Math.max(0.001, (now - state.lastFrame) / 1000));
  state.lastFrame = now;
  if (!state.visible || document.hidden) return;

  if (state.reducing) {
    state.theta = state.target;
  } else {
    const follow = 1 - Math.exp(-delta / 0.34);
    state.theta += (state.target - state.theta) * follow;
  }

  updateCamera();
  updateCaption();

  if (state.dust && !state.reducing) {
    const positions = state.dust.geometry.attributes.position;
    const base = state.dust.userData.base;
    for (let i = 0; i < positions.count; i += 1) {
      const y = base[i * 3 + 1] + (now * 0.00005) % 5.4;
      positions.array[i * 3 + 1] = 0.35 + (y % 5.4);
    }
    positions.needsUpdate = true;
  }

  state.renderer.render(state.scene, state.camera);
}

/* --------------------------------------------------------------------------
   Start
   -------------------------------------------------------------------------- */

window.JetroDivisionGallery = api();

window.addEventListener("jh:angkatan-ready", () => {
  if (state.ready) hydrateAll();
  else boot();
});
window.addEventListener("jh:angkatan-data", () => (state.ready ? scheduleRefresh() : boot()));
window.addEventListener("jh:angkatan-saved", () => state.ready && scheduleRefresh());
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) state.lastFrame = performance.now();
});
boot();
