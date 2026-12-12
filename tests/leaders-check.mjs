// Verify the MEET OUR LEADERS cinematic section: placement after Jetro in
// Motion, group-first narrative, image assets, scroll states, mobile/reduced
// motion fallbacks, and the absence of a new animation dependency.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(__dirname);
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), "utf8");

const jh = read("src", "pages", "jh.html");
const jhJs = read("src", "js", "jh.js");
const js = read("assets", "leaders-story.js");
const css = read("assets", "leaders-story.css");
const pages = read(".github", "workflows", "pages.yml");

for (const image of ["group.webp", "leader-01.webp", "leader-02.webp", "leader-03.webp"]) {
  const file = path.join(ROOT, "assets", "leaders", image);
  assert.ok(fs.existsSync(file), `${image} must exist`);
  assert.ok(fs.statSync(file).size > 10_000, `${image} must be a real image`);
}

assert.ok(jh.includes('id="leadersSection"'), "jh.html must contain the leaders section");
assert.ok(jh.includes('id="leadersTitle"'), "jh.html must contain the section heading");
assert.ok(jh.includes("MEET OUR"), "heading must start with MEET OUR");
assert.ok(jh.includes('class="lz-title"'), "heading must use the editorial title style");
assert.ok(jh.includes("assets/leaders-story.css"), "jh.html must load the leaders stylesheet");
assert.ok(jh.includes("assets/leaders-story.js"), "jh.html must load the leaders script");
assert.ok(jh.indexOf('id="leadersSection"') > jh.indexOf('id="angkatanTop"'), "leaders must follow Jetro in Motion");
assert.ok(jh.indexOf('id="leadersSection"') < jh.indexOf('<main class="content">'), "leaders must precede the archive content");

assert.ok(jh.includes('id="lzEditBtn"'), "owners/admins need a direct edit affordance");
assert.ok((jh.match(/data-nav="leaders"/g) || []).length >= 2, "Leaders must appear in both the sidebar and section navigation");
assert.ok(jh.includes('data-nav="leaders" data-goto="leadersSection"'), "the Leaders nav item must jump to the section");
assert.ok(jhJs.includes('setActiveNav("leaders")'), "the Leaders nav item must highlight while the section is in view");
assert.ok(css.includes("scroll-margin-top: 112px"), "anchor jumps must clear the sticky navbar");
assert.ok(js.includes("assets/leaders/group.webp"), "group photo must be the opening asset");
assert.ok(js.includes("lz-group-cutout"), "the group image must be treated as a cutout");
assert.ok(js.includes("lz-group-panel"), "the group needs its half-height panel");
assert.ok(js.includes("leadershipPresentation"), "edited leader data must persist in the archive state");
assert.ok(js.includes("refreshLive"), "the section must refresh for other viewers");
assert.ok(!js.includes("Ketua Umum"), "the verified role is Ketua Angkatan, not Ketua Umum");
assert.ok(js.includes("assets/leaders/leader-01.webp"));
assert.ok(js.includes("assets/leaders/leader-02.webp"));
assert.ok(js.includes("assets/leaders/leader-03.webp"));
assert.ok(js.includes("KETUA ANGKATAN"), "progress must include the Ketua Angkatan state");
assert.ok(js.includes("WAKIL KETUA"), "progress must include both Wakil Ketua states");
assert.ok(js.includes("GROUP"), "progress must include the GROUP state first");
assert.ok(js.includes("progressPosition"), "scroll progress must be scrubbed");
assert.ok(js.includes("requestAnimationFrame"), "animation must use the existing lightweight RAF approach");
assert.ok(js.includes("prefers-reduced-motion"), "reduced motion must be handled");
assert.ok(js.includes("matchMedia"), "responsive/reduced mode detection must exist");
assert.ok(!js.includes("staticQuery"), "mobile must use the cinematic scrubbed layout, not the old static stack");
assert.ok(js.includes("jumpToStep"), "the progress rail must be tappable");
assert.ok(!js.includes("gsap"), "do not add GSAP just for this section");

assert.ok(css.includes("position: sticky"), "desktop/tablet stage must pin");
assert.ok(css.includes("height: 440vh"), "the story must provide scroll distance");
assert.ok(css.includes("@media (max-width: 760px)"), "mobile must get a simplified layout");
assert.ok(css.includes("@media (prefers-reduced-motion: reduce)"), "reduced motion must get a static layout");
assert.ok(css.includes(".lz-group"), "opening group composition must exist");
assert.ok(css.includes(".lz-group-panel"), "the half background behind the group cutout must exist");
assert.ok(css.includes("drop-shadow(1.5px 0 0"), "each cutout must receive a white outline");
assert.ok(css.includes("mask-image"), "state transitions must use a reveal mask");
assert.ok(css.includes(".lz-profile"), "individual profile composition must exist");
assert.ok(css.includes(".lz-progress"), "progress indicator must exist");
assert.ok(css.includes("height: 400vh"), "mobile must keep a scrubbed four-state story");
assert.ok(css.includes(".lz-progress-jump"), "progress states must be tappable");
assert.ok(css.includes(".lz-story.is-profile .lz-head::before"), "mobile profiles must keep a compact section label");
assert.ok(css.includes("@media (max-width: 760px) and (max-height: 640px)"), "very short phones need a compact profile layout");

for (const name of ["Rafi Kamil Arief", "Muhammad Rizqi Arya Pradana", "Sekar Wulan Oktavia"]) {
  assert.ok(js.includes(name), `profile must use verified name: ${name}`);
}
for (const quote of [
  "Kepemimpinan bukan tentang siapa yang berdiri paling depan",
  "Ide besar lahir dari diskusi",
  "Bertumbuh bersama, saling menguatkan",
]) {
  assert.ok(js.includes(quote), "profile quote must be present");
}

assert.ok(pages.includes("node tests/leaders-check.mjs"), "CI must run the leaders check");
assert.ok(pages.includes("assets/leaders/"), "CI should verify the leaders asset folder");

console.log("Leaders check OK: group-first cinematic section, leaders navigation, four tappable progress states, verified profiles, cinematic mobile, reduced fallback, and local assets verified.");
