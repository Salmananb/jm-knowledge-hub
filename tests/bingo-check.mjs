// Verify the Bingo Perkenalan scoring helpers, board sizes, and wiring.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(__dirname);

const ctx = { window: null, globalThis: null };
ctx.window = ctx;
ctx.globalThis = ctx;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "assets", "bingo.js"), "utf8"), ctx);

const bingo = ctx.JHBingo;
assert.ok(bingo, "JHBingo should be exported");
assert.equal(bingo.QUESTION_MS, 15000);
assert.equal(bingo.SIZES.join(","), "4,6");

// Points = 10 base + up to 20 speed bonus + 50 bingo bonus.
assert.equal(bingo.pointsFor(0, false), 30);
assert.equal(bingo.pointsFor(1000, false), 29);
assert.equal(bingo.pointsFor(2000, false), 28);
assert.equal(bingo.pointsFor(15000, false), 15);
assert.equal(bingo.pointsFor(30000, false), 10);
assert.equal(bingo.pointsFor(2000, true), 78);

// Lines work for 4×4 and 6×6 boards.
const row4 = new Set([0, 1, 2, 3]);
const col4 = new Set([1, 5, 9, 13]);
const diag4 = new Set([0, 5, 10, 15]);
assert.equal(bingo.bingoLines(row4, 4), 1);
assert.equal(bingo.bingoLines(col4, 4), 1);
assert.equal(bingo.bingoLines(diag4, 4), 1);
const row6 = new Set([6, 7, 8, 9, 10, 11]);
const anti6 = new Set([5, 10, 15, 20, 25, 30]);
assert.equal(bingo.bingoLines(row6, 6), 1);
assert.equal(bingo.bingoLines(anti6, 6), 1);
assert.equal(bingo.bingoLines(new Set([0, 1, 2]), 4), 0);

// jh.html wiring: modal, size switch, timer, leaderboard, assets.
const jh = fs.readFileSync(path.join(ROOT, "src", "pages", "jh.html"), "utf8");
for (const marker of [
  'id="bingoModal"',
  'id="bingoBoard"',
  'id="bingoStart"',
  'id="bingoSizeSwitch"',
  'data-bingo-size="4"',
  'data-bingo-size="6"',
  'id="bingoTimer"',
  'id="bingoLeaderboardPanel"',
  'assets/bingo.js',
  'assets/bingo.css',
]) {
  assert.ok(jh.includes(marker), `jh.html must contain ${marker}`);
}
assert.ok(!jh.includes('id="bingoPanel"'), "the old inline Bingo panel must be gone");
assert.ok(!jh.includes("5 × 5"), "Bingo must no longer be fixed at 5×5");

// Migration + local simulator support.
const sql = fs.readFileSync(path.join(ROOT, "migration", "24_bingo_scores.sql"), "utf8");
assert.ok(sql.includes("create table if not exists public.bingo_scores"));
assert.ok(sql.includes("create or replace function public.bingo_award"));
assert.ok(sql.includes("p_elapsed_ms"));
assert.ok(sql.includes("create or replace function public.bingo_leaderboard"));
const server = fs.readFileSync(path.join(ROOT, "scripts", "local_server.mjs"), "utf8");
assert.ok(server.includes('rpcName === "bingo_award"'));
assert.ok(server.includes('rpcName === "bingo_leaderboard"'));

// Admin points menu + generic game_scores migration.
const adminHtml = fs.readFileSync(path.join(ROOT, "src", "pages", "admin.html"), "utf8");
assert.ok(adminHtml.includes('data-tab="points"'), "admin must have a Poin Game tab");
assert.ok(adminHtml.includes('id="pointsDialog"'), "admin must have a points dialog");
const adminJs = fs.readFileSync(path.join(ROOT, "src", "js", "admin.js"), "utf8");
for (const rpc of ["admin_list_game_scores", "admin_adjust_game_points", "admin_reset_game_points", "admin_reset_all_game_points"]) {
  assert.ok(adminJs.includes(rpc), `admin.js must call ${rpc}`);
}
const sql25 = fs.readFileSync(path.join(ROOT, "migration", "25_game_scores_admin.sql"), "utf8");
assert.ok(sql25.includes("create table if not exists public.game_scores"));
assert.ok(sql25.includes("create or replace function public.admin_adjust_game_points"));
assert.ok(sql25.includes("public.game_point_adjustments"));

console.log("Bingo check OK: time-based points, 4×4/6×6 lines, modal + leaderboard + admin points verified.");
