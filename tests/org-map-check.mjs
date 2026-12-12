// Verify the organization-map rework wiring: map header meta, division rail,
// compact 2D cards, and the simplified 3D layout.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(__dirname);

const jh = fs.readFileSync(path.join(ROOT, "src", "pages", "jh.html"), "utf8");
for (const marker of [
  'id="mapDivisionCount"',
  'id="mapMemberCount"',
  'id="mapLeaderCount"',
  'id="mapRail"',
  'id="mapSection"',
]) {
  assert.ok(jh.includes(marker), `jh.html must contain ${marker}`);
}

const js = fs.readFileSync(path.join(ROOT, "assets", "angkatan.js"), "utf8");
for (const marker of [
  "function renderMapRail",
  "function syncMapRail",
  "map-rail-item",
  "data-rail-division",
  "o2c-board",
  "o2c-card",
  "data-division-open",
  "memberNodes: []",
]) {
  assert.ok(js.includes(marker), `angkatan.js must contain ${marker}`);
}

const css = fs.readFileSync(path.join(ROOT, "assets", "angkatan.css"), "utf8");
for (const marker of [
  ".angk-map .map-meta",
  ".angk-map .map-rail",
  ".o2c-grid",
  ".o2c-card",
  ".o2c-leaders",
]) {
  assert.ok(css.includes(marker), `angkatan.css must contain ${marker}`);
}

console.log("Org map check OK: meta stats, division rail, compact 2D cards, simplified 3D layout verified.");
