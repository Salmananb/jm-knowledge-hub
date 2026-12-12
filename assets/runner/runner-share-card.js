/* Strava-style share card renderer (no external images, no CORS taint). */
(function (root, factory) {
  const Core = root.JetroRunnerCore;
  const api = factory(Core, root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.RunnerShareCard = api;
})(typeof window !== "undefined" ? window : globalThis, function (Core, root) {
  "use strict";

  const FORMATS = {
    portrait: { width: 1080, height: 1350, label: "4:5 · Feed" },
    square: { width: 1080, height: 1080, label: "1:1 · Square" },
    story: { width: 1080, height: 1920, label: "9:16 · Story" },
  };

  function roundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    let line = "";
    let lines = 0;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y + lines * lineHeight);
        lines += 1;
        line = word;
        if (lines >= maxLines - 1) break;
      } else {
        line = test;
      }
    }
    if (line && lines < maxLines) {
      let finalLine = line;
      while (ctx.measureText(finalLine).width > maxWidth && finalLine.length > 4) {
        finalLine = finalLine.slice(0, -2);
      }
      ctx.fillText(finalLine, x, y + lines * lineHeight);
    }
  }

  function routePoints(activity) {
    const geo = activity && activity.route_geojson;
    if (geo && Array.isArray(geo.coordinates)) {
      return geo.coordinates
        .filter((c) => Array.isArray(c) && c.length >= 2)
        .map((c) => ({ lat: Number(c[1]), lng: Number(c[0]) }))
        .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
    }
    return [];
  }

  function drawRoute(ctx, points, x, y, w, h, accent = "#f5c400") {
    ctx.save();
    roundedRect(ctx, x, y, w, h, 26);
    ctx.clip();
    ctx.fillStyle = "#f1eadf";
    ctx.fillRect(x, y, w, h);

    // paper grid
    ctx.strokeStyle = "rgba(11,42,91,.055)";
    ctx.lineWidth = 2;
    for (let gx = x + 40; gx < x + w; gx += 64) {
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
      ctx.stroke();
    }
    for (let gy = y + 40; gy < y + h; gy += 64) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.lineTo(x + w, gy);
      ctx.stroke();
    }

    if (points.length >= 2) {
      let minLat = Infinity;
      let maxLat = -Infinity;
      let minLng = Infinity;
      let maxLng = -Infinity;
      for (const p of points) {
        minLat = Math.min(minLat, p.lat);
        maxLat = Math.max(maxLat, p.lat);
        minLng = Math.min(minLng, p.lng);
        maxLng = Math.max(maxLng, p.lng);
      }
      const pad = Math.min(w, h) * 0.13;
      const spanX = Math.max(0.00001, maxLng - minLng);
      const spanY = Math.max(0.00001, maxLat - minLat);
      const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
      const offsetX = x + (w - spanX * scale) / 2;
      const offsetY = y + (h - spanY * scale) / 2;
      const screen = points.map((p) => ({
        x: offsetX + (p.lng - minLng) * scale,
        y: y + h - (offsetY - y) - (p.lat - minLat) * scale,
      }));
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      screen.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.strokeStyle = "rgba(11,42,91,.18)";
      ctx.lineWidth = 22;
      ctx.stroke();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 10;
      ctx.stroke();

      const start = screen[0];
      const end = screen[screen.length - 1];
      ctx.fillStyle = "#0f766e";
      ctx.beginPath();
      ctx.arc(start.x, start.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#d9553c";
      ctx.beginPath();
      ctx.arc(end.x, end.y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 4;
      ctx.stroke();
    } else {
      ctx.fillStyle = "#6e6670";
      ctx.font = "700 24px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Rute tidak tersedia", x + w / 2, y + h / 2);
    }
    ctx.restore();

    ctx.strokeStyle = "rgba(11,42,91,.12)";
    ctx.lineWidth = 2;
    roundedRect(ctx, x, y, w, h, 26);
    ctx.stroke();
  }

  function drawStat(ctx, x, y, w, label, value, unit) {
    ctx.textAlign = "left";
    ctx.fillStyle = "#6e6670";
    ctx.font = "800 19px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText(String(label).toUpperCase(), x, y);
    ctx.fillStyle = "#0b2a5b";
    ctx.font = "800 58px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText(String(value), x, y + 58);
    if (unit) {
      ctx.fillStyle = "#6e6670";
      ctx.font = "700 20px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.fillText(unit, x, y + 84);
    }
  }

  function render(options = {}) {
    const format = FORMATS[options.format] || FORMATS.portrait;
    const activity = options.activity || {};
    const width = format.width;
    const height = format.height;
    const canvas = (root && root.document) ? root.document.createElement("canvas") : null;
    if (!canvas) throw new Error("Canvas tidak tersedia.");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    // background
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#071c3f");
    gradient.addColorStop(0.55, "#0b2a5b");
    gradient.addColorStop(1, "#123a78");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    // decorative route line
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.strokeStyle = "#f5c400";
    ctx.lineWidth = 4;
    ctx.setLineDash([3, 20]);
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let i = 0; i <= 100; i += 1) {
      const x = (i / 100) * width;
      const y = height * 0.18 + Math.sin(i / 11) * height * 0.11;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    const pad = Math.round(width * 0.073);
    const isStory = format === FORMATS.story;
    const routeY = isStory ? 420 : 300;
    const routeH = isStory ? 710 : (format === FORMATS.square ? 360 : 470);
    const routeW = width - pad * 2;

    // brand
    ctx.fillStyle = "#f5c400";
    roundedRect(ctx, pad, 58, 86, 62, 16);
    ctx.fill();
    ctx.fillStyle = "#14213c";
    ctx.font = "900 24px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("JR", pad + 43, 98);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 27px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("JETRO RUNNER", pad + 104, 86);
    ctx.fillStyle = "#a9bbd8";
    ctx.font = "700 16px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("RUN TOGETHER", pad + 104, 110);

    // date
    const dateText = Core.formatDate(activity.started_at || new Date());
    ctx.textAlign = "right";
    ctx.fillStyle = "#c9d6ea";
    ctx.font = "700 17px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText(dateText.toUpperCase(), width - pad, 86);

    // title
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 58px system-ui, -apple-system, Segoe UI, sans-serif";
    wrapText(ctx, activity.title || Core.activityTypeLabel(activity.activity_type), pad, 190, width - pad * 2, 62, 2);

    // author
    ctx.fillStyle = "#f5c400";
    ctx.font = "800 23px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText(activity.name || activity.author?.name || "Anggota Jetro", pad, routeY - 30);

    drawRoute(ctx, routePoints(activity), pad, routeY, routeW, routeH);

    // stats
    const statsY = isStory ? 1240 : (format === FORMATS.square ? 760 : 860);
    const col = routeW / 3;
    drawStat(ctx, pad, statsY, col, "Jarak", Core.formatDistance(activity.distance_m || 0), "KM");
    drawStat(ctx, pad + col, statsY, col, "Durasi", Core.formatDuration(activity.duration_s || 0), "AKTIF");
    drawStat(ctx, pad + col * 2, statsY, col, "Pace", Core.formatPace(activity.avg_pace_s_per_km), "/KM");

    // elevation / calories row
    ctx.textAlign = "left";
    ctx.fillStyle = "#a9bbd8";
    ctx.font = "700 18px system-ui, -apple-system, Segoe UI, sans-serif";
    const extraY = statsY + 122;
    ctx.fillText(`▲ ${Core.formatElevation(activity.elevation_gain_m || 0)} elevasi`, pad, extraY);
    ctx.fillText(`● ${activity.calories || 0} kkal`, pad + col, extraY);
    ctx.fillText(`● ${activity.gps_point_count || 0} titik GPS`, pad + col * 2, extraY);

    // splits mini bars
    const splits = Array.isArray(activity.splits) ? activity.splits.filter((s) => !s.partial).slice(0, 8) : [];
    if (splits.length) {
      const splitY = isStory ? 1450 : (format === FORMATS.square ? 920 : 1045);
      ctx.fillStyle = "#6e6670";
      ctx.font = "800 16px system-ui, -apple-system, Segoe UI, sans-serif";
      ctx.fillText("SPLIT PER KM", pad, splitY);
      const maxPace = Math.max(...splits.map((s) => Number(s.pace_s_per_km) || 1));
      const barW = Math.max(30, (routeW - 20) / splits.length - 10);
      splits.forEach((s, i) => {
        const pace = Number(s.pace_s_per_km) || 1;
        const barH = 16 + (pace / maxPace) * 42;
        ctx.fillStyle = i % 2 ? "#0f766e" : "#f5c400";
        roundedRect(ctx, pad + i * (barW + 10), splitY + 28 + (58 - barH), barW, barH, 5);
        ctx.fill();
      });
    }

    // footer
    const footerY = height - 62;
    ctx.strokeStyle = "rgba(255,255,255,.15)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, footerY - 30);
    ctx.lineTo(width - pad, footerY - 30);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 18px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.fillText("Jetro Runner", pad, footerY);
    ctx.fillStyle = "#a9bbd8";
    ctx.font = "600 15px system-ui, -apple-system, Segoe UI, sans-serif";
    ctx.textAlign = "right";
    const host = options.url ? (() => { try { return new URL(options.url).host; } catch (e) { return "runner"; } })() : "Jetro Runner";
    ctx.fillText(host, width - pad, footerY);
    ctx.textAlign = "left";

    return canvas;
  }

  function toBlob(canvas) {
    return new Promise((resolve, reject) => {
      if (!canvas || typeof canvas.toBlob !== "function") {
        reject(new Error("Canvas tidak mendukung PNG."));
        return;
      }
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("Gagal membuat PNG."));
      }, "image/png", 0.95);
    });
  }

  function fileName(activity, format) {
    const safe = String(activity?.title || "jetro-run")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "jetro-run";
    return `${safe}-${format || "portrait"}.png`;
  }

  async function download(canvas, activity, format) {
    const blob = await toBlob(canvas);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName(activity, format);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return true;
  }

  async function share(canvas, options = {}) {
    if (!root.navigator && !root.JetroNativeShare) return "unsupported";
    try {
      const nativeShare = root.JetroNativeShare;
      if (canvas && nativeShare && typeof nativeShare.shareFile === "function") {
        const blob = await toBlob(canvas);
        const reader = new FileReader();
        const base64 = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
          reader.onerror = () => reject(new Error("Gagal membaca PNG."));
          reader.readAsDataURL(blob);
        });
        const result = await nativeShare.shareFile({
          base64,
          fileName: fileName(options.activity, options.format),
          mimeType: "image/png",
          title: options.title || "Jetro Runner",
          text: options.text || "Aktivitas lari saya di Jetro Runner.",
          url: options.url || "",
        });
        return result === false ? "failed" : "shared";
      }
      if (canvas && typeof File !== "undefined" && root.navigator.canShare) {
        const blob = await toBlob(canvas);
        const file = new File([blob], fileName(options.activity, options.format), { type: "image/png" });
        if (root.navigator.canShare({ files: [file] })) {
          await root.navigator.share({
            title: options.title || "Jetro Runner",
            text: options.text || "Aktivitas lari saya di Jetro Runner.",
            url: options.url || undefined,
            files: [file],
          });
          return "shared";
        }
      }
      if (root.navigator.share) {
        await root.navigator.share({
          title: options.title || "Jetro Runner",
          text: options.text || "Aktivitas lari saya di Jetro Runner.",
          url: options.url || undefined,
        });
        return "shared";
      }
      return "unsupported";
    } catch (error) {
      if (error && error.name === "AbortError") return "cancelled";
      return "failed";
    }
  }

  return {
    FORMATS,
    render,
    toBlob,
    download,
    share,
    fileName,
  };
});
