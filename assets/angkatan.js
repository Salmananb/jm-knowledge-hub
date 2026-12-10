/* ==========================================================================
   Jetro Hub — Angkatan experience
   Data source: assets/angkatan-data.js
   Member photos: Supabase Storage (private bucket), loaded as signed URLs.
   This file owns rendering and interaction only; it never stores image blobs.
   ========================================================================== */

(function () {
  "use strict";

  const DATA = window.JETRO_ANGKATAN_DATA;
  if (!DATA || !Array.isArray(DATA.cohorts)) return;

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const REDUCED = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
  const SMALL = window.matchMedia
    ? window.matchMedia("(max-width: 820px)").matches
    : window.innerWidth <= 820;
  const STACKED = window.matchMedia
    ? window.matchMedia("(max-width: 1240px)").matches
    : window.innerWidth <= 1240;
  const VIEW_KEY = "jh.angkatan.view";
  const COHORT_KEY = "jh.angkatan.cohort";

  const state = {
    cohortId: "",
    view: "3d",
    selectedDivisionId: null,
    activeDivisionId: null,
    filter: "all",
    query: "",
    visibleMemberIds: [],
    modalList: [],
    modalIndex: 0,
    modalMemberId: null,
    active: false,
    mediaError: false,
    mediaReady: false,
    dataReady: false,
    remoteAttempted: false,
    dataSource: "bundled",
    lastRemoteAt: null,
    lastSavedAt: null,
  };

  const mediaCache = new Map();
  const indexCache = new WeakMap();
  const dom = {};
  let renderer = null;
  let mediaPromise = null;
  let mediaCohortId = null;
  let searchTimer = null;
  let modalCloseTimer = null;
  let lastToastKey = "";

  /* ----------------------------------------------------------------------
     Small helpers
     ---------------------------------------------------------------------- */

  const esc = (value) =>
    String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
      switch (character) {
        case "&":
          return "&amp;";
        case "<":
          return "&lt;";
        case ">":
          return "&gt;";
        case '"':
          return "&quot;";
        default:
          return "&#39;";
      }
    });

  const safeColor = (value) =>
    /^#[0-9a-f]{3,8}$/i.test(String(value || "")) ? value : "#0f766e";

  const divisionGradientPartners = {
    bisnis: "#7da3bb",
    "bisnis-support": "#7da3bb",
    finance: "#ddad95",
    risk: "#bf9fa5",
    it: "#b0aec6",
    operation: "#bad9e6",
    engineering: "#ebc9ae",
    hukum: "#b0aec6",
    marcomm: "#efcebe",
  };

  const divisionGradient2 = (division) =>
    safeColor(divisionGradientPartners[division?.id] || "#b0aec6");

  const initials = (name) => {
    const parts = String(name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (!parts.length) return "JH";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const easeOutCubic = (value) => 1 - Math.pow(1 - value, 3);

  const chunk = (items, size) => {
    const result = [];
    for (let index = 0; index < items.length; index += size) {
      result.push(items.slice(index, index + size));
    }
    return result;
  };

  const readStore = (key) => {
    try {
      return window.localStorage.getItem(key);
    } catch (error) {
      return null;
    }
  };

  const writeStore = (key, value) => {
    try {
      window.localStorage.setItem(key, value);
    } catch (error) {
      /* Storage can be unavailable; the UI still works without persistence. */
    }
  };

  const smoothBehavior = () => (REDUCED ? "auto" : "smooth");

  const toast = (message) => {
    if (typeof window.JHToast === "function") window.JHToast(message);
  };

  const toastOnce = (key, message) => {
    if (lastToastKey === key) return;
    lastToastKey = key;
    toast(message);
  };

  /* ----------------------------------------------------------------------
     Data access
     ---------------------------------------------------------------------- */

  function indexCohort(cohort) {
    if (!cohort) return { members: new Map(), divisions: new Map(), memberOrder: new Map() };
    if (indexCache.has(cohort)) return indexCache.get(cohort);
    const members = new Map();
    const divisions = new Map();
    const memberOrder = new Map();
    cohort.members.forEach((member, index) => {
      members.set(member.id, member);
      memberOrder.set(member.id, index);
    });
    cohort.divisions.forEach((division) => divisions.set(division.id, division));
    const index = { members, divisions, memberOrder };
    indexCache.set(cohort, index);
    return index;
  }

  const getCohort = () => DATA.cohorts.find((cohort) => cohort.id === state.cohortId) || DATA.cohorts[0];

  function getMember(cohort, id) {
    return indexCohort(cohort).members.get(id) || null;
  }

  function getDivision(cohort, id) {
    return indexCohort(cohort).divisions.get(id) || null;
  }

  function divisionOf(cohort, member) {
    if (!member) return null;
    return getDivision(cohort, member.divisionId);
  }

  function memberPositions(cohort, member) {
    if (!member) return [];
    const positions = [];
    if (cohort.leadership && cohort.leadership.ketuaId === member.id) {
      positions.push({ title: "Ketua Angkatan", scope: "cohort" });
    }
    if (cohort.leadership && Array.isArray(cohort.leadership.wakilIds) && cohort.leadership.wakilIds.includes(member.id)) {
      positions.push({ title: "Wakil Ketua", scope: "cohort" });
    }
    cohort.divisions.forEach((division) => {
      if (division.leadId === member.id) {
        positions.push({
          title: division.leadTitle || "Koordinator Divisi",
          scope: "division",
          divisionId: division.id,
        });
      }
    });
    if (Array.isArray(member.positions)) {
      member.positions.forEach((position) => {
        if (!position) return;
        positions.push(typeof position === "string" ? { title: position, scope: "custom" } : position);
      });
    }
    return positions;
  }

  function primaryPosition(cohort, member) {
    const positions = memberPositions(cohort, member);
    return positions.length ? positions[0].title : "Anggota";
  }

  function roleRank(cohort, member) {
    const title = primaryPosition(cohort, member);
    if (title === "Ketua Angkatan") return 0;
    if (title === "Wakil Ketua") return 1;
    if (cohort.divisions.some((division) => division.leadId === member.id)) return 2;
    return 3;
  }

  function sortedMembers(cohort) {
    if (!cohort) return [];
    const order = indexCohort(cohort).memberOrder;
    return cohort.members.slice().sort((a, b) => {
      const rank = roleRank(cohort, a) - roleRank(cohort, b);
      if (rank !== 0) return rank;
      return (order.get(a.id) || 0) - (order.get(b.id) || 0);
    });
  }

  function membersOfDivision(cohort, division) {
    if (!cohort || !division) return [];
    const index = indexCohort(cohort);
    const rank = (member) => roleRank(cohort, member);
    const order = index.memberOrder;
    return division.memberIds
      .map((id) => index.members.get(id))
      .filter(Boolean)
      .sort((a, b) => {
        const rankDiff = rank(a) - rank(b);
        if (rankDiff !== 0) return rankDiff;
        return (order.get(a.id) || 0) - (order.get(b.id) || 0);
      });
  }

  function leaderIds(cohort) {
    if (!cohort) return [];
    return [cohort.leadership?.ketuaId, ...(cohort.leadership?.wakilIds || [])].filter(Boolean);
  }

  function leadershipMembers(cohort) {
    const index = indexCohort(cohort);
    const ketua = index.members.get(cohort.leadership?.ketuaId);
    const wakil = (cohort.leadership?.wakilIds || []).map((id) => index.members.get(id)).filter(Boolean);
    return { ketua, wakil };
  }

  function cohortStats(cohort) {
    if (!cohort || !cohort.available) {
      return { members: 0, divisions: 0, leaders: 0, largest: null, largestCount: 0 };
    }
    const leaders = new Set(leaderIds(cohort));
    cohort.divisions.forEach((division) => {
      if (division.leadId) leaders.add(division.leadId);
    });
    let largest = null;
    let largestCount = 0;
    cohort.divisions.forEach((division) => {
      const count = division.memberIds.length;
      if (count > largestCount) {
        largest = division;
        largestCount = count;
      }
    });
    return {
      members: cohort.members.length,
      divisions: cohort.divisions.length,
      leaders: leaders.size,
      largest,
      largestCount,
    };
  }

  function mediaUrlFor(member, full) {
    if (!member) return "";
    return full ? member.photoUrl || member.thumbUrl || "" : member.thumbUrl || member.photoUrl || "";
  }

  function photoMarkup(member, options = {}) {
    if (!member) return "";
    const source = mediaUrlFor(member, Boolean(options.full));
    const alt = options.alt || "";
    if (source) {
      return `<img src="${esc(source)}" alt="${esc(alt)}" loading="${options.eager ? "eager" : "lazy"}" decoding="async">`;
    }
    return `<span class="photo-fallback"${alt ? ` role="img" aria-label="${esc(alt)}"` : ' aria-hidden="true"'}>${esc(
      initials(member.name)
    )}</span>`;
  }

  function instagramHandle(member) {
    const handle = String(member?.instagram || "").trim().replace(/^@+/, "");
    return /^[A-Za-z0-9._]+$/.test(handle) ? handle : "";
  }

  function getSession() {
    const supabase = window.JH_SUPABASE;
    if (!supabase || typeof supabase.getSession !== "function") return null;
    try {
      return supabase.getSession();
    } catch (error) {
      return null;
    }
  }

  function canEdit() {
    const session = getSession();
    return Boolean(session && ["owner", "admin", "maintainer"].includes(session.role));
  }

  function slugify(value) {
    return String(value || "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 90);
  }

  function normalizeKey(value) {
    return String(value || "")
      .replace(/\.[a-z0-9]{2,5}$/i, "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/^\s*\d+\s*[\s._-]+\s*/, "")
      .replace(/\b(thumb|thumbnail|foto|photo|profile|profil)\b/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  function uniqueId(base, taken) {
    const stem = slugify(base) || "item";
    let id = stem;
    let counter = 2;
    while (taken.has(id)) {
      id = `${stem}-${counter}`;
      counter += 1;
    }
    return id;
  }

  function findMemberByFilename(cohort, filename) {
    if (!cohort) return null;
    const lookup = new Map();
    cohort.members.forEach((member) => {
      [member.id, member.name, member.displayName, `${member.name} ${member.idJetro || ""}`].forEach(
        (value) => {
          const key = normalizeKey(value);
          if (key && !lookup.has(key)) lookup.set(key, member);
        }
      );
    });
    const key = normalizeKey(filename);
    if (!key) return null;
    return lookup.get(key) || lookup.get(key.replace(/-\d+$/, "")) || null;
  }

  function normalizeRoadster(value) {
    const compact = String(value || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
    const digits = compact.replace(/^JET/, "").replace(/^0+/, "");
    if (!digits || !/^\d+$/.test(digits)) return "";
    return `JET${digits.padStart(5, "0")}`;
  }

  function findMemberByRoadster(cohort, value) {
    if (!cohort) return null;
    const normalized = normalizeRoadster(value);
    if (!normalized) return null;
    return (
      cohort.members.find(
        (member) => String(member.idJetro || "").toUpperCase() === normalized
      ) || null
    );
  }

  function lookupRoadster(value) {
    const cohort = getCohort();
    const status = dom.roadsterStatus;
    if (!cohort || !cohort.available) {
      if (status) {
        status.textContent = "Data angkatan belum tersedia.";
        status.className = "roadster-status is-error";
      }
      return null;
    }
    const normalized = normalizeRoadster(value);
    if (!normalized) {
      if (status) {
        status.textContent = "Masukkan nomor Roadster yang valid, misalnya JET00280 atau 280.";
        status.className = "roadster-status is-error";
      }
      return null;
    }
    const member = findMemberByRoadster(cohort, normalized);
    if (!member) {
      if (status) {
        status.textContent = `Nomor ${normalized} tidak ditemukan di Angkatan ${cohort.year} — ${cohort.name}.`;
        status.className = "roadster-status is-error";
      }
      return null;
    }
    if (status) {
      status.textContent = `${normalized} · ${member.name}`;
      status.className = "roadster-status is-ok";
    }
    openMember(member.id);
    return member;
  }

  function activityScope(cohort = getCohort()) {
    if (!cohort) return null;
    return {
      angkatanId: cohort.id,
      angkatanYear: cohort.year,
      batch: cohort.batch,
      label: `Angkatan ${cohort.year} — ${cohort.name}`,
      memberIds: cohort.members.map((member) => member.id),
      roadsterNumbers: cohort.members.map((member) => member.idJetro),
      members: cohort.members.map((member) => {
        const division = divisionOf(cohort, member);
        return {
          id: member.id,
          fullName: member.name,
          roadsterNumber: member.idJetro,
          divisionId: member.divisionId,
          divisionName: division ? division.name : null,
          position: primaryPosition(cohort, member),
        };
      }),
    };
  }

  /* ----------------------------------------------------------------------
     Supabase Storage signed URLs
     ---------------------------------------------------------------------- */

  async function signPaths(bucket, paths) {
    const supabase = window.JH_SUPABASE;
    const session = getSession();
    if (!supabase || !session || !session.access_token || !paths.length) return new Map();
    const result = new Map();
    for (const pathsChunk of chunk(Array.from(new Set(paths)), 50)) {
      const response = await fetch(
        `${supabase.url}/storage/v1/object/sign/${encodeURIComponent(bucket)}`,
        {
          method: "POST",
          headers: {
            apikey: supabase.key,
            Authorization: `Bearer ${session.access_token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ expiresIn: 3600, paths: pathsChunk }),
        }
      );
      if (!response.ok) throw new Error(`Storage sign failed (${response.status})`);
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("Storage sign returned an unexpected body");
      rows.forEach((row) => {
        if (!row || row.error || !row.signedURL || !row.path) return;
        const signed = String(row.signedURL);
        const url = /^https?:\/\//i.test(signed)
          ? signed
          : `${supabase.url}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;
        result.set(row.path, { url, expires: Date.now() + 3500 * 1000 });
      });
    }
    return result;
  }

  async function hydrateMedia(cohort, force = false) {
    if (!cohort || !cohort.available || !cohort.media || !cohort.media.bucket) return;
    if (!force && mediaCohortId === cohort.id && mediaPromise) return mediaPromise;

    const supabase = window.JH_SUPABASE;
    const session = getSession();
    if (!supabase || !session || !session.access_token) {
      state.mediaError = false;
      return;
    }

    const bucket = cohort.media.bucket;
    const paths = [];
    cohort.members.forEach((member) => {
      if (member.thumbPath) paths.push(member.thumbPath);
      if (member.photoPath) paths.push(member.photoPath);
    });
    if (!paths.length) return;

    const uniquePaths = Array.from(new Set(paths));
    const now = Date.now();
    const missing = uniquePaths.filter((path) => {
      const hit = mediaCache.get(path);
      return !hit || hit.expires < now + 60 * 1000;
    });

    const apply = () => {
      cohort.members.forEach((member) => {
        member.thumbUrl = mediaCache.get(member.thumbPath)?.url || "";
        member.photoUrl = mediaCache.get(member.photoPath)?.url || "";
      });
    };

    if (!missing.length) {
      apply();
      state.mediaError = false;
      return;
    }

    mediaCohortId = cohort.id;
    mediaPromise = (async () => {
      let failed = false;
      try {
        for (const pathsChunk of chunk(missing, 50)) {
          const signed = await signPaths(bucket, pathsChunk);
          signed.forEach((value, path) => mediaCache.set(path, value));
          if (!signed.size && pathsChunk.length) failed = true;
        }
      } catch (error) {
        failed = true;
      }
      apply();
      state.mediaError = failed;
      state.mediaReady = !failed;
      if (failed) toastOnce("media-failed", "Sebagian foto belum dapat dimuat dari Supabase Storage.");
    })();

    try {
      await mediaPromise;
    } finally {
      mediaPromise = null;
    }
  }

  function ensureMedia(cohort, force = false) {
    if (!state.active) return Promise.resolve();
    return hydrateMedia(cohort, force);
  }

  function canvasBlob(canvas, type, quality) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => resolve(blob), type, quality);
    });
  }

  async function loadBitmap(file) {
    if (window.createImageBitmap) {
      try {
        return await window.createImageBitmap(file);
      } catch (error) {
        /* fall through to an <img> decoder */
      }
    }
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(url);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Format foto tidak didukung browser."));
      };
      image.src = url;
    });
  }

  async function makePhotoBlobs(file) {
    const bitmap = await loadBitmap(file);
    const width = bitmap.width || bitmap.naturalWidth;
    const height = bitmap.height || bitmap.naturalHeight;
    if (!width || !height) throw new Error("Foto tidak memiliki ukuran yang valid.");
    const target = 4 / 5;
    let sourceW;
    let sourceH;
    let sourceX;
    let sourceY;
    if (width / height > target) {
      sourceH = height;
      sourceW = height * target;
      sourceX = (width - sourceW) / 2;
      sourceY = 0;
    } else {
      sourceW = width;
      sourceH = width / target;
      sourceX = 0;
      sourceY = (height - sourceH) * 0.12;
    }

    const draw = (canvasWidth, canvasHeight) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvasWidth;
      canvas.height = canvasHeight;
      const context = canvas.getContext("2d");
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, sourceX, sourceY, sourceW, sourceH, 0, 0, canvasWidth, canvasHeight);
      return canvas;
    };

    let type = "image/webp";
    let ext = "webp";
    let full = await canvasBlob(draw(420, 525), type, 0.82);
    let thumb = await canvasBlob(draw(160, 200), type, 0.8);
    if (!full || !thumb) {
      type = "image/jpeg";
      ext = "jpg";
      full = await canvasBlob(draw(420, 525), type, 0.86);
      thumb = await canvasBlob(draw(160, 200), type, 0.84);
    }
    if (!full || !thumb) throw new Error("Foto gagal diproses.");
    return { full, thumb, ext, type };
  }

  async function uploadObject(bucket, path, blob) {
    const supabase = window.JH_SUPABASE;
    const session = getSession();
    if (!supabase || !session || !session.access_token) throw new Error("Sesi login tidak ditemukan.");
    if (!canEdit()) throw new Error("Akses upload hanya untuk owner, admin, atau maintainer.");
    const encodedPath = String(path)
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/");
    const response = await fetch(
      `${supabase.url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`,
      {
        method: "POST",
        headers: {
          apikey: supabase.key,
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": blob.type || "application/octet-stream",
          "cache-control": "max-age=31536000",
          "x-upsert": "true",
        },
        body: blob,
      }
    );
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`Upload foto gagal (${response.status})${body ? `: ${body.slice(0, 180)}` : ""}`);
    }
  }

  async function deleteObjects(bucket, paths) {
    const supabase = window.JH_SUPABASE;
    const session = getSession();
    if (!supabase || !session || !session.access_token || !paths.length) return;
    const response = await fetch(
      `${supabase.url}/storage/v1/object/${encodeURIComponent(bucket)}`,
      {
        method: "DELETE",
        headers: {
          apikey: supabase.key,
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ prefixes: paths }),
      }
    );
    if (!response.ok && response.status !== 404) {
      throw new Error(`Hapus foto gagal (${response.status})`);
    }
  }

  async function uploadMemberPhoto(cohort, member, file) {
    if (!canEdit()) throw new Error("Akses upload hanya untuk owner, admin, atau maintainer.");
    if (!cohort || !member || !file) throw new Error("Anggota atau file tidak valid.");
    if (file.size > 5 * 1024 * 1024) throw new Error("Ukuran foto maksimal 5 MB.");
    const media = cohort.media && cohort.media.bucket
      ? cohort.media
      : { bucket: "jetro-angkatan", prefix: cohort.id };
    cohort.media = media;
    const generated = await makePhotoBlobs(file);
    const fullPath = `${media.prefix}/photos/${member.id}.${generated.ext}`;
    const thumbPath = `${media.prefix}/thumbs/${member.id}.${generated.ext}`;
    const oldPaths = [member.photoPath, member.thumbPath].filter(Boolean);
    await uploadObject(media.bucket, fullPath, generated.full);
    await uploadObject(media.bucket, thumbPath, generated.thumb);
    const stale = oldPaths.filter((path) => path !== fullPath && path !== thumbPath);
    if (stale.length) deleteObjects(media.bucket, stale).catch(() => {});
    member.photoPath = fullPath;
    member.thumbPath = thumbPath;
    member.photoUpdatedAt = Date.now();
    mediaCache.delete(fullPath);
    mediaCache.delete(thumbPath);
    try {
      const signed = await signPaths(media.bucket, [fullPath, thumbPath]);
      member.photoUrl = signed.get(fullPath)?.url || "";
      member.thumbUrl = signed.get(thumbPath)?.url || "";
    } catch (error) {
      member.photoUrl = "";
      member.thumbUrl = "";
    }
    return { fullPath, thumbPath, ext: generated.ext };
  }

  async function deleteMemberPhoto(cohort, member) {
    if (!canEdit()) throw new Error("Akses hapus foto hanya untuk owner, admin, atau maintainer.");
    const bucket = cohort?.media?.bucket || "jetro-angkatan";
    const paths = [member?.photoPath, member?.thumbPath].filter(Boolean);
    if (paths.length) await deleteObjects(bucket, paths);
    if (member) {
      member.photoPath = "";
      member.thumbPath = "";
      member.photoUrl = "";
      member.thumbUrl = "";
    }
  }

  /* ----------------------------------------------------------------------
     Persistent Angkatan state (Supabase table angkatan_state)
     ---------------------------------------------------------------------- */

  function sanitizeData(data) {
    if (!data || !Array.isArray(data.cohorts)) return false;
    const seenCohorts = new Set();
    data.cohorts = data.cohorts.filter((cohort) => {
      if (!cohort || !cohort.id || seenCohorts.has(cohort.id)) return false;
      seenCohorts.add(cohort.id);
      return true;
    });
    data.cohorts.forEach((cohort) => {
      cohort.divisions = Array.isArray(cohort.divisions) ? cohort.divisions : [];
      cohort.members = Array.isArray(cohort.members) ? cohort.members : [];
      cohort.leadership = cohort.leadership || { ketuaId: null, wakilIds: [] };
      if (!Array.isArray(cohort.leadership.wakilIds)) cohort.leadership.wakilIds = [];
      cohort.notes = Array.isArray(cohort.notes) ? cohort.notes : [];
      cohort.media = cohort.media && cohort.media.bucket
        ? cohort.media
        : { bucket: "jetro-angkatan", prefix: cohort.id };
      const memberMap = new Map();
      cohort.members.forEach((member) => {
        if (!member || !member.id || memberMap.has(member.id)) return;
        member.positions = Array.isArray(member.positions) ? member.positions : [];
        memberMap.set(member.id, member);
      });
      cohort.members = Array.from(memberMap.values());
      const divisionIds = new Set();
      cohort.divisions = cohort.divisions.filter((division) => {
        if (!division || !division.id || divisionIds.has(division.id)) return false;
        divisionIds.add(division.id);
        return true;
      });
      cohort.members.forEach((member) => {
        if (!divisionIds.has(member.divisionId)) member.divisionId = "";
      });
      cohort.divisions.forEach((division) => {
        division.memberIds = Array.isArray(division.memberIds)
          ? division.memberIds.filter((id) => {
              const member = memberMap.get(id);
              return member && member.divisionId === division.id;
            })
          : [];
        cohort.members.forEach((member) => {
          if (member.divisionId === division.id && !division.memberIds.includes(member.id)) {
            division.memberIds.push(member.id);
          }
        });
        if (division.leadId) {
          const lead = memberMap.get(division.leadId);
          if (!lead || lead.divisionId !== division.id) division.leadId = null;
        }
      });
      if (cohort.leadership.ketuaId && !memberMap.has(cohort.leadership.ketuaId)) {
        cohort.leadership.ketuaId = null;
      }
      cohort.leadership.wakilIds = cohort.leadership.wakilIds.filter((id) => memberMap.has(id));
      if (cohort.leadership.ketuaId && cohort.leadership.wakilIds.includes(cohort.leadership.ketuaId)) {
        cohort.leadership.wakilIds = cohort.leadership.wakilIds.filter(
          (id) => id !== cohort.leadership.ketuaId
        );
      }
    });
    return true;
  }

  function replaceData(next, options = {}) {
    if (!next || !Array.isArray(next.cohorts) || !next.cohorts.length) {
      throw new Error("Data angkatan tidak valid.");
    }
    DATA.schemaVersion = next.schemaVersion || 2;
    DATA.sourceNotes = Array.isArray(next.sourceNotes) ? next.sourceNotes : DATA.sourceNotes;
    DATA.cohorts = next.cohorts;
    sanitizeData(DATA);
    if (!DATA.cohorts.some((cohort) => cohort.id === state.cohortId)) {
      const active = DATA.cohorts.find((cohort) => cohort.available) || DATA.cohorts[0];
      state.cohortId = active ? active.id : "";
    }
    state.selectedDivisionId = null;
    state.mediaError = false;
    state.mediaReady = false;
    if (options.render !== false) refreshAll();
    window.dispatchEvent(new CustomEvent("jh:angkatan-data", { detail: { source: state.dataSource } }));
  }

  function statePayload() {
    return {
      schemaVersion: DATA.schemaVersion || 2,
      app: DATA.app || "Jetro Hub",
      generatedFrom: DATA.generatedFrom || null,
      sourceNotes: DATA.sourceNotes || [],
      cohorts: DATA.cohorts,
    };
  }

  async function loadState(options = {}) {
    const supabase = window.JH_SUPABASE;
    const session = getSession();
    if (!supabase || !session || !session.access_token) {
      state.dataReady = true;
      state.remoteAttempted = true;
      return false;
    }
    if (state.remoteAttempted && !options.force) {
      if (options.render) refreshAll();
      return Boolean(state.dataSource === "supabase");
    }
    state.remoteAttempted = true;
    try {
      const response = await fetch(
        `${supabase.url}/rest/v1/angkatan_state?id=eq.main&select=data,updated_at`,
        {
          headers: {
            apikey: supabase.key,
            Authorization: `Bearer ${session.access_token}`,
          },
        }
      );
      if (response.ok) {
        const rows = await response.json();
        const remote = rows[0] && rows[0].data;
        if (remote && Array.isArray(remote.cohorts) && remote.cohorts.length) {
          state.dataSource = "supabase";
          state.lastRemoteAt = rows[0].updated_at || null;
          replaceData(remote, { render: false });
          state.dataReady = true;
          if (options.render !== false) refreshAll();
          window.dispatchEvent(new CustomEvent("jh:angkatan-data", { detail: { source: "supabase" } }));
          return true;
        }
      }
      state.dataSource = "bundled";
    } catch (error) {
      state.dataSource = "bundled";
    }
    state.dataReady = true;
    if (options.render !== false) refreshAll();
    window.dispatchEvent(new CustomEvent("jh:angkatan-data", { detail: { source: state.dataSource } }));
    return false;
  }

  async function saveState() {
    if (!canEdit()) throw new Error("Akses simpan hanya untuk owner, admin, atau maintainer.");
    const supabase = window.JH_SUPABASE;
    const session = getSession();
    if (!supabase || !session || !session.access_token) throw new Error("Sesi login tidak ditemukan.");
    sanitizeData(DATA);
    const response = await fetch(`${supabase.url}/rest/v1/angkatan_state?on_conflict=id`, {
      method: "POST",
      headers: {
        apikey: supabase.key,
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify({
        id: "main",
        data: statePayload(),
        updated_by: session.uid || null,
      }),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      throw new Error(`Gagal menyimpan ke Supabase (${response.status})${body ? `: ${body.slice(0, 180)}` : ""}`);
    }
    state.dataSource = "supabase";
    state.lastSavedAt = Date.now();
    state.dataReady = true;
    window.dispatchEvent(new CustomEvent("jh:angkatan-saved", { detail: { at: state.lastSavedAt } }));
    return true;
  }

  async function commit(mutator, options = {}) {
    if (!canEdit()) throw new Error("Akses edit hanya untuk owner, admin, atau maintainer.");
    const result = await mutator(DATA);
    sanitizeData(DATA);
    if (!DATA.cohorts.some((cohort) => cohort.id === state.cohortId)) {
      const active = DATA.cohorts.find((cohort) => cohort.available) || DATA.cohorts[0];
      state.cohortId = active ? active.id : "";
      state.selectedDivisionId = null;
    }
    refreshAll();
    if (options.save !== false) await saveState();
    return result;
  }

  async function ensureReady() {
    if (state.dataReady) return;
    await loadState({ render: true });
  }

  /* ----------------------------------------------------------------------
     Cohort picker & hero
     ---------------------------------------------------------------------- */

  function renderCohortCards() {
    if (!dom.cohortGrid) return;
    const cohorts = DATA.cohorts.slice().sort((a, b) => (a.year || 0) - (b.year || 0));
    dom.cohortGrid.innerHTML = cohorts
      .map((cohort) => {
        const active = cohort.id === state.cohortId;
        const stats = cohortStats(cohort);
        const meta = cohort.available
          ? `<span><b>${stats.members}</b> anggota</span><span class="dot-sep">·</span><span><b>${stats.divisions}</b> divisi</span>`
          : `<span>Data struktur belum tersedia</span>`;
        return `<button class="cohort-card${active ? " is-active" : ""}${cohort.available ? "" : " is-muted"}" type="button" data-cohort="${esc(
          cohort.id
        )}" aria-pressed="${active ? "true" : "false"}">
          <span class="cohort-top"><span class="cohort-year">${esc(cohort.year)}</span><span class="cohort-status">${esc(
          cohort.statusLabel || cohort.status
        )}</span></span>
          <h3>${esc(cohort.name)}</h3>
          <p>${esc(cohort.title)} · ${esc(cohort.period)}</p>
          <span class="cohort-meta">${meta}</span>
        </button>`;
      })
      .join("");
  }

  let cohortSearchQuery = "";
  let cohortMenuOpen = false;

  function cohortList() {
    return DATA.cohorts
      .slice()
      .sort((a, b) => (a.year || 0) - (b.year || 0) || (a.batch || 0) - (b.batch || 0));
  }

  function renderCohortOptions() {
    if (!dom.cohortOptions) return;
    const query = cohortSearchQuery.trim().toLowerCase();
    const cohorts = cohortList().filter((cohort) => {
      if (!query) return true;
      return `${cohort.id} ${cohort.year} ${cohort.batch || ""} ${cohort.name || ""} ${cohort.title || ""} ${cohort.period || ""} ${
        cohort.statusLabel || ""
      }`
        .toLowerCase()
        .includes(query);
    });
    dom.cohortOptions.innerHTML = cohorts
      .map(
        (cohort) =>
          `<button type="button" class="cohort-option${cohort.id === state.cohortId ? " is-current" : ""}" role="option" aria-selected="${
            cohort.id === state.cohortId ? "true" : "false"
          }" data-cohort-option="${esc(cohort.id)}">
            <span class="cohort-option-year">${esc(cohort.year)}</span>
            <span class="cohort-option-copy"><b>${esc(cohort.name)}</b><small>${
              cohort.available
                ? `${(cohort.members || []).length} anggota · ${(cohort.divisions || []).length} divisi`
                : "Data menyusul"
            }</small></span>
            <span class="cohort-option-check" aria-hidden="true">✓</span>
          </button>`
      )
      .join("");
    if (dom.cohortMenuEmpty) dom.cohortMenuEmpty.hidden = cohorts.length > 0;
  }

  function renderCohortPicker() {
    const current = cohortList().find((cohort) => cohort.id === state.cohortId);
    if (dom.cohortTriggerValue) {
      dom.cohortTriggerValue.textContent = current ? `${current.year} · ${current.name}` : "Pilih angkatan";
    }
    if (dom.cohortAddBtn) dom.cohortAddBtn.hidden = !canEdit();
    renderCohortOptions();
  }

  function positionCohortMenu() {
    if (!dom.cohortMenu || !dom.cohortTrigger) return;
    const rect = dom.cohortTrigger.getBoundingClientRect();
    const topbar = document.querySelector(".topbar");
    const width = Math.min(340, window.innerWidth - 24);
    const left = Math.max(12, Math.min(window.innerWidth - width - 12, rect.left + rect.width / 2 - width / 2));
    const top = Math.max(rect.bottom, topbar?.getBoundingClientRect().bottom || 0) + 8;
    dom.cohortMenu.style.width = `${width}px`;
    dom.cohortMenu.style.left = `${left}px`;
    dom.cohortMenu.style.top = `${top}px`;
  }

  function openCohortMenu() {
    if (!dom.cohortMenu || !dom.cohortTrigger) return;
    cohortMenuOpen = true;
    dom.cohortMenu.hidden = false;
    dom.cohortTrigger.setAttribute("aria-expanded", "true");
    cohortSearchQuery = "";
    if (dom.cohortSearch) dom.cohortSearch.value = "";
    renderCohortOptions();
    positionCohortMenu();
    const focusSearch = () => {
      if (!cohortMenuOpen) return;
      dom.cohortSearch?.focus({ preventScroll: true });
    };
    focusSearch();
    window.requestAnimationFrame(focusSearch);
    window.setTimeout(focusSearch, 80);
  }

  function closeCohortMenu(returnFocus = true) {
    if (!cohortMenuOpen || !dom.cohortMenu) return;
    cohortMenuOpen = false;
    dom.cohortMenu.hidden = true;
    dom.cohortTrigger?.setAttribute("aria-expanded", "false");
    if (returnFocus) dom.cohortTrigger?.focus();
  }

  function chooseCohort(cohortId) {
    if (!cohortId) return;
    closeCohortMenu();
    if (cohortId !== state.cohortId) setCohort(cohortId);
  }

  function openNewCohort() {
    closeCohortMenu();
    if (canEdit()) window.JetroAngkatanEditor?.open?.({ tab: "cohort", newCohort: true });
  }

  function renderHero() {
    const cohort = getCohort();
    if (!cohort) return;
    const stats = cohortStats(cohort);
    const set = (selector, value) => {
      const element = $(selector);
      if (element) element.textContent = value;
    };
    renderCohortPicker();
    set("#heroBatchLabel", `${cohort.year} — ${cohort.name}`);
    set(
      "#heroBatchStatus",
      cohort.available ? `· ${stats.members} anggota · ${stats.divisions} divisi` : "· data belum tersedia"
    );
    set("#cohortTitle", `Angkatan ${cohort.year} - ${cohort.name}`);
    set("#sideCohortLabel", `Angkatan ${cohort.year}`);
    set(
      "#sideCohortCopy",
      cohort.available
        ? `${cohort.name} · ${cohort.period}. ${stats.members} profil anggota dalam ${stats.divisions} divisi.`
        : `${cohort.name} · ${cohort.period}. Data angkatan belum tersedia.`
    );
    set("#gamesTitle", `Games Angkatan ${cohort.year} — ${cohort.name}`);
    set("#directoryKicker", `${cohort.name} — All Members`);
    set("#footerCohort", `Jetro Hub · Angkatan ${cohort.year} — ${cohort.name} · ${cohort.period}`);
    document.title = `Jetro Hub — Angkatan ${cohort.year} · ${cohort.name}`;
    document.body.dataset.angkatanId = cohort.id;
    const gamesSection = document.getElementById("gamesSection");
    if (gamesSection) gamesSection.dataset.angkatanId = cohort.id;
    const gamesScope = document.getElementById("gamesScope");
    if (gamesScope) gamesScope.textContent = `Scope: ${cohort.id}`;
    window.dispatchEvent(new CustomEvent("jh:angkatan-render"));
  }

  function renderStats() {
    const cohort = getCohort();
    if (!cohort) return;
    const stats = cohortStats(cohort);
    const set = (selector, value) => {
      const element = $(selector);
      if (element) element.textContent = value;
    };
    if (!cohort.available) {
      ["#statMembers", "#statDivisions", "#statLeaders", "#statLargest"].forEach((selector) =>
        set(selector, "—")
      );
      set("#statMembersNote", `Angkatan ${cohort.year} · ${cohort.name}`);
      set("#statDivisionsNote", "Divisi dalam angkatan");
      set("#statLeadersNote", "Ketua, wakil, koordinator");
      set("#statLargestNote", "Tambahkan data angkatan");
      set("#statMembersTrend", cohort.statusLabel || "Data menyusul");
      return;
    }
    set("#statMembers", String(stats.members));
    set("#statMembersNote", `Angkatan ${cohort.year} · ${cohort.name}`);
    set("#statDivisions", String(stats.divisions));
    set("#statDivisionsNote", "Divisi dalam angkatan");
    set("#statLeaders", String(stats.leaders));
    set("#statLeadersNote", stats.leaders === 1 ? "Ketua angkatan" : "Ketua, wakil, koordinator");
    set("#statLargest", stats.largest ? stats.largest.name : "—");
    set("#statLargestNote", stats.largest ? `${stats.largestCount} anggota · divisi terbesar` : "Belum ada divisi");
    set("#statMembersTrend", "Profil & foto");
  }

  /* ----------------------------------------------------------------------
     Map shell
     ---------------------------------------------------------------------- */

  function renderMapRail(cohort) {
    if (!dom.mapRail) return;
    if (!cohort || !cohort.available) {
      dom.mapRail.hidden = true;
      dom.mapRail.innerHTML = "";
      return;
    }
    dom.mapRail.hidden = false;
    dom.mapRail.innerHTML = `<button type="button" class="map-rail-item map-rail-all" data-rail-division="">
        <span class="map-rail-name">Semua</span><span class="map-rail-count">${cohort.members.length}</span>
      </button>` +
      cohort.divisions.map((division, index) => `<button type="button" class="map-rail-item" data-rail-division="${esc(
        division.id
      )}" style="--accent:${safeColor(division.color)}" aria-pressed="false">
        <span class="map-rail-index">${String(index + 1).padStart(2, "0")}</span>
        <span class="map-rail-dot" aria-hidden="true"></span>
        <span class="map-rail-name">${esc(division.name)}</span>
        <span class="map-rail-count">${division.memberIds.length}</span>
      </button>`).join("");
    syncMapRail();
  }

  function syncMapRail() {
    if (!dom.mapRail) return;
    const active = state.selectedDivisionId || "";
    $$("[data-rail-division]", dom.mapRail).forEach((button) => {
      const isActive = (button.dataset.railDivision || "") === active;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });
  }

  function renderMap() {
    const cohort = getCohort();
    if (!cohort) return;
    const available = Boolean(cohort.available && cohort.members.length);
    const stats = cohortStats(cohort);

    if (dom.mapTitle) dom.mapTitle.textContent = available ? `Struktur ${cohort.name}` : `Struktur ${cohort.name}`;
    if (dom.mapSubtitle) {
      const fallback = DATA.cohorts.find((item) => item.available && item.id !== cohort.id);
      dom.mapSubtitle.textContent = available
        ? `Ketua, wakil, dan ${stats.divisions} divisi dalam satu peta yang bisa dijelajahi.`
        : fallback
          ? `Struktur angkatan ini belum didigitalkan. Pilih ${fallback.name} · ${fallback.year} untuk melihat contoh lengkap.`
          : "Struktur angkatan ini belum didigitalkan.";
    }
    if (dom.stageLabel) {
      dom.stageLabel.innerHTML = `<span class="live-dot"></span> ${
        state.view === "3d" ? "Peta 3D" : "Bagan 2D"
      } · ${esc(cohort.name)}`;
    }
    if (dom.stageHint) {
      dom.stageHint.textContent =
        state.view === "3d"
          ? "Seret untuk memutar · scroll untuk zoom · klik divisi"
          : "Peta divisi · klik kartu untuk detail";
    }
    if (dom.mapDivisionCount) dom.mapDivisionCount.textContent = String(stats.divisions);
    if (dom.mapMemberCount) dom.mapMemberCount.textContent = String(stats.members);
    if (dom.mapLeaderCount) dom.mapLeaderCount.textContent = String(stats.leaders);

    dom.mapStage?.classList.toggle("is-3d", state.view === "3d");
    dom.mapStage?.classList.toggle("is-2d", state.view === "2d");

    if (dom.viewSwitch) {
      $$("[data-view]", dom.viewSwitch).forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
      });
    }

    if (!available) {
      const fallback = DATA.cohorts.find((item) => item.available);
      dom.view3d.hidden = true;
      dom.view2d.hidden = true;
      dom.stageEmpty.hidden = false;
      dom.stageEmpty.innerHTML = `<div class="empty-inner">
        <div class="empty-kicker">${esc(cohort.statusLabel || "Data menyusul")}</div>
        <h3>${esc(cohort.name)} belum punya peta</h3>
        <p>${esc(cohort.description || "Struktur organisasi angkatan ini belum diisi.")}</p>
        <button type="button" data-cohort-jump="${esc(fallback?.id || "")}">Buka ${esc(
          fallback ? `${fallback.name} · ${fallback.year}` : "arsip"
        )} →</button>
      </div>`;
      if (renderer) renderer.deactivate();
      renderMapRail(null);
      renderPanel();
      return;
    }

    renderMapRail(cohort);
    dom.stageEmpty.hidden = true;
    dom.stageEmpty.innerHTML = "";
    const show3d = state.view === "3d";
    dom.view3d.hidden = !show3d;
    dom.view2d.hidden = show3d;

    if (show3d) {
      if (!renderer && dom.orgCanvas) {
        renderer = new Org3D(dom.orgCanvas, {
          tooltip: tooltipForRecord,
          onMember: (id) => openMember(id),
          onDivision: (id) => selectDivision(id, { focusPanel: STACKED }),
          onAutoRotate: (enabled) => syncAutoRotateButton(enabled),
        });
      }
      if (renderer) {
        const sameCohort = renderer.cohort && renderer.cohort.id === cohort.id;
        renderer.setCohort(cohort, { preserveCamera: sameCohort });
        renderer.setSelectedDivision(state.selectedDivisionId);
        if (state.active) {
          renderer.activate();
        } else {
          renderer.deactivate();
        }
        requestAnimationFrame(() => renderer?.resize());
      }
    } else {
      render2D();
      if (renderer) renderer.deactivate();
    }
    renderPanel();
  }

  function setView(view, options = {}) {
    if (view !== "3d" && view !== "2d") return;
    if (state.view === view && !options.force) return;
    state.view = view;
    if (options.persist !== false) writeStore(VIEW_KEY, view);
    renderMap();
  }

  function selectDivision(id, options = {}) {
    const cohort = getCohort();
    if (!cohort || !cohort.available) return;
    const division = getDivision(cohort, id);
    if (!division) return;
    state.selectedDivisionId = id;
    renderPanel();
    syncMapRail();
    if (state.view === "3d" && renderer) renderer.setSelectedDivision(id);
    if (state.view === "2d") {
      $$("[data-division-card]", dom.org2d).forEach((card) => {
        card.classList.toggle("is-selected", card.dataset.divisionCard === id);
      });
      if (options.scrollChart) {
        const card = $(`[data-division-card="${cssEscape(id)}"]`, dom.org2d);
        card?.scrollIntoView({ behavior: smoothBehavior(), block: "center" });
      }
    }
    if (options.scrollMap) {
      const target = STACKED ? dom.divisionPanel : dom.mapSection;
      target?.scrollIntoView({ behavior: smoothBehavior(), block: "start" });
    } else if (options.focusPanel && STACKED) {
      dom.divisionPanel?.scrollIntoView({ behavior: smoothBehavior(), block: "start" });
    }
  }

  function clearDivisionSelection() {
    state.selectedDivisionId = null;
    renderPanel();
    syncMapRail();
    if (renderer) renderer.setSelectedDivision(null);
    $$("[data-division-card]", dom.org2d).forEach((card) => card.classList.remove("is-selected"));
  }

  const cssEscape = (value) => {
    if (window.CSS && typeof window.CSS.escape === "function") return window.CSS.escape(value);
    return String(value).replace(/["\\]/g, "\\$&");
  };

  function tooltipForRecord(record) {
    const cohort = getCohort();
    if (!cohort || !record) return null;
    if (record.kind === "member" && record.member) {
      const division = divisionOf(cohort, record.member);
      return {
        title: record.member.name,
        sub: `${primaryPosition(cohort, record.member)}${division ? ` · ${division.name}` : ""}`,
      };
    }
    if (record.kind === "division" && record.division) {
      const division = record.division;
      return {
        title: division.name,
        sub: `${division.memberIds.length} anggota · klik untuk melihat`,
      };
    }
    return null;
  }

  function syncAutoRotateButton(enabled) {
    const button = $('[data-cam="rotate"]', dom.stageTools);
    if (button) button.setAttribute("aria-pressed", enabled ? "true" : "false");
  }

  /* ----------------------------------------------------------------------
     2D organization tree
     ---------------------------------------------------------------------- */

  function leaderCardMarkup(member, roleClass, roleLabel) {
    if (!member) return "";
    const cohort = getCohort();
    const division = divisionOf(cohort, member);
    return `<button type="button" class="o2-leader-card ${roleClass}" data-member="${esc(member.id)}" aria-label="Buka profil ${esc(
      member.name
    )}">
      <span class="o2-avatar">${photoMarkup(member)}</span>
      <span class="o2-leader-copy">
        <span class="o2-role">${esc(roleLabel)}</span>
        <span class="o2-name">${esc(member.name)}</span>
        <span class="o2-org">${esc(division ? division.name : "Angkatan")} · ${esc(member.idJetro || "")}</span>
      </span>
    </button>`;
  }

  function o2MemberMarkup(cohort, member, division) {
    const position = primaryPosition(cohort, member);
    const isLead =
      position === "Ketua Angkatan" ||
      position === "Wakil Ketua" ||
      (division && division.leadId === member.id);
    return `<button type="button" class="o2-member${isLead ? " is-lead" : ""}" data-member="${esc(member.id)}" aria-label="Buka profil ${esc(
      member.name
    )}">
      ${photoMarkup(member)}
      <span class="o2-member-copy"><b>${esc(member.name)}</b><small>${esc(position)}</small></span>
    </button>`;
  }

  function o2cLeaderMarkup(member, role, roleClass) {
    if (!member) return "";
    const cohort = getCohort();
    const division = divisionOf(cohort, member);
    return `<button type="button" class="o2c-leader ${roleClass}" data-member="${esc(member.id)}" aria-label="Buka profil ${esc(
      member.name
    )}">
      <span class="o2c-avatar is-large">${photoMarkup(member)}</span>
      <span class="o2c-leader-copy">
        <span class="o2c-role">${esc(role)}</span>
        <span class="o2c-leader-name">${esc(member.name)}</span>
        <span class="o2c-leader-org">${esc(division ? division.name : "Angkatan")} · ${esc(member.idJetro || "")}</span>
      </span>
      <span class="o2c-arrow" aria-hidden="true">↗</span>
    </button>`;
  }

  function o2cDivisionMarkup(cohort, division, index) {
    const members = membersOfDivision(cohort, division);
    const lead = division.leadId ? getMember(cohort, division.leadId) : null;
    const preview = members.slice(0, 5);
    return `<article class="o2c-card${state.selectedDivisionId === division.id ? " is-selected" : ""}" data-division-card="${esc(
      division.id
    )}" style="--accent:${safeColor(division.color)};--i:${index}">
      <button type="button" class="o2c-card-head" data-division="${esc(division.id)}" aria-label="Pilih divisi ${esc(
      division.name
    )}">
        <span class="o2c-index">${String(index + 1).padStart(2, "0")}</span>
        <span class="o2c-name">${esc(division.name)}</span>
        <span class="o2c-count">${members.length}</span>
      </button>
      <div class="o2c-lead-row">
        ${
          lead
            ? `<span class="o2c-avatar">${photoMarkup(lead)}</span><div><b>${esc(
                lead.name
              )}</b><small>${esc(division.leadTitle || "Koordinator")}</small></div>`
            : '<span class="o2c-lead-empty">Koordinator belum tercatat</span>'
        }
      </div>
      <div class="o2c-stack-row">
        <div class="o2c-stack">${preview
          .map((member) => `<span class="o2c-stack-avatar">${photoMarkup(member)}</span>`)
          .join("")}${
          members.length > 5 ? `<span class="o2c-stack-more">+${members.length - 5}</span>` : ""
        }</div>
        <span class="o2c-stack-label">${members.length} anggota</span>
      </div>
      <div class="o2c-card-foot">
        <button type="button" class="o2c-open" data-division-open="${esc(division.id)}">Buka divisi <span aria-hidden="true">→</span></button>
        <span class="o2c-accent-line" aria-hidden="true"></span>
      </div>
    </article>`;
  }

  function render2D() {
    const cohort = getCohort();
    if (!cohort || !dom.org2d) return;
    const { ketua, wakil } = leadershipMembers(cohort);
    const divisions = cohort.divisions;
    const leaderCount = (ketua ? 1 : 0) + wakil.length;

    dom.org2d.innerHTML = `<div class="o2c-board">
      <div class="o2c-intro">
        <div><div class="eyebrow">Leadership</div><h3>${leaderCount} pimpinan inti</h3></div>
        <p>Ketua dan wakil membawahi ${divisions.length} divisi. Pilih kartu divisi untuk melihat anggotanya di panel.</p>
      </div>
      <div class="o2c-leaders">
        ${ketua ? o2cLeaderMarkup(ketua, "Ketua Angkatan", "is-ketua") : ""}
        ${wakil.map((member) => o2cLeaderMarkup(member, "Wakil Ketua", "is-wakil")).join("")}
      </div>
      <div class="o2c-section-head"><div class="eyebrow">Divisi</div><span>${divisions.length} divisi · ${
      cohort.members.length
    } anggota</span></div>
      <div class="o2c-grid">${divisions.map((division, index) => o2cDivisionMarkup(cohort, division, index)).join("")}</div>
    </div>`;
  }

  /* ----------------------------------------------------------------------
     Division inspector
     ---------------------------------------------------------------------- */

  function renderPanel() {
    if (!dom.divisionPanel) return;
    const cohort = getCohort();
    if (!cohort || !cohort.available) {
      dom.divisionPanel.innerHTML = `<div class="panel-head">
        <div class="eyebrow">Inspector</div>
        <h2>Data belum tersedia</h2>
        <p>Pilih angkatan yang sudah memiliki struktur untuk melihat pimpinan dan anggota.</p>
      </div>`;
      return;
    }

    const division = state.selectedDivisionId ? getDivision(cohort, state.selectedDivisionId) : null;
    if (!division) {
      const { ketua, wakil } = leadershipMembers(cohort);
      const leaders = [
        { member: ketua, label: "Ketua Angkatan", role: "is-ketua" },
        ...wakil.map((member) => ({ member, label: "Wakil Ketua", role: "is-wakil" })),
      ].filter((item) => item.member);
      dom.divisionPanel.innerHTML = `<div class="panel-head">
        <div class="eyebrow">Inspector</div>
        <h2>Pimpinan & divisi</h2>
        <p>Pilih divisi di peta atau daftar untuk melihat anggotanya. Klik potret untuk membuka profil.</p>
      </div>
      <div class="panel-section-label">Pimpinan inti <span>${leaders.length} orang</span></div>
      <div class="panel-leaders">${leaders
        .map(
          (item) => `<button type="button" class="panel-leader ${item.role}" data-member="${esc(
            item.member.id
          )}" aria-label="Buka profil ${esc(item.member.name)}">
            ${photoMarkup(item.member)}
            <span><b>${esc(item.member.name)}</b><small>${esc(
            item.member.idJetro || ""
          )}</small></span>
            <span class="panel-role">${esc(item.label)}</span>
          </button>`
        )
        .join("")}</div>
      <div class="panel-section-label">Divisi <span>${cohort.divisions.length} divisi</span></div>
      <div class="panel-division-list">${cohort.divisions
        .map(
          (item) => `<button type="button" class="panel-division-row" data-division="${esc(
            item.id
          )}" style="--accent:${safeColor(item.color)}">
            <span class="panel-dot" aria-hidden="true"></span>
            <b>${esc(item.name)}</b>
            <span class="panel-count">${item.memberIds.length}</span>
            <span class="panel-chev" aria-hidden="true">›</span>
          </button>`
        )
        .join("")}</div>`;
      return;
    }

    const members = membersOfDivision(cohort, division);
    const lead = division.leadId ? getMember(cohort, division.leadId) : null;
    const accent = safeColor(division.color);
    const description = String(division.description || "").trim();
    const responsibilities = Array.isArray(division.responsibilities)
      ? division.responsibilities.filter(Boolean)
      : [];

    dom.divisionPanel.innerHTML = `<button type="button" class="panel-back" data-panel-back>← Semua divisi</button>
      <div class="panel-division-head" style="--accent:${accent}">
        <div class="panel-division-title">
          <div class="eyebrow">Divisi</div>
          <h2>${esc(division.name)}</h2>
          <p>${members.length} anggota · ${esc(cohort.name)} ${esc(cohort.year)}</p>
        </div>
        ${
          lead
            ? `<div class="panel-lead">${photoMarkup(lead)}<div><b>${esc(
                lead.name
              )}</b><small>${esc(division.leadTitle || "Koordinator Divisi")}</small></div></div>`
            : `<div class="panel-lead is-empty"><span class="lead-symbol" aria-hidden="true">·</span><div><b>Koordinator</b><small>Belum tercatat di Buku Angkatan</small></div></div>`
        }
        <div class="panel-copy">
          <b>Deskripsi divisi</b>
          <p>${description ? esc(description) : "Belum dicantumkan di sumber angkatan."}</p>
        </div>
        ${
          responsibilities.length
            ? `<div class="panel-copy"><b>Tanggung jawab</b><p>${responsibilities.map(esc).join(" · ")}</p></div>`
            : ""
        }
      </div>
      <div class="panel-section-label">Anggota <span>${members.length} orang</span></div>
      <div class="panel-members">${members
        .map(
          (member) => `<button type="button" class="panel-member" data-member="${esc(
            member.id
          )}" style="--accent:${accent}" aria-label="Buka profil ${esc(member.name)}">
            ${photoMarkup(member)}
            <span><b>${esc(member.name)}</b><small>${esc(
            primaryPosition(cohort, member)
          )}</small></span>
          </button>`
        )
        .join("")}</div>
      <button type="button" class="panel-action" data-panel-directory="${esc(division.id)}">Lihat ${esc(
      division.name
    )} di direktori →</button>`;
  }

  /* ----------------------------------------------------------------------
     Division cards & directory
     ---------------------------------------------------------------------- */

  function openDivisionDialog(divisionId) {
    const cohort = getCohort();
    const division = getDivision(cohort, divisionId);
    if (!cohort || !division || !dom.divisionDialog) return;
    const members = membersOfDivision(cohort, division);
    const lead = division.leadId ? getMember(cohort, division.leadId) : null;
    const index = cohort.divisions.findIndex((item) => item.id === divisionId) + 1;
    state.activeDivisionId = divisionId;
    if (dom.divisionDialog) {
      dom.divisionDialog.style.setProperty("--accent", safeColor(division.color));
      dom.divisionDialog.style.setProperty("--accent-2", divisionGradient2(division));
    }
    dom.divisionDialogHead?.style.setProperty("--accent", safeColor(division.color));
    dom.divisionDialogHead?.style.setProperty("--accent-2", divisionGradient2(division));
    const set = (selector, value) => {
      const element = $(selector);
      if (element) element.textContent = value;
    };
    set("#divisionDialogIndex", String(Math.max(1, index)).padStart(2, "0"));
    set("#divisionDialogScope", `Angkatan ${cohort.year} · ${cohort.name}`);
    set("#divisionDialogTitle", division.name);
    set("#divisionDialogMeta", `${members.length} anggota · Angkatan ${cohort.year} — ${cohort.name}`);
    set("#divisionDialogLead", lead ? `Koordinator · ${lead.name}` : "Koordinator · belum tercatat");
    set(
      "#divisionDialogDescription",
      division.description || "Deskripsi dan tanggung jawab divisi belum dicantumkan di sumber angkatan."
    );
    set("#divisionDialogCount", `${members.length} anggota`);
    if (dom.divisionDialogMembers) {
      dom.divisionDialogMembers.innerHTML = members.length
        ? members
            .map(
              (member) => `<button type="button" class="division-dialog-member" data-member="${esc(
                member.id
              )}" aria-label="Buka profil ${esc(member.name)}">
                ${photoMarkup(member)}
                <span class="ddm-copy"><b>${esc(member.name)}</b><small>${esc(
                primaryPosition(cohort, member)
              )} · ${esc(member.idJetro || "")}</small></span>
              </button>`
            )
            .join("")
        : '<div class="division-dialog-empty">Belum ada anggota di divisi ini.</div>';
    }
    if (typeof dom.divisionDialog.showModal === "function" && !dom.divisionDialog.open) {
      dom.divisionDialog.showModal();
    } else if (!dom.divisionDialog.open) {
      dom.divisionDialog.setAttribute("open", "");
    }
  }

  function closeDivisionDialog() {
    if (!dom.divisionDialog) return;
    if (dom.divisionDialog.open) dom.divisionDialog.close();
    else dom.divisionDialog.removeAttribute("open");
    state.activeDivisionId = null;
  }

  function exploreDivision(id) {
    const cohort = getCohort();
    const division = getDivision(cohort, id);
    if (!cohort || !division) return;
    state.filter = id;
    state.query = "";
    state.selectedDivisionId = id;
    if (dom.memberSearch) dom.memberSearch.value = "";
    renderPanel();
    if (renderer) renderer.setSelectedDivision(id);
    if (state.view === "2d") {
      $$("[data-division-card]", dom.org2d).forEach((card) => {
        card.classList.toggle("is-selected", card.dataset.divisionCard === id);
      });
    }
    renderDirectory();
    dom.membersSection?.scrollIntoView({ behavior: smoothBehavior(), block: "start" });
    requestAnimationFrame(() => {
      const chip = dom.memberFilterChips?.querySelector(`[data-filter="${cssEscape(id)}"]`);
      chip?.scrollIntoView({ behavior: smoothBehavior(), block: "nearest", inline: "center" });
    });
    toast(`Menampilkan ${division.memberIds.length} anggota Divisi ${division.name}.`);
  }

  function memberMatchesQuery(cohort, member, query) {
    if (!query) return true;
    const division = divisionOf(cohort, member);
    const haystack = [
      member.name,
      member.displayName,
      member.idJetro,
      division ? division.name : "",
      primaryPosition(cohort, member),
      member.hobby,
      member.funFact,
      member.instagram,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  }

  function visibleDirectoryMembers() {
    const cohort = getCohort();
    if (!cohort || !cohort.available) return [];
    const query = state.query.trim().toLowerCase();
    return sortedMembers(cohort).filter((member) => {
      if (state.filter !== "all" && member.divisionId !== state.filter) return false;
      return memberMatchesQuery(cohort, member, query);
    });
  }

  function renderDirectory() {
    const cohort = getCohort();
    if (!dom.memberGrid) return;
    if (!cohort || !cohort.available) {
      dom.memberGrid.innerHTML = "";
      dom.memberEmpty.hidden = false;
      dom.memberEmpty.innerHTML = `<b>Direktori belum tersedia</b><p>Data anggota angkatan ini belum diisi.</p>`;
      if (dom.memberFilterChips) dom.memberFilterChips.innerHTML = "";
      if (dom.memberSearch) dom.memberSearch.disabled = true;
      if (dom.memberResultCount) dom.memberResultCount.textContent = "—";
      state.visibleMemberIds = [];
      return;
    }
    if (dom.memberSearch) dom.memberSearch.disabled = false;
    if (dom.membersTitle) {
      const filteredDivision = state.filter !== "all" ? getDivision(cohort, state.filter) : null;
      dom.membersTitle.textContent = filteredDivision ? `Anggota ${filteredDivision.name}` : "Semua anggota";
    }
    if (dom.memberFilterChips) {
      const chips = [
        `<button type="button" class="filter-chip" data-filter="all" aria-pressed="${
          state.filter === "all" ? "true" : "false"
        }"><span class="chip-dot" style="--accent:#0b2a5b"></span>Semua <span class="chip-count">${cohort.members.length}</span></button>`,
        ...cohort.divisions.map(
          (division) =>
            `<button type="button" class="filter-chip" data-filter="${esc(
              division.id
            )}" aria-pressed="${state.filter === division.id ? "true" : "false"}"><span class="chip-dot" style="--accent:${safeColor(
              division.color
            )}"></span>${esc(division.name)} <span class="chip-count">${division.memberIds.length}</span></button>`
        ),
      ];
      dom.memberFilterChips.innerHTML = chips.join("");
    }

    const members = visibleDirectoryMembers();
    state.visibleMemberIds = members.map((member) => member.id);
    if (dom.memberResultCount) {
      dom.memberResultCount.textContent = `${members.length} anggota`;
    }
    dom.memberEmpty.hidden = members.length > 0;
    if (!members.length) {
      dom.memberGrid.innerHTML = "";
      dom.memberEmpty.innerHTML = `<b>Tidak ada anggota yang cocok</b><p>Coba kata kunci lain atau pilih divisi yang berbeda.</p>`;
      return;
    }
    dom.memberGrid.innerHTML = members.map((member) => memberCardMarkup(cohort, member)).join("");
    fadeInPhotos(dom.memberGrid);
  }

  // Shared by the directory and the division hall's list view.
  function memberCardMarkup(cohort, member) {
    const division = divisionOf(cohort, member);
    const position = primaryPosition(cohort, member);
    const badgeClass =
      position === "Ketua Angkatan" ? " is-ketua" : position === "Wakil Ketua" ? " is-wakil" : "";
    return `<button type="button" class="member-card" data-member="${esc(member.id)}" aria-label="Buka profil ${esc(
      member.name
    )}">
          <span class="member-card-photo">
            ${photoMarkup(member)}
            ${position !== "Anggota" ? `<span class="member-badge${badgeClass}">${esc(position)}</span>` : ""}
          </span>
          <span class="member-card-body"><b>${esc(member.name)}</b><small>${
            division
              ? `<span class="member-card-division" style="--accent:${safeColor(division.color)}"><i aria-hidden="true"></i>${esc(
                  division.name
                )}</span>`
              : ""
          }<span>${esc(member.idJetro || "")}</span></small></span>
        </button>`;
  }

  function fadeInPhotos(root) {
    $$(".member-card-photo img", root).forEach((image) => {
      if (image.complete) return;
      image.classList.add("is-loading");
      const reveal = () => image.classList.remove("is-loading");
      image.addEventListener("load", reveal, { once: true });
      image.addEventListener("error", reveal, { once: true });
    });
  }

  /* ----------------------------------------------------------------------
     Source / architecture notes
     ---------------------------------------------------------------------- */

  function renderSource() {
    const cohort = getCohort();
    if (!cohort) return;
    if (dom.sourcePill) dom.sourcePill.textContent = cohort.sourceLabel ? "Buku Angkatan" : "Belum ada sumber";
    if (dom.sourceNote) dom.sourceNote.textContent = cohort.description || "";
    if (!dom.sourceList) return;
    if (!cohort.available) {
      dom.sourceList.innerHTML = `<div class="source-item is-muted"><span class="source-check">!</span><div>Data struktur belum tersedia<small>Tambahkan object cohort di assets/angkatan-data.js, lalu unggah fotonya ke Supabase Storage.</small></div></div>
      <div class="source-item"><span class="source-check">✓</span><div>Arsitektur siap untuk angkatan baru<small>Jumlah divisi, anggota, dan peran mengikuti data.</small></div></div>`;
      return;
    }
    const stats = cohortStats(cohort);
    const notes = [];
    notes.push({
      icon: "✓",
      title: cohort.sourceLabel || "Sumber angkatan",
      sub: `Data dan foto diekstrak dari slide 2–88 · ${stats.members} profil.`,
    });
    notes.push({
      icon: "✓",
      title: "Foto di Supabase Storage",
      sub: "Object WebP di bucket privat jetro-angkatan; halaman memakai signed URL setelah login.",
    });
    notes.push({
      icon: "✓",
      title: `${stats.divisions} divisi, ${stats.members} anggota`,
      sub: "Jumlah dan susunan divisi mengikuti data angkatan, bukan template tetap.",
    });
    if (!cohort.divisions.some((division) => division.leadId)) {
      notes.push({
        icon: "!",
        muted: true,
        title: "Koordinator divisi belum tercatat",
        sub: "Buku Angkatan tidak mencantumkannya, jadi posisi ini tidak diisi.",
      });
    }
    notes.push({
      icon: "✓",
      title: "Nomor HP tidak ditampilkan",
      sub: "Hanya nama, divisi, hobi, fun fact, dan Instagram yang termasuk dalam tampilan.",
    });
    if (state.mediaError) {
      notes.push({
        icon: "!",
        muted: true,
        title: "Sebagian foto belum termuat",
        sub: "Periksa bucket jetro-angkatan dan sesi Supabase yang sedang aktif.",
      });
    }
    (cohort.notes || []).forEach((note) => {
      notes.push({ icon: "·", muted: true, title: note, sub: "" });
    });
    dom.sourceList.innerHTML = notes
      .map(
        (note) => `<div class="source-item${note.muted ? " is-muted" : ""}"><span class="source-check">${esc(
          note.icon
        )}</span><div>${esc(note.title)}${note.sub ? `<small>${esc(note.sub)}</small>` : ""}</div></div>`
      )
      .join("");
  }

  /* ----------------------------------------------------------------------
     Member dialog
     ---------------------------------------------------------------------- */

  function modalListFor(memberId, contextIds) {
    const cohort = getCohort();
    const all = sortedMembers(cohort).map((member) => member.id);
    let list = Array.isArray(contextIds) && contextIds.length ? contextIds.filter((id) => getMember(cohort, id)) : [];
    if (!list.length) list = state.visibleMemberIds.length ? state.visibleMemberIds : all;
    if (!list.includes(memberId)) list = all;
    return list;
  }

  function setModalMember(memberId) {
    const cohort = getCohort();
    const member = getMember(cohort, memberId);
    if (!member || !dom.memberDialog) return;
    const division = divisionOf(cohort, member);
    const position = primaryPosition(cohort, member);
    const index = state.modalList.indexOf(memberId);
    if (index >= 0) state.modalIndex = index;
    state.modalMemberId = memberId;
    const handle = instagramHandle(member);
    const set = (selector, value) => {
      const element = $(selector);
      if (element) element.textContent = value;
    };

    if (dom.modalPhoto) {
      const source = mediaUrlFor(member, true);
      dom.modalPhoto.hidden = !source;
      if (source) dom.modalPhoto.src = source;
      else dom.modalPhoto.removeAttribute("src");
      dom.modalPhoto.alt = source ? `Foto ${member.name}` : "";
    }
    if (dom.modalPhotoFallback) {
      dom.modalPhotoFallback.hidden = Boolean(mediaUrlFor(member, true));
      dom.modalPhotoFallback.textContent = initials(member.name);
    }
    set("#modalId", member.idJetro || "—");
    set("#modalPortraitCaption", division ? division.name : "");
    set("#modalEyebrow", `Angkatan ${cohort.year} · ${cohort.name}`);
    set("#modalName", member.name);
    set("#modalRole", position);
    set("#modalDivision", division ? division.name : "Belum tercatat");
    set("#modalAngkatan", `Angkatan ${cohort.year} - ${cohort.name}`);
    set("#modalArtBatch", `${cohort.year} · ${cohort.name}`);
    set("#modalPortraitBatch", `${cohort.year} · ${cohort.name}`);
    set("#modalHobby", member.hobby || "Belum diisi di Buku Angkatan.");
    set("#modalFun", member.funFact || "Belum diisi di Buku Angkatan.");
    set("#modalInstagram", handle ? `@${handle}` : "Tidak dicantumkan.");
    [$("#modalHobby"), $("#modalFun")].forEach((element) => {
      if (element) element.classList.toggle("is-empty", !String(element.textContent || "").trim() || element.textContent.includes("Belum diisi"));
    });

    if (dom.modalMeta) {
      const chips = [
        `Angkatan ${cohort.year} — ${cohort.name}`,
        division ? division.name : "Divisi belum tercatat",
        "Profil terverifikasi",
      ].filter(Boolean);
      dom.modalMeta.innerHTML = chips
        .map(
          (chip, chipIndex) =>
            `<span class="meta-chip${chipIndex === 0 ? " is-accent" : ""}">${esc(chip)}</span>`
        )
        .join("");
    }

    if (dom.modalEditBtn) {
      dom.modalEditBtn.hidden = !canEdit();
      dom.modalEditBtn.dataset.member = memberId;
    }
    if (dom.modalPhotoBtn) {
      dom.modalPhotoBtn.hidden = !canEdit();
      dom.modalPhotoBtn.dataset.member = memberId;
    }
    if (dom.modalPhotoInput) dom.modalPhotoInput.value = "";
    setModalUploadStatus("");

    if (dom.modalInstagramLink) {
      if (handle) {
        dom.modalInstagramLink.hidden = false;
        dom.modalInstagramLink.href = `https://www.instagram.com/${encodeURIComponent(handle)}/`;
      } else {
        dom.modalInstagramLink.hidden = true;
        dom.modalInstagramLink.removeAttribute("href");
      }
    }

    if (dom.modalDivisionBtn) {
      if (division) {
        dom.modalDivisionBtn.hidden = false;
        dom.modalDivisionBtn.dataset.division = division.id;
        dom.modalDivisionBtn.textContent = `Lihat divisi ${division.name} →`;
      } else {
        dom.modalDivisionBtn.hidden = true;
      }
    }

    if (dom.modalSource) {
      dom.modalSource.textContent = cohort.sourceLabel
        ? `Sumber: ${cohort.sourceLabel}${member.sourcePage ? ` · hlm. ${member.sourcePage}` : ""}.`
        : "Sumber data belum dicantumkan.";
    }
    if (dom.modalIndex) {
      dom.modalIndex.textContent = `${index >= 0 ? index + 1 : 1} / ${state.modalList.length}`;
    }
    const prev = $('[data-modal-nav="prev"]', dom.memberDialog);
    const next = $('[data-modal-nav="next"]', dom.memberDialog);
    if (prev) prev.disabled = state.modalList.length < 2;
    if (next) next.disabled = state.modalList.length < 2;
  }

  function setModalUploadStatus(message, isError, isOk) {
    if (!dom.modalUploadStatus) return;
    dom.modalUploadStatus.textContent = message || "";
    dom.modalUploadStatus.className = "member-upload-status" + (isError ? " is-error" : isOk ? " is-ok" : "");
  }

  function openMember(memberId, contextIds) {
    const cohort = getCohort();
    if (!cohort || !cohort.available) return;
    const member = getMember(cohort, memberId);
    if (!member || !dom.memberDialog) return;
    clearTimeout(modalCloseTimer);
    dom.memberDialog.classList.remove("is-closing");
    state.modalList = modalListFor(memberId, contextIds);
    state.modalIndex = state.modalList.indexOf(memberId);
    setModalMember(memberId);
    if (typeof dom.memberDialog.showModal === "function" && !dom.memberDialog.open) {
      dom.memberDialog.showModal();
    } else if (!dom.memberDialog.open) {
      dom.memberDialog.setAttribute("open", "");
    }
  }

  function closeMember() {
    if (!dom.memberDialog || !dom.memberDialog.open) return;
    if (REDUCED) {
      dom.memberDialog.classList.remove("is-closing");
      if (typeof dom.memberDialog.close === "function") dom.memberDialog.close();
      else dom.memberDialog.removeAttribute("open");
      return;
    }
    dom.memberDialog.classList.add("is-closing");
    clearTimeout(modalCloseTimer);
    modalCloseTimer = setTimeout(() => {
      dom.memberDialog.classList.remove("is-closing");
      if (typeof dom.memberDialog.close === "function") dom.memberDialog.close();
      else dom.memberDialog.removeAttribute("open");
    }, 165);
  }

  function modalStep(direction) {
    if (!state.modalList.length) return;
    const next = (state.modalIndex + direction + state.modalList.length) % state.modalList.length;
    state.modalIndex = next;
    setModalMember(state.modalList[next]);
  }

  /* ----------------------------------------------------------------------
     Cohort switching & boot
     ---------------------------------------------------------------------- */

  function refreshAll() {
    if (!DATA.cohorts.length) return;
    if (!DATA.cohorts.some((cohort) => cohort.id === state.cohortId)) {
      const active = DATA.cohorts.find((cohort) => cohort.available) || DATA.cohorts[0];
      state.cohortId = active ? active.id : "";
      state.selectedDivisionId = null;
    }
    const cohort = getCohort();
    if (cohort && state.selectedDivisionId && !getDivision(cohort, state.selectedDivisionId)) {
      state.selectedDivisionId = null;
    }
    renderCohortCards();
    renderHero();
    renderStats();
    renderMap();
    renderDirectory();
    renderSource();
  }

  function setCohort(cohortId, options = {}) {
    const cohort = DATA.cohorts.find((item) => item.id === cohortId);
    if (!cohort) return;
    if (dom.divisionDialog?.open) closeDivisionDialog();
    const changed = state.cohortId !== cohortId;
    state.cohortId = cohortId;
    state.selectedDivisionId = null;
    state.activeDivisionId = null;
    state.filter = "all";
    state.query = "";
    state.modalList = [];
    state.modalIndex = 0;
    state.mediaError = false;
    state.mediaReady = false;
    if (dom.memberSearch) dom.memberSearch.value = "";
    if (dom.roadsterInput) dom.roadsterInput.value = "";
    if (dom.roadsterStatus) {
      dom.roadsterStatus.textContent = "";
      dom.roadsterStatus.className = "roadster-status";
    }
    if (changed || options.force) writeStore(COHORT_KEY, cohortId);
    refreshAll();
    if (state.active && cohort.available) {
      ensureMedia(cohort).then(() => {
        if (state.cohortId !== cohort.id) return;
        renderHero();
        renderDirectory();
        renderPanel();
        renderSource();
        if (renderer) {
          renderer.refreshMedia();
          if (state.view === "3d") renderer.resize();
        }
        if (state.view === "2d") render2D();
      });
    }
    if (!options.silent) {
      toast(cohort.available ? `${cohort.name} · ${cohort.year} dipilih.` : `Data ${cohort.name} belum tersedia.`);
    }
  }

  async function activate() {
    if (state.active) {
      if (state.view === "3d" && renderer) renderer.activate();
      return;
    }
    state.active = true;
    await loadState({ render: false });
    refreshAll();
    const cohort = getCohort();
    if (!cohort) return;
    if (state.view === "3d" && renderer) {
      renderer.activate();
      renderer.resize();
    }
    await ensureMedia(cohort);
    refreshAll();
    if (renderer) {
      renderer.refreshMedia();
      if (state.view === "3d") renderer.resize();
    }
    if (state.view === "2d") render2D();
    window.dispatchEvent(new CustomEvent("jh:angkatan-ready"));
  }

  /* ----------------------------------------------------------------------
     Events
     ---------------------------------------------------------------------- */

  function cacheDom() {
    const ids = [
      "cohortGrid",
      "cohortPicker",
      "cohortTrigger",
      "cohortTriggerValue",
      "cohortMenu",
      "cohortSearch",
      "cohortOptions",
      "cohortMenuEmpty",
      "cohortAddBtn",
      "cohortMenuClose",
      "mapSection",
      "mapTitle",
      "mapSubtitle",
      "mapDivisionCount",
      "mapMemberCount",
      "mapLeaderCount",
      "mapStage",
      "mapRail",
      "membersSection",
      "viewSwitch",
      "view3d",
      "view2d",
      "orgCanvas",
      "stageTools",
      "stageLabel",
      "stageHint",
      "stageEmpty",
      "org2d",
      "divisionPanel",
      "divisionDialog",
      "divisionDialogHead",
      "divisionDialogIndex",
      "divisionDialogScope",
      "divisionDialogTitle",
      "divisionDialogMeta",
      "divisionDialogLead",
      "divisionDialogDescription",
      "divisionDialogCount",
      "divisionDialogMembers",
      "membersTitle",
      "memberSearch",
      "memberFilterChips",
      "memberGrid",
      "memberEmpty",
      "memberResultCount",
      "roadsterLookup",
      "roadsterInput",
      "roadsterStatus",
      "sourcePill",
      "sourceNote",
      "sourceList",
      "memberDialog",
      "modalPhoto",
      "modalPhotoFallback",
      "modalId",
      "modalPortraitCaption",
      "modalEyebrow",
      "modalName",
      "modalRole",
      "modalMeta",
      "modalDivision",
      "modalAngkatan",
      "modalHobby",
      "modalFun",
      "modalInstagram",
      "modalInstagramLink",
      "modalDivisionBtn",
      "modalEditBtn",
      "modalPhotoBtn",
      "modalPhotoInput",
      "modalUploadStatus",
      "modalSource",
      "modalIndex",
    ];
    ids.forEach((id) => {
      dom[id] = document.getElementById(id);
    });
  }

  function bindEvents() {
    dom.cohortGrid?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-cohort]");
      if (!button) return;
      setCohort(button.dataset.cohort);
    });

    dom.cohortTrigger?.addEventListener("click", () => {
      if (cohortMenuOpen) closeCohortMenu();
      else openCohortMenu();
    });

    dom.cohortTrigger?.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        openCohortMenu();
      }
    });

    dom.cohortMenuClose?.addEventListener("click", () => closeCohortMenu());
    dom.cohortAddBtn?.addEventListener("click", openNewCohort);

    dom.cohortSearch?.addEventListener("input", () => {
      cohortSearchQuery = dom.cohortSearch.value;
      renderCohortOptions();
    });

    dom.cohortSearch?.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCohortMenu();
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const options = [...dom.cohortOptions.querySelectorAll(".cohort-option")];
        if (options.length) options[event.key === "ArrowDown" ? 0 : options.length - 1].focus();
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        dom.cohortOptions.querySelector(".cohort-option")?.click();
      }
    });

    dom.cohortOptions?.addEventListener("click", (event) => {
      const option = event.target.closest("[data-cohort-option]");
      if (option) chooseCohort(option.dataset.cohortOption);
    });

    dom.cohortOptions?.addEventListener("keydown", (event) => {
      const option = event.target.closest(".cohort-option");
      if (!option) return;
      const options = [...dom.cohortOptions.querySelectorAll(".cohort-option")];
      const index = options.indexOf(option);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        options[(index + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length]?.focus();
      } else if (event.key === "Escape") {
        event.preventDefault();
        closeCohortMenu();
      }
    });

    document.addEventListener("click", (event) => {
      if (cohortMenuOpen && !event.target.closest("#cohortPicker")) closeCohortMenu(false);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && cohortMenuOpen) closeCohortMenu();
    });

    window.addEventListener("resize", () => {
      if (cohortMenuOpen) positionCohortMenu();
    });

    dom.viewSwitch?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-view]");
      if (!button) return;
      setView(button.dataset.view);
    });

    dom.mapRail?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-rail-division]");
      if (!button) return;
      const id = button.dataset.railDivision;
      if (!id) {
        clearDivisionSelection();
        return;
      }
      selectDivision(id, { focusPanel: true });
    });

    dom.stageTools?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-cam]");
      if (!button || !renderer) return;
      const action = button.dataset.cam;
      if (action === "in") renderer.zoomBy(1.18);
      if (action === "out") renderer.zoomBy(0.85);
      if (action === "left") renderer.rotateBy(-0.12, 0);
      if (action === "right") renderer.rotateBy(0.12, 0);
      if (action === "reset") {
        renderer.reset();
        syncAutoRotateButton(renderer.autoRotate);
      }
      if (action === "rotate") renderer.setAutoRotate(!renderer.autoRotate);
    });

    dom.stageEmpty?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-cohort-jump]");
      if (!button) return;
      setCohort(button.dataset.cohortJump);
    });

    dom.divisionDialog?.addEventListener("click", (event) => {
      if (event.target === dom.divisionDialog) {
        closeDivisionDialog();
        return;
      }
      if (event.target.closest("[data-division-close]")) {
        closeDivisionDialog();
        return;
      }
      const memberButton = event.target.closest("[data-member]");
      if (memberButton) {
        const division = getDivision(getCohort(), state.activeDivisionId);
        openMember(memberButton.dataset.member, division ? division.memberIds : []);
        return;
      }
      if (event.target.closest("[data-division-directory]")) {
        const divisionId = state.activeDivisionId;
        closeDivisionDialog();
        if (divisionId) exploreDivision(divisionId);
        return;
      }
      if (event.target.closest("[data-division-map]")) {
        const divisionId = state.activeDivisionId;
        closeDivisionDialog();
        if (divisionId) selectDivision(divisionId, { scrollMap: true });
      }
    });

    dom.divisionDialog?.addEventListener("close", () => {
      state.activeDivisionId = null;
    });

    dom.divisionPanel?.addEventListener("click", (event) => {
      const memberButton = event.target.closest("[data-member]");
      if (memberButton) {
        const cohort = getCohort();
        const member = getMember(cohort, memberButton.dataset.member);
        const division = member ? divisionOf(cohort, member) : null;
        const context = division ? division.memberIds : [];
        openMember(memberButton.dataset.member, context);
        return;
      }
      const divisionRow = event.target.closest("[data-division]");
      if (divisionRow) {
        selectDivision(divisionRow.dataset.division, { focusPanel: false });
        return;
      }
      if (event.target.closest("[data-panel-back]")) {
        clearDivisionSelection();
        return;
      }
      const directoryButton = event.target.closest("[data-panel-directory]");
      if (directoryButton) {
        const division = directoryButton.dataset.panelDirectory;
        state.filter = division;
        renderDirectory();
        if (dom.membersSection) dom.membersSection.scrollIntoView({ behavior: smoothBehavior(), block: "start" });
      }
    });

    dom.org2d?.addEventListener("click", (event) => {
      const openButton = event.target.closest("[data-division-open]");
      if (openButton) {
        openDivisionDialog(openButton.dataset.divisionOpen);
        return;
      }
      const memberButton = event.target.closest("[data-member]");
      if (memberButton) {
        const cohort = getCohort();
        const member = getMember(cohort, memberButton.dataset.member);
        const division = member ? divisionOf(cohort, member) : null;
        openMember(memberButton.dataset.member, division ? division.memberIds : []);
        return;
      }
      const divisionButton = event.target.closest("[data-division]");
      if (divisionButton) selectDivision(divisionButton.dataset.division, { focusPanel: STACKED });
    });

    dom.memberFilterChips?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-filter]");
      if (!button) return;
      state.filter = button.dataset.filter;
      renderDirectory();
    });

    dom.memberGrid?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-member]");
      if (!button) return;
      openMember(button.dataset.member, state.visibleMemberIds);
    });

    dom.memberSearch?.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.query = dom.memberSearch.value || "";
        renderDirectory();
      }, 90);
    });

    dom.roadsterLookup?.addEventListener("submit", (event) => {
      event.preventDefault();
      lookupRoadster(dom.roadsterInput?.value || "");
    });

    dom.roadsterInput?.addEventListener("input", () => {
      if (!dom.roadsterStatus) return;
      dom.roadsterStatus.textContent = "";
      dom.roadsterStatus.className = "roadster-status";
    });

    dom.modalEditBtn?.addEventListener("click", () => {
      const cohort = getCohort();
      const member = getMember(cohort, state.modalMemberId);
      if (!member) return;
      closeMember();
      window.setTimeout(() => {
        window.JetroAngkatanEditor?.openMember?.(member.id);
      }, REDUCED ? 0 : 180);
    });

    dom.modalPhotoBtn?.addEventListener("click", () => {
      dom.modalPhotoInput?.click();
    });

    dom.modalPhotoInput?.addEventListener("change", async () => {
      const cohort = getCohort();
      const member = getMember(cohort, state.modalMemberId);
      const file = dom.modalPhotoInput.files?.[0];
      if (!cohort || !member || !file) return;
      if (!canEdit()) {
        setModalUploadStatus("Hanya owner, admin, atau maintainer yang dapat mengganti foto.", true);
        return;
      }
      dom.modalPhotoBtn.disabled = true;
      setModalUploadStatus("Memproses dan mengunggah foto ke Supabase Storage…");
      try {
        await uploadMemberPhoto(cohort, member, file);
        await saveState();
        refreshAll();
        setModalMember(member.id);
        setModalUploadStatus("Foto diperbarui dan data tersimpan.", false, true);
        toast("Foto profil diperbarui.");
      } catch (error) {
        setModalUploadStatus(error.message || "Foto gagal diunggah.", true);
      } finally {
        if (dom.modalPhotoBtn) dom.modalPhotoBtn.disabled = false;
        if (dom.modalPhotoInput) dom.modalPhotoInput.value = "";
      }
    });

    dom.memberDialog?.addEventListener("cancel", (event) => {
      event.preventDefault();
      closeMember();
    });

    dom.memberDialog?.addEventListener("click", (event) => {
      if (event.target === dom.memberDialog) closeMember();
      const close = event.target.closest("[data-modal-close]");
      if (close) closeMember();
      const nav = event.target.closest("[data-modal-nav]");
      if (nav) modalStep(nav.dataset.modalNav === "next" ? 1 : -1);
      const divisionButton = event.target.closest("[data-division]");
      if (divisionButton && divisionButton === dom.modalDivisionBtn) {
        const divisionId = divisionButton.dataset.division;
        closeMember();
        selectDivision(divisionId, { scrollMap: true, focusPanel: STACKED });
      }
    });

    document.addEventListener("jh:unlocked", activate);

    window.addEventListener("resize", () => {
      if (renderer && state.view === "3d") renderer.resize();
    });
  }

  /* ----------------------------------------------------------------------
     Init
     ---------------------------------------------------------------------- */

  function chooseInitialCohort() {
    const stored = readStore(COHORT_KEY);
    if (stored && DATA.cohorts.some((cohort) => cohort.id === stored)) return stored;
    const active = DATA.cohorts.find((cohort) => cohort.available);
    return (active || DATA.cohorts[0]).id;
  }

  function chooseInitialView() {
    const stored = readStore(VIEW_KEY);
    if (stored === "2d" || stored === "3d") return stored;
    return REDUCED || SMALL ? "2d" : "3d";
  }

  function init() {
    cacheDom();
    state.cohortId = chooseInitialCohort();
    state.view = chooseInitialView();
    bindEvents();
    renderCohortCards();
    setCohort(state.cohortId, { silent: true, initial: true });
    if (document.body.classList.contains("jh-ready")) activate();
    exposeApi();
  }

  function exposeApi() {
    window.JetroAngkatan = {
      get state() {
        return state;
      },
      get data() {
        return DATA;
      },
      get cohort() {
        return getCohort();
      },
      get renderer() {
        return renderer;
      },
      canEdit,
      getSession,
      slugify,
      normalizeKey,
      uniqueId,
      findMemberByFilename,
      normalizeRoadster,
      findMemberByRoadster,
      lookupRoadster,
      activityScope,
      setCohort,
      setView,
      selectDivision,
      openDivisionDialog,
      photoSrc: (member) => mediaUrlFor(member, true),
      divisionMembers: (id) => membersOfDivision(getCohort(), getDivision(getCohort(), id)),
      positionOf: (member) => primaryPosition(getCohort(), member),
      memberCardMarkup: (member) => memberCardMarkup(getCohort(), member),
      fadeInPhotos,
      closeDivisionDialog,
      openMember,
      closeMember,
      activate,
      refresh: refreshAll,
      refreshAll,
      hydrateMedia: () => ensureMedia(getCohort(), true),
      loadState,
      saveState,
      ensureReady,
      replaceData,
      commit,
      makePhotoBlobs,
      uploadMemberPhoto,
      deleteMemberPhoto,
      toast,
      openManage: () => window.JetroAngkatanEditor?.open?.(),
    };
  }

  /* ======================================================================
     Org3D — restrained canvas-based organizational map
     ====================================================================== */

  class Org3D {
    constructor(canvas, callbacks) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.callbacks = callbacks || {};
      this.cohort = null;
      this.layout = null;
      this.camera = { yaw: -0.08, pitch: 0.2, zoom: 1, fit: 30, panX: 0, panY: 0 };
      this.viewW = 1;
      this.viewH = 1;
      this.focal = 1;
      this.dpr = 1;
      this.hover = null;
      this.selectedDivisionId = null;
      this.images = new Map();
      this.imageState = new Map();
      this.active = false;
      this.visible = true;
      this.autoRotate = false;
      this.intro = 1;
      this.introStart = 0;
      this.loopId = 0;
      this.lastFrame = 0;
      this.pointers = new Map();
      this.drag = null;
      this.hit = [];
      this.tooltipEl = document.getElementById("canvasTooltip");
      this.reduced = window.matchMedia
        ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
        : false;
      this.onReducedChange = (event) => {
        this.reduced = event.matches;
        if (this.reduced) this.autoRotate = false;
        if (this.callbacks.onAutoRotate) this.callbacks.onAutoRotate(this.autoRotate);
        this.schedule();
      };
      if (window.matchMedia) {
        const query = window.matchMedia("(prefers-reduced-motion: reduce)");
        if (query.addEventListener) query.addEventListener("change", this.onReducedChange);
      }
      this.ro = new ResizeObserver(() => this.resize());
      if (canvas.parentElement) this.ro.observe(canvas.parentElement);
      this.io = new IntersectionObserver(
        (entries) => {
          this.visible = entries.some((entry) => entry.isIntersecting);
          if (this.visible) this.schedule();
          else this.cancelLoop();
        },
        { threshold: 0.02 }
      );
      if (canvas.parentElement) this.io.observe(canvas.parentElement);
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) this.cancelLoop();
        else if (this.active && this.visible) this.schedule();
      });
      this.bind();
      this.resize();
    }

    bind() {
      this.canvas.addEventListener("pointerdown", (event) => this.onPointerDown(event));
      this.canvas.addEventListener("pointermove", (event) => this.onPointerMove(event));
      this.canvas.addEventListener("pointerup", (event) => this.onPointerUp(event));
      this.canvas.addEventListener("pointercancel", (event) => this.onPointerUp(event));
      this.canvas.addEventListener("pointerleave", () => {
        if (this.pointers.size) return;
        this.hover = null;
        this.hideTooltip();
        this.schedule();
      });
      this.canvas.addEventListener("wheel", (event) => this.onWheel(event), { passive: false });
      this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
      this.canvas.addEventListener("keydown", (event) => this.onKeyDown(event));
    }

    /* --- lifecycle ------------------------------------------------------ */

    activate() {
      const wasActive = this.active;
      this.active = true;
      this.resize();
      if (!wasActive) {
        this.intro = this.reduced ? 1 : 0;
        this.introStart = performance.now();
      }
      this.schedule();
    }

    deactivate() {
      this.active = false;
      this.cancelLoop();
      this.hideTooltip();
    }

    schedule() {
      if (this.loopId || !this.active || !this.visible) return;
      this.loopId = requestAnimationFrame((timestamp) => this.tick(timestamp));
    }

    cancelLoop() {
      if (this.loopId) cancelAnimationFrame(this.loopId);
      this.loopId = 0;
    }

    tick(timestamp) {
      this.loopId = 0;
      if (!this.active || !this.visible) return;
      const delta = this.lastFrame ? Math.min(48, timestamp - this.lastFrame) : 16;
      this.lastFrame = timestamp;
      let more = false;
      if (this.intro < 1 && !this.reduced) {
        this.intro = Math.min(1, (timestamp - this.introStart) / 900);
        more = this.intro < 1;
      }
      if (this.autoRotate) {
        this.camera.yaw += delta * 0.000045;
        more = true;
      }
      this.render(timestamp);
      if (more) this.loopId = requestAnimationFrame((next) => this.tick(next));
    }

    /* --- data & layout -------------------------------------------------- */

    setCohort(cohort, options = {}) {
      if (!cohort) {
        this.cohort = null;
        this.layout = null;
        this.cancelLoop();
        return;
      }
      const changed = !this.cohort || this.cohort.id !== cohort.id;
      this.cohort = cohort;
      this.layout = this.buildLayout(cohort);
      if (changed || !options.preserveCamera) {
        this.selectedDivisionId = null;
        this.reset();
      }
      this.preload();
      this.resize();
      this.schedule();
    }

    buildLayout(cohort) {
      const divisions = cohort.divisions.slice();
      const count = divisions.length;
      const gridCols = count <= 4 ? 2 : count <= 9 ? 3 : 4;
      const gridRows = Math.max(1, Math.ceil(count / gridCols));
      const cardH = 1.75;

      const metrics = divisions.map((division) => {
        const nameLength = String(division.name || "").length;
        const cardW = Math.max(5.4, Math.min(8.4, 4.7 + nameLength * 0.16));
        return { division, cardW, cardH };
      });

      const maxCardW = Math.max(5.4, ...metrics.map((item) => item.cardW));
      const columnGap = maxCardW + 1.15;
      const rowGap = cardH + 1.55;
      const divisionNodes = [];

      metrics.forEach((item, position) => {
        const row = Math.floor(position / gridCols);
        const col = position % gridCols;
        const countInRow = Math.min(gridCols, count - row * gridCols);
        const x = (col - (countInRow - 1) / 2) * columnGap;
        const y = -row * rowGap;
        const z = (row - (gridRows - 1) / 2) * 1.15;
        divisionNodes.push({
          type: "division",
          data: item.division,
          x,
          y,
          z,
          w: item.cardW,
          h: item.cardH,
          members: [],
        });
      });

      const ketua = indexCohort(cohort).members.get(cohort.leadership?.ketuaId) || null;
      const wakil = (cohort.leadership?.wakilIds || [])
        .map((id) => indexCohort(cohort).members.get(id))
        .filter(Boolean);
      const ketuaY = 5.35;
      const wakilY = 2.95;
      const ketuaNode = ketua
        ? { type: "leader", role: "ketua", member: ketua, x: 0, y: ketuaY, z: 0, w: 7.4, h: 2.35 }
        : null;
      const wakilNodes = wakil.map((member, indexPosition) => ({
        type: "leader",
        role: "wakil",
        member,
        x: wakil.length === 1 ? 4.0 : (indexPosition - (wakil.length - 1) / 2) * 8.2,
        y: wakilY,
        z: 0.8,
        w: 7.6,
        h: 2.15,
      }));

      const xValues = [];
      const yValues = [];
      const zValues = [];
      const addBox = (x, y, z, w, h) => {
        xValues.push(x - w / 2, x + w / 2);
        yValues.push(y - h / 2, y + h / 2);
        zValues.push(z - 0.6, z + 0.6);
      };
      divisionNodes.forEach((division) => addBox(division.x, division.y, division.z, division.w, division.h));
      [ketuaNode, ...wakilNodes].filter(Boolean).forEach((leader) => {
        addBox(leader.x, leader.y, leader.z, leader.w, leader.h);
      });

      const minX = Math.min(...xValues);
      const maxX = Math.max(...xValues);
      const minY = Math.min(...yValues);
      const maxY = Math.max(...yValues);
      const minZ = Math.min(...zValues);
      const maxZ = Math.max(...zValues);
      const center = { x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2 };
      const fitPoints = [];
      [minX, maxX].forEach((x) => {
        [minY, maxY].forEach((y) => {
          [minZ, maxZ].forEach((z) => fitPoints.push({ x, y, z }));
        });
      });
      const minDivisionX = divisionNodes.length ? Math.min(...divisionNodes.map((division) => division.x)) : 0;
      const maxDivisionX = divisionNodes.length ? Math.max(...divisionNodes.map((division) => division.x)) : 0;

      return {
        divisions: divisionNodes,
        memberNodes: [],
        ketuaNode,
        wakilNodes,
        center,
        fitPoints,
        busY: 1.55,
        minDivisionX,
        maxDivisionX,
        ketuaY,
      };
    }

    reset() {
      this.camera.yaw = -0.08;
      this.camera.pitch = 0.2;
      this.camera.zoom = 1;
      this.camera.panX = 0;
      this.camera.panY = 0;
      this.intro = this.reduced ? 1 : 0;
      this.introStart = performance.now();
      this.resize();
      this.schedule();
    }

    setSelectedDivision(id) {
      this.selectedDivisionId = id || null;
      this.schedule();
    }

    setAutoRotate(enabled) {
      this.autoRotate = Boolean(enabled) && !this.reduced;
      if (this.callbacks.onAutoRotate) this.callbacks.onAutoRotate(this.autoRotate);
      this.schedule();
    }

    zoomBy(factor) {
      this.camera.zoom = clamp(this.camera.zoom * factor, 0.68, 2.8);
      this.schedule();
    }

    rotateBy(yaw, pitch) {
      this.camera.yaw += yaw;
      this.camera.pitch = clamp(this.camera.pitch + pitch, -0.08, 0.72);
      this.schedule();
    }

    refreshMedia() {
      this.preload();
      this.schedule();
    }

    preload() {
      if (!this.layout) return;
      const members = [];
      if (this.layout.ketuaNode) members.push(this.layout.ketuaNode.member);
      this.layout.wakilNodes.forEach((node) => members.push(node.member));
      this.layout.memberNodes.forEach((node) => members.push(node.member));
      const seen = new Set();
      members.forEach((member) => {
        const url = member.thumbUrl;
        if (!url || seen.has(url)) return;
        seen.add(url);
        if (this.images.has(url) || this.imageState.get(url) === "loading") return;
        this.imageState.set(url, "loading");
        const image = new Image();
        image.decoding = "async";
        image.onload = () => {
          this.images.set(url, image);
          this.imageState.set(url, "ready");
          this.schedule();
        };
        image.onerror = () => {
          this.imageState.set(url, "error");
          this.schedule();
        };
        image.src = url;
      });
    }

    /* --- sizing & projection ------------------------------------------- */

    resize() {
      if (!this.canvas || !this.canvas.parentElement) return;
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      if (width <= 1 || height <= 1) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.dpr = dpr;
      this.viewW = width;
      this.viewH = height;
      this.canvas.width = Math.floor(width * dpr);
      this.canvas.height = Math.floor(height * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.focal = Math.min(width, height) * 1.05;
      if (this.layout) {
        this.camera.fit = this.computeFit();
      }
      this.schedule();
    }

    computeFit() {
      if (!this.layout) return 30;
      const width = this.viewW;
      const height = this.viewH;
      const centerX = width / 2;
      const centerY = height / 2;
      const maxX = width / 2 - width * 0.055;
      const maxY = height / 2 - height * 0.08;
      const points = this.layout.fitPoints;
      for (let distance = 6; distance <= 110; distance += 0.5) {
        let fits = true;
        for (const point of points) {
          const projected = this.rotatePoint(point.x, point.y, point.z);
          const depth = projected.z + distance;
          if (depth < 1) {
            fits = false;
            break;
          }
          const scale = this.focal / depth;
          if (
            Math.abs(projected.x * scale) > maxX ||
            Math.abs(projected.y * scale) > maxY
          ) {
            fits = false;
            break;
          }
        }
        if (fits) return distance;
      }
      return 110;
    }

    rotatedYaw() {
      if (this.reduced) return this.camera.yaw;
      const offset = (1 - easeOutCubic(this.intro)) * 0.18;
      return this.camera.yaw + offset;
    }

    rotatePoint(x, y, z) {
      const center = this.layout ? this.layout.center : { x: 0, y: 0, z: 0 };
      let px = x - center.x;
      let py = y - center.y;
      let pz = z - center.z;
      const yaw = this._renderYaw == null ? this.camera.yaw : this._renderYaw;
      const cosYaw = Math.cos(yaw);
      const sinYaw = Math.sin(yaw);
      const x1 = px * cosYaw - pz * sinYaw;
      const z1 = px * sinYaw + pz * cosYaw;
      const pitch = this.camera.pitch;
      const cosPitch = Math.cos(pitch);
      const sinPitch = Math.sin(pitch);
      const y1 = py * cosPitch - z1 * sinPitch;
      const z2 = py * sinPitch + z1 * cosPitch;
      return { x: x1, y: y1, z: z2 };
    }

    project(x, y, z) {
      const rotated = this.rotatePoint(x, y, z);
      const distance = this.camera.fit / this.camera.zoom;
      const depth = Math.max(0.1, rotated.z + distance);
      const scale = this.focal / depth;
      return {
        x: this.viewW / 2 + this.camera.panX + rotated.x * scale,
        y: this.viewH / 2 + this.camera.panY - rotated.y * scale,
        z: depth,
        s: scale,
      };
    }

    /* --- rendering ------------------------------------------------------ */

    render(timestamp) {
      if (!this.layout || this.viewW <= 1 || this.viewH <= 1) return;
      const ctx = this.ctx;
      this._renderYaw = this.rotatedYaw();
      this.hit = [];
      ctx.clearRect(0, 0, this.viewW, this.viewH);
      this.drawBackground(ctx);

      if (this.layout.ketuaNode) {
        const ketuaPoint = this.project(
          this.layout.ketuaNode.x,
          this.layout.ketuaNode.y,
          this.layout.ketuaNode.z
        );
        const glow = ctx.createRadialGradient(
          ketuaPoint.x,
          ketuaPoint.y,
          0,
          ketuaPoint.x,
          ketuaPoint.y,
          Math.min(this.viewW, this.viewH) * 0.45
        );
        glow.addColorStop(0, "rgba(245,196,0,.085)");
        glow.addColorStop(0.55, "rgba(245,196,0,.025)");
        glow.addColorStop(1, "rgba(245,196,0,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      }

      this.drawConnections(ctx);

      const groups = [];
      if (this.layout.ketuaNode) groups.push(this.layout.ketuaNode);
      this.layout.wakilNodes.forEach((node) => groups.push(node));
      this.layout.divisions.forEach((node) => groups.push(node));
      groups.sort((a, b) => this.project(b.x, b.y, b.z).z - this.project(a.x, a.y, a.z).z);

      groups.forEach((group) => {
        if (group.type === "division") this.drawDivisionGroup(ctx, group);
        else this.drawLeader(ctx, group);
      });

      this.drawVignette(ctx);
      this._renderYaw = null;
    }

    drawBackground(ctx) {
      const gradient = ctx.createLinearGradient(0, 0, 0, this.viewH);
      gradient.addColorStop(0, "#0b254b");
      gradient.addColorStop(0.55, "#071b39");
      gradient.addColorStop(1, "#040f22");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      const tealGlow = ctx.createRadialGradient(
        this.viewW * 0.18, this.viewH * 0.08, 0,
        this.viewW * 0.18, this.viewH * 0.08, Math.max(this.viewW, this.viewH) * 0.58
      );
      tealGlow.addColorStop(0, "rgba(15,118,110,.22)");
      tealGlow.addColorStop(0.55, "rgba(15,118,110,.04)");
      tealGlow.addColorStop(1, "rgba(15,118,110,0)");
      ctx.fillStyle = tealGlow;
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      const goldGlow = ctx.createRadialGradient(
        this.viewW * 0.86, this.viewH * 0.92, 0,
        this.viewW * 0.86, this.viewH * 0.92, Math.max(this.viewW, this.viewH) * 0.5
      );
      goldGlow.addColorStop(0, "rgba(245,196,0,.12)");
      goldGlow.addColorStop(0.6, "rgba(245,196,0,.025)");
      goldGlow.addColorStop(1, "rgba(245,196,0,0)");
      ctx.fillStyle = goldGlow;
      ctx.fillRect(0, 0, this.viewW, this.viewH);

      ctx.fillStyle = "rgba(255,255,255,.028)";
      const gap = 26;
      for (let x = 13; x < this.viewW; x += gap) {
        for (let y = 13; y < this.viewH; y += gap) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    drawVignette(ctx) {
      const gradient = ctx.createRadialGradient(
        this.viewW / 2,
        this.viewH / 2,
        Math.min(this.viewW, this.viewH) * 0.25,
        this.viewW / 2,
        this.viewH / 2,
        Math.max(this.viewW, this.viewH) * 0.72
      );
      gradient.addColorStop(0, "rgba(2,9,20,0)");
      gradient.addColorStop(1, "rgba(2,9,20,.32)");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    drawConnections(ctx) {
      const layout = this.layout;
      if (!layout.ketuaNode) return;
      const ketua = layout.ketuaNode;
      const ketuaBottom = this.project(ketua.x, ketua.y - ketua.h / 2, ketua.z);
      const busCenter = this.project(0, layout.busY, 0);
      ctx.save();
      ctx.lineCap = "round";

      const trunk = ctx.createLinearGradient(ketuaBottom.x, ketuaBottom.y, busCenter.x, busCenter.y);
      trunk.addColorStop(0, "rgba(245,196,0,.38)");
      trunk.addColorStop(1, "rgba(160,188,226,.18)");
      ctx.strokeStyle = trunk;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(ketuaBottom.x, ketuaBottom.y);
      ctx.lineTo(busCenter.x, busCenter.y);
      ctx.stroke();

      layout.wakilNodes.forEach((wakil) => {
        const edgeX = wakil.x < 0 ? wakil.x + wakil.w / 2 : wakil.x - wakil.w / 2;
        const edge = this.project(edgeX, wakil.y, wakil.z);
        const trunkPoint = this.project(0, wakil.y, wakil.z);
        ctx.strokeStyle = "rgba(160,188,226,.2)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(edge.x, edge.y);
        ctx.lineTo(trunkPoint.x, trunkPoint.y);
        ctx.stroke();
      });

      if (layout.divisions.length) {
        const busLeft = this.project(layout.minDivisionX, layout.busY, 0);
        const busRight = this.project(layout.maxDivisionX, layout.busY, 0);
        ctx.strokeStyle = "rgba(160,188,226,.18)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(busLeft.x, busLeft.y);
        ctx.lineTo(busRight.x, busRight.y);
        ctx.stroke();

        layout.divisions.forEach((division) => {
          const top = this.project(division.x, division.y + division.h / 2, division.z);
          const start = this.project(division.x, layout.busY, division.z);
          const selected = this.selectedDivisionId === division.data.id;
          ctx.strokeStyle = selected ? `${safeColor(division.data.color)}cc` : "rgba(160,188,226,.18)";
          ctx.lineWidth = selected ? 2 : 1;
          ctx.beginPath();
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(top.x, top.y);
          ctx.stroke();
        });
      }

      ctx.fillStyle = "rgba(245,196,0,.7)";
      ctx.beginPath();
      ctx.arc(busCenter.x, busCenter.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawDivisionGroup(ctx, division) {
      const point = this.project(division.x, division.y, division.z);
      const selected = this.selectedDivisionId === division.data.id;
      const hovered = this.hover && this.hover.kind === "division" && this.hover.division.id === division.data.id;
      const accent = safeColor(division.data.color);

      if (selected || hovered) {
        const width = division.w * point.s * (hovered ? 1.08 : 1.12);
        const height = division.h * point.s * (hovered ? 1.35 : 1.5);
        const x = point.x - width / 2;
        const y = point.y - height / 2;
        ctx.save();
        ctx.shadowColor = `${accent}55`;
        ctx.shadowBlur = clamp(20 * point.s, 10, 34);
        this.roundRect(ctx, x, y, width, height, clamp(14 * point.s, 8, 22));
        ctx.fillStyle = `${accent}10`;
        ctx.fill();
        ctx.restore();
      }

      this.drawDivisionCard(ctx, division, point, selected, hovered);
    }

    drawDivisionCard(ctx, division, point, selected, hovered) {
      const scale = point.s;
      const accent = safeColor(division.data.color);
      const grow = hovered ? 1.025 : 1;
      const width = division.w * scale * grow;
      const height = division.h * scale * grow;
      const x = point.x - width / 2;
      const y = point.y - height / 2;
      const radius = clamp(8 * scale, 6, 13);

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.28)";
      ctx.shadowBlur = clamp(10 * scale, 6, 18);
      ctx.shadowOffsetY = clamp(4 * scale, 2, 8);
      this.roundRect(ctx, x, y, width, height, radius);
      const fill = ctx.createLinearGradient(0, y, 0, y + height);
      fill.addColorStop(0, selected ? "#153d73" : "#113460");
      fill.addColorStop(1, "#0a2146");
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();

      this.roundRect(ctx, x, y, width, height, radius);
      ctx.strokeStyle = selected ? accent : hovered ? `${accent}bb` : "rgba(255,255,255,.14)";
      ctx.lineWidth = selected ? 1.6 : 1;
      ctx.stroke();

      ctx.fillStyle = accent;
      this.roundRect(ctx, x + 1, y + 1, Math.max(3, 0.09 * scale), height - 2, radius);
      ctx.fill();

      const index = this.layout.divisions.indexOf(division) + 1;
      ctx.save();
      ctx.font = `600 ${Math.max(16, height * 0.82)}px "Oswald", "Arial Narrow", sans-serif`;
      ctx.fillStyle = `${accent}14`;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(String(index).padStart(2, "0"), x + width - Math.max(6, 0.2 * scale), point.y + height * 0.12);
      ctx.restore();

      const titleSizeMax = clamp(9.5, 0.4 * scale, 15);
      const metaSize = clamp(7.5, 0.27 * scale, 10);
      const left = x + Math.max(7, 0.3 * scale);
      const right = x + width - Math.max(6, 0.25 * scale);
      const maxText = right - left - 10;

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      let titleSize = titleSizeMax;
      ctx.font = `600 ${titleSize}px "Oswald", "Arial Narrow", sans-serif`;
      while (titleSize > 7.5 && ctx.measureText(division.data.name).width > maxText) {
        titleSize -= 0.5;
        ctx.font = `600 ${titleSize}px "Oswald", "Arial Narrow", sans-serif`;
      }
      ctx.fillStyle = "#ffffff";
      const title = this.fitText(ctx, division.data.name, maxText);
      ctx.fillText(title, left, point.y - titleSize * 0.35);

      ctx.font = `500 ${metaSize}px "DM Mono", ui-monospace, monospace`;
      ctx.fillStyle = "#a9bbd8";
      ctx.fillText(`${division.data.memberIds.length} anggota`, left, point.y + metaSize * 1.2);

      if (width > 90) {
        ctx.textAlign = "right";
        ctx.font = `600 ${Math.max(12, titleSize * 1.2)}px "Segoe UI", system-ui, -apple-system, sans-serif`;
        ctx.fillStyle = selected ? accent : "rgba(255,255,255,.45)";
        ctx.fillText("›", right, point.y + 1);
      }

      this.hit.push({
        kind: "division",
        division: division.data,
        type: "rect",
        x,
        y,
        w: width,
        h: height,
        z: point.z - 0.01,
      });
    }

    drawMember(ctx, node, point) {
      const { member } = node;
      const radius = Math.max(5, node.r * point.s);
      const hovered = this.hover && this.hover.kind === "member" && this.hover.member.id === member.id;
      const cohort = this.cohort;
      const division = getDivision(cohort, member.divisionId);
      const accent = safeColor(division?.color);
      const position = primaryPosition(cohort, member);
      const isKetua = position === "Ketua Angkatan";
      const isWakil = position === "Wakil Ketua";
      const ring = isKetua ? "#f5c400" : isWakil ? "#6fe3b0" : `${accent}bb`;
      const drawRadius = hovered ? radius * 1.1 : radius;

      if (hovered || this.selectedDivisionId === node.divisionId) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(point.x, point.y, drawRadius + 4, 0, Math.PI * 2);
        ctx.fillStyle = hovered ? `${accent}2e` : `${accent}16`;
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(point.x, point.y, drawRadius, 0, Math.PI * 2);
      ctx.clip();
      const image = member.thumbUrl ? this.images.get(member.thumbUrl) : null;
      if (image) {
        ctx.drawImage(image, point.x - drawRadius, point.y - drawRadius, drawRadius * 2, drawRadius * 2);
      } else {
        const fill = ctx.createLinearGradient(
          point.x - drawRadius,
          point.y - drawRadius,
          point.x + drawRadius,
          point.y + drawRadius
        );
        fill.addColorStop(0, "#163b70");
        fill.addColorStop(1, "#0a2247");
        ctx.fillStyle = fill;
        ctx.fillRect(point.x - drawRadius, point.y - drawRadius, drawRadius * 2, drawRadius * 2);
        ctx.fillStyle = "rgba(255,255,255,.86)";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `600 ${Math.max(6, drawRadius * 0.62)}px "Oswald", "Arial Narrow", sans-serif`;
        ctx.fillText(initials(member.name), point.x, point.y + 0.5);
      }
      ctx.restore();

      ctx.beginPath();
      ctx.arc(point.x, point.y, drawRadius, 0, Math.PI * 2);
      ctx.strokeStyle = hovered ? "#ffffff" : ring;
      ctx.lineWidth = hovered ? 2.2 : isKetua || isWakil ? 2 : 1.2;
      ctx.stroke();

      if (this.camera.zoom >= 1.45 || hovered) {
        const fontSize = clamp(7, 0.26 * point.s, 10);
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.font = `500 ${fontSize}px "DM Mono", ui-monospace, monospace`;
        ctx.fillStyle = "rgba(255,255,255,.92)";
        ctx.shadowColor = "rgba(2,9,20,.8)";
        ctx.shadowBlur = 4;
        const label = this.fitText(ctx, member.name, 1.02 * point.s * 1.45);
        ctx.fillText(label, point.x, point.y + drawRadius + 4);
        ctx.shadowBlur = 0;
      }

      this.hit.push({
        kind: "member",
        member,
        type: "circle",
        x: point.x,
        y: point.y,
        r: Math.max(9, drawRadius + 3),
        z: point.z,
      });
    }

    drawLeader(ctx, node) {
      const point = this.project(node.x, node.y, node.z);
      const scale = point.s;
      const hovered = this.hover && this.hover.kind === "member" && this.hover.member.id === node.member.id;
      const isKetua = node.role === "ketua";
      const accent = isKetua ? "#f5c400" : "#6fe3b0";
      const grow = hovered ? 1.025 : 1;
      const width = node.w * scale * grow;
      const height = node.h * scale * grow;
      const x = point.x - width / 2;
      const y = point.y - height / 2;
      const radius = clamp(9 * scale, 7, 15);

      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.34)";
      ctx.shadowBlur = clamp(12 * scale, 8, 22);
      ctx.shadowOffsetY = clamp(5 * scale, 3, 10);
      this.roundRect(ctx, x, y, width, height, radius);
      const fill = ctx.createLinearGradient(0, y, 0, y + height);
      fill.addColorStop(0, isKetua ? "#173f77" : "#123a6e");
      fill.addColorStop(1, "#091d3e");
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.restore();

      this.roundRect(ctx, x, y, width, height, radius);
      ctx.strokeStyle = hovered ? "#ffffff" : isKetua ? "rgba(245,196,0,.65)" : "rgba(111,227,176,.4)";
      ctx.lineWidth = isKetua ? 1.5 : 1.1;
      ctx.stroke();

      if (isKetua) {
        ctx.fillStyle = accent;
        this.roundRect(ctx, x + 1, y + 1, Math.max(3, 0.1 * scale), height - 2, radius);
        ctx.fill();
      }

      const photoDiameter = Math.min(height - 10, (isKetua ? 1.45 : 1.2) * scale);
      const photoRadius = photoDiameter / 2;
      const photoX = x + Math.max(8, 0.32 * scale) + photoRadius;
      const photoY = point.y;

      ctx.save();
      ctx.beginPath();
      ctx.arc(photoX, photoY, photoRadius, 0, Math.PI * 2);
      ctx.clip();
      const image = node.member.thumbUrl ? this.images.get(node.member.thumbUrl) : null;
      if (image) {
        ctx.drawImage(
          image,
          photoX - photoRadius,
          photoY - photoRadius,
          photoDiameter,
          photoDiameter
        );
      } else {
        ctx.fillStyle = "#163b70";
        ctx.fillRect(photoX - photoRadius, photoY - photoRadius, photoDiameter, photoDiameter);
        ctx.fillStyle = "#fff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.font = `600 ${Math.max(7, photoRadius * 0.58)}px "Oswald", "Arial Narrow", sans-serif`;
        ctx.fillText(initials(node.member.name), photoX, photoY);
      }
      ctx.restore();
      ctx.beginPath();
      ctx.arc(photoX, photoY, photoRadius, 0, Math.PI * 2);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      const textX = photoX + photoRadius + Math.max(6, 0.26 * scale);
      const right = x + width - Math.max(8, 0.28 * scale);
      const nameSize = clamp(8.5, (isKetua ? 0.38 : 0.34) * scale, isKetua ? 16 : 14);
      const roleSize = clamp(6.5, 0.21 * scale, 9.5);
      const orgSize = clamp(6, 0.19 * scale, 8.5);
      const maxText = Math.max(20, right - textX);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = `700 ${roleSize}px "DM Mono", ui-monospace, monospace`;
      ctx.fillStyle = accent;
      ctx.fillText((isKetua ? "KETUA ANGKATAN" : "WAKIL KETUA").toUpperCase(), textX, point.y - height * 0.33);
      ctx.font = `600 ${nameSize}px "Newsreader", Georgia, serif`;
      ctx.fillStyle = "#fff";
      const words = String(node.member.name || "").split(/\s+/).filter(Boolean);
      const nameLines = [];
      let currentLine = "";
      for (const word of words) {
        const candidate = currentLine ? `${currentLine} ${word}` : word;
        if (!currentLine || ctx.measureText(candidate).width <= maxText) {
          currentLine = candidate;
        } else {
          nameLines.push(currentLine);
          currentLine = word;
        }
      }
      if (currentLine) nameLines.push(currentLine);
      const visibleLines = nameLines.slice(0, 2);
      if (nameLines.length > 2) {
        visibleLines[1] = this.fitText(ctx, `${visibleLines[1]}…`, maxText);
      }
      const lineHeight = nameSize * 1.08;
      visibleLines.forEach((line, index) => {
        ctx.fillText(this.fitText(ctx, line, maxText), textX, point.y - height * 0.13 + index * lineHeight);
      });
      ctx.font = `500 ${orgSize}px "DM Mono", ui-monospace, monospace`;
      ctx.fillStyle = "#a9bbd8";
      const division = divisionOf(this.cohort, node.member);
      ctx.fillText(
        this.fitText(ctx, `${division ? division.name : "Angkatan"} · ${node.member.idJetro || ""}`, maxText),
        textX,
        point.y + height * 0.34
      );

      this.hit.push({
        kind: "member",
        member: node.member,
        type: "rect",
        x,
        y,
        w: width,
        h: height,
        z: point.z,
      });
    }

    fitText(ctx, text, maxWidth) {
      const value = String(text || "");
      if (ctx.measureText(value).width <= maxWidth) return value;
      let result = value;
      while (result.length > 2 && ctx.measureText(`${result}…`).width > maxWidth) {
        result = result.slice(0, -1);
      }
      return `${result}…`;
    }

    roundRect(ctx, x, y, width, height, radius) {
      const r = Math.min(radius, width / 2, height / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + width, y, x + width, y + height, r);
      ctx.arcTo(x + width, y + height, x, y + height, r);
      ctx.arcTo(x, y + height, x, y, r);
      ctx.arcTo(x, y, x + width, y, r);
      ctx.closePath();
    }

    /* --- pointer & keyboard -------------------------------------------- */

    canvasPoint(event) {
      const rect = this.canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    hitTest(x, y) {
      for (let index = this.hit.length - 1; index >= 0; index -= 1) {
        const record = this.hit[index];
        if (record.type === "circle") {
          const dx = x - record.x;
          const dy = y - record.y;
          if (dx * dx + dy * dy <= record.r * record.r) return record;
        } else {
          if (x >= record.x && x <= record.x + record.w && y >= record.y && y <= record.y + record.h) {
            return record;
          }
        }
      }
      return null;
    }

    onPointerDown(event) {
      if (!this.active) return;
      this.canvas.focus({ preventScroll: true });
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch (error) {
        /* pointer capture is best-effort */
      }
      if (this.autoRotate) {
        this.autoRotate = false;
        if (this.callbacks.onAutoRotate) this.callbacks.onAutoRotate(false);
      }
      if (this.pointers.size === 1) {
        const pan = event.button === 2 || event.shiftKey;
        this.drag = {
          mode: pan ? "pan" : "rotate",
          pointerId: event.pointerId,
          lastX: event.clientX,
          lastY: event.clientY,
          startX: event.clientX,
          startY: event.clientY,
          moved: false,
        };
      } else if (this.pointers.size === 2) {
        const points = Array.from(this.pointers.values());
        const dx = points[0].x - points[1].x;
        const dy = points[0].y - points[1].y;
        this.drag = {
          mode: "pinch",
          startDistance: Math.max(1, Math.hypot(dx, dy)),
          startMidX: (points[0].x + points[1].x) / 2,
          startMidY: (points[0].y + points[1].y) / 2,
          startZoom: this.camera.zoom,
          startPanX: this.camera.panX,
          startPanY: this.camera.panY,
          moved: true,
        };
      }
      event.preventDefault();
    }

    onPointerMove(event) {
      if (this.pointers.has(event.pointerId)) {
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }
      if (this.drag && this.drag.mode === "pinch" && this.pointers.size >= 2) {
        const points = Array.from(this.pointers.values());
        const dx = points[0].x - points[1].x;
        const dy = points[0].y - points[1].y;
        const distance = Math.max(1, Math.hypot(dx, dy));
        const midX = (points[0].x + points[1].x) / 2;
        const midY = (points[0].y + points[1].y) / 2;
        this.camera.zoom = clamp(this.drag.startZoom * (distance / this.drag.startDistance), 0.68, 2.8);
        this.camera.panX = this.drag.startPanX + (midX - this.drag.startMidX);
        this.camera.panY = this.drag.startPanY + (midY - this.drag.startMidY);
        this.schedule();
        event.preventDefault();
        return;
      }
      if (this.drag) {
        const dx = event.clientX - this.drag.lastX;
        const dy = event.clientY - this.drag.lastY;
        if (Math.abs(event.clientX - this.drag.startX) + Math.abs(event.clientY - this.drag.startY) > 3) {
          this.drag.moved = true;
        }
        if (this.drag.mode === "rotate") {
          this.camera.yaw += dx * 0.006;
          this.camera.pitch = clamp(this.camera.pitch - dy * 0.004, -0.08, 0.72);
        } else {
          this.camera.panX += dx;
          this.camera.panY += dy;
        }
        this.drag.lastX = event.clientX;
        this.drag.lastY = event.clientY;
        this.hideTooltip();
        this.schedule();
        event.preventDefault();
        return;
      }
      if (!this.active) return;
      const point = this.canvasPoint(event);
      const record = this.hitTest(point.x, point.y);
      const changed =
        (record && record.kind === "member" && record.member.id) !==
          (this.hover && this.hover.kind === "member" && this.hover.member.id) ||
        (record && record.kind === "division" && record.division.id) !==
          (this.hover && this.hover.kind === "division" && this.hover.division.id) ||
        (!record && this.hover);
      this.hover = record;
      this.canvas.style.cursor = record ? "pointer" : "grab";
      if (record) this.showTooltip(record, point.x, point.y);
      else this.hideTooltip();
      if (changed) this.schedule();
    }

    onPointerUp(event) {
      const wasDrag = this.drag;
      const point = this.canvasPoint(event);
      if (this.pointers.has(event.pointerId)) this.pointers.delete(event.pointerId);
      try {
        this.canvas.releasePointerCapture(event.pointerId);
      } catch (error) {
        /* ignore */
      }
      if (this.pointers.size < 2 && this.drag && this.drag.mode === "pinch") {
        this.drag = null;
      }
      if (this.pointers.size === 0 && this.drag && this.drag.mode !== "pinch") {
        this.drag = null;
      }
      if (wasDrag && !wasDrag.moved && wasDrag.mode === "rotate" && event.button === 0) {
        const record = this.hitTest(point.x, point.y);
        if (record) {
          if (record.kind === "member" && this.callbacks.onMember) this.callbacks.onMember(record.member.id);
          if (record.kind === "division" && this.callbacks.onDivision) this.callbacks.onDivision(record.division.id);
        }
      }
    }

    onWheel(event) {
      if (!this.active) return;
      event.preventDefault();
      const factor = Math.exp(-event.deltaY * 0.0012);
      this.zoomBy(factor);
    }

    onKeyDown(event) {
      if (!this.active) return;
      const handled = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "+", "=", "-", "_", "0", "r", "R"];
      if (!handled.includes(event.key)) return;
      event.preventDefault();
      if (event.key === "ArrowLeft") this.camera.yaw -= 0.08;
      if (event.key === "ArrowRight") this.camera.yaw += 0.08;
      if (event.key === "ArrowUp") this.camera.pitch = clamp(this.camera.pitch + 0.05, -0.08, 0.72);
      if (event.key === "ArrowDown") this.camera.pitch = clamp(this.camera.pitch - 0.05, -0.08, 0.72);
      if (event.key === "+" || event.key === "=") this.zoomBy(1.15);
      if (event.key === "-" || event.key === "_") this.zoomBy(0.87);
      if (event.key === "0") this.reset();
      if (event.key === "r" || event.key === "R") this.setAutoRotate(!this.autoRotate);
      this.schedule();
    }

    showTooltip(record, x, y) {
      if (!this.tooltipEl || !this.callbacks.tooltip) return;
      const data = this.callbacks.tooltip(record);
      if (!data) {
        this.hideTooltip();
        return;
      }
      this.tooltipEl.replaceChildren();
      const title = document.createElement("b");
      title.textContent = data.title;
      const sub = document.createElement("small");
      sub.textContent = data.sub;
      this.tooltipEl.append(title, sub);
      const padding = 14;
      const width = this.tooltipEl.offsetWidth || 160;
      const height = this.tooltipEl.offsetHeight || 42;
      let left = x + padding;
      let top = y + padding;
      if (left + width > this.viewW - 8) left = x - width - padding;
      if (top + height > this.viewH - 8) top = y - height - padding;
      this.tooltipEl.style.left = `${Math.max(8, left)}px`;
      this.tooltipEl.style.top = `${Math.max(8, top)}px`;
      this.tooltipEl.classList.add("show");
    }

    hideTooltip() {
      this.tooltipEl?.classList.remove("show");
    }
  }

  /* ----------------------------------------------------------------------
     Go
     ---------------------------------------------------------------------- */

  init();
})();

