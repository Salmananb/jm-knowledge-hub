// End-to-end verification of the local simulation server & runtime env safeguards.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { createLocalServer } from "../scripts/local_server.mjs";
import { LOCAL_PASSWORD } from "../scripts/local_fixtures.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(__dirname);

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log("ok  ", name);
  passed++;
}

async function api(base, p, opts = {}, token = "") {
  const headers = { apikey: "local-dev-anon-key", ...(opts.headers || {}) };
  if (opts.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;
  const res = await fetch(base + p, { ...opts, headers });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch {}
  return { status: res.status, ok: res.ok, json, text };
}

async function login(base, email, password = LOCAL_PASSWORD) {
  const r = await api(base, "/auth/v1/token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  assert.equal(r.status, 200, `Login failed for ${email}: ${r.text}`);
  return r.json.access_token;
}

const tmpDb = path.join(os.tmpdir(), `jmhub-local-test-${Date.now()}.json`);
const { server, store } = createLocalServer({ dbPath: tmpDb, root: ROOT });

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

try {
  await test("serves static index.html, jh.html, admin.html, env-config.js", async () => {
    for (const p of ["/index.html", "/jh.html", "/admin.html", "/env-config.js"]) {
      const r = await fetch(base + p);
      assert.equal(r.status, 200, `${p} should return 200`);
    }
  });

  await test("pending and rejected users are blocked from hub_state and quiz RPCs", async () => {
    const pendingTok = await login(base, "pending@local.test");
    const rejectedTok = await login(base, "rejected@local.test");
    assert.equal((await api(base, "/rest/v1/hub_state?id=eq.main", {}, pendingTok)).status, 403);
    assert.equal((await api(base, "/rest/v1/hub_state?id=eq.main", {}, rejectedTok)).status, 403);
    assert.equal(
      (await api(base, "/rest/v1/rpc/get_quiz_questions", { method: "POST", body: "{}" }, pendingTok)).status,
      403
    );
  });

  await test("viewer can read hub_state and complete quiz + certificate flow, but cannot write or access admin", async () => {
    const tok = await login(base, "viewer@local.test");
    const hub = await api(base, "/rest/v1/hub_state?id=eq.main&select=data,updated_at", {}, tok);
    assert.equal(hub.status, 200);
    assert.ok(hub.json[0].data.sessions.length >= 3);

    // Viewer cannot write hub_state or list users
    assert.equal(
      (await api(base, "/rest/v1/hub_state?on_conflict=id", { method: "POST", body: JSON.stringify([{ id: "main", data: hub.json[0].data }]) }, tok)).status,
      403
    );
    assert.equal((await api(base, "/rest/v1/rpc/admin_list_users", { method: "POST", body: "{}" }, tok)).status, 403);

    // Viewer can take quiz and get certificate
    const qs = await api(base, "/rest/v1/rpc/get_quiz_questions", { method: "POST", body: JSON.stringify({ p_session_id: "s-day1-pengenalan" }) }, tok);
    assert.equal(qs.status, 200);
    assert.ok(qs.json.length >= 2);

    const check = await api(base, "/rest/v1/rpc/check_quiz_answer", {
      method: "POST",
      body: JSON.stringify({ p_question_id: qs.json[0].question_id, p_answer: "PPJT (Perjanjian Pengusahaan Jalan Tol)" }),
    }, tok);
    assert.equal(check.status, 200);
    assert.equal(check.json.is_correct, true);

    const answers = qs.json.map((q) => ({
      question_id: q.question_id,
      selected_answer: q.question_id === "q-local-1" ? "PPJT (Perjanjian Pengusahaan Jalan Tol)" : "BPJT (Badan Pengatur Jalan Tol)",
    }));
    const saved = await api(base, "/rest/v1/rpc/save_quiz_attempt", {
      method: "POST",
      body: JSON.stringify({ p_jet_number: "JET-9999", p_password: "secret", p_session_id: "s-day1-pengenalan", p_answers: answers }),
    }, tok);
    assert.equal(saved.status, 200);
    assert.equal(saved.json.score_percent, 100);

    const cert = await api(base, "/rest/v1/rpc/issue_quiz_certificate", {
      method: "POST",
      body: JSON.stringify({
        p_jet_number: "JET-9999",
        p_password: "secret",
        p_session_id: "s-day1-pengenalan",
        p_full_name: "Dewi Viewer",
        p_employee_number: "NK-2026-9999",
        p_bidang: "Bisnis",
      }),
    }, tok);
    assert.equal(cert.status, 200);
    assert.ok(cert.json.verify_code);

    // Public verification works without token and masks NK
    const verified = await api(base, "/rest/v1/rpc/verify_quiz_certificate", {
      method: "POST",
      body: JSON.stringify({ p_code: cert.json.verify_code }),
    });
    assert.equal(verified.status, 200);
    assert.equal(verified.json.valid, true);
    assert.ok(verified.json.employee_number_masked.includes("****"));
  });

  await test("maintainer can edit quiz bank and hub_state, but cannot call admin RPCs", async () => {
    const tok = await login(base, "maintainer@local.test");
    const saveQ = await api(base, "/rest/v1/rpc/save_quiz_question", {
      method: "POST",
      body: JSON.stringify({
        p_id: null,
        p_session_id: "s-day1-pengenalan",
        p_question: "Pertanyaan uji lokal untuk maintainer?",
        p_correct_answer: "Benar",
        p_distractors: ["Salah 1", "Salah 2", "Salah 3"],
        p_explanation: "Penjelasan uji",
        p_source_ref: "Local Test",
        p_active: true,
      }),
    }, tok);
    assert.equal(saveQ.status, 200);
    assert.equal((await api(base, "/rest/v1/rpc/admin_list_users", { method: "POST", body: "{}" }, tok)).status, 403);
  });

  await test("admin & owner role boundaries + signup approval + app flags", async () => {
    const signup = await api(base, "/auth/v1/signup", {
      method: "POST",
      body: JSON.stringify({ email: "newbie@local.test", password: "password123", data: { full_name: "Newbie Local" } }),
    });
    assert.equal(signup.status, 200);
    const newUid = signup.json.user.id;

    const adminTok = await login(base, "admin@local.test");
    const dashboard = await api(base, "/rest/v1/rpc/admin_get_dashboard", { method: "POST", body: "{}" }, adminTok);
    assert.equal(dashboard.status, 200);
    assert.ok(dashboard.json.users.total >= 6, "dashboard must include user totals");
    assert.equal(dashboard.json.daily.length, 14, "dashboard must include a 14-day visit series");
    assert.equal(dashboard.json.signups.length, 14, "dashboard must include a 14-day signup series");
    assert.ok(Array.isArray(dashboard.json.devices), "dashboard must include device breakdown");
    const viewerTok = await login(base, "viewer@local.test");
    assert.equal((await api(base, "/rest/v1/rpc/admin_get_dashboard", { method: "POST", body: "{}" }, viewerTok)).status, 403);
    // Admin can approve newbie
    const approve = await api(base, "/rest/v1/rpc/admin_update_user", {
      method: "POST",
      body: JSON.stringify({ p_user_id: newUid, p_status: "approved", p_role: "maintainer", p_active: true }),
    }, adminTok);
    assert.equal(approve.status, 200);
    assert.equal(approve.json.status, "approved");

    // Admin CANNOT promote to admin or edit owner
    const promoteFail = await api(base, "/rest/v1/rpc/admin_update_user", {
      method: "POST",
      body: JSON.stringify({ p_user_id: newUid, p_role: "admin" }),
    }, adminTok);
    assert.equal(promoteFail.status, 403);

    // Owner CAN promote to admin
    const ownerTok = await login(base, "owner@local.test");
    const promoteOk = await api(base, "/rest/v1/rpc/admin_update_user", {
      method: "POST",
      body: JSON.stringify({ p_user_id: newUid, p_role: "admin" }),
    }, ownerTok);
    assert.equal(promoteOk.status, 200);
    assert.equal(promoteOk.json.role, "admin");
  });

  await test("bingo points are tied to the logged-in member and time", async () => {
    const ownerTok = await login(base, "owner@local.test");
    const first = await api(base, "/rest/v1/rpc/bingo_award", {
      method: "POST",
      body: JSON.stringify({ p_correct: 1, p_elapsed_ms: 2000, p_bingo: false }),
    }, ownerTok);
    assert.equal(first.status, 200);
    assert.equal(first.json.awarded, 28, "2s answer = 10 base + 18 speed");

    const second = await api(base, "/rest/v1/rpc/bingo_award", {
      method: "POST",
      body: JSON.stringify({ p_correct: 1, p_elapsed_ms: 1000, p_bingo: true, p_finish: true }),
    }, ownerTok);
    assert.equal(second.status, 200);
    assert.equal(second.json.awarded, 79, "1s + bingo = 10 + 19 + 50");

    const board = await api(base, "/rest/v1/rpc/bingo_leaderboard", {
      method: "POST",
      body: JSON.stringify({ p_limit: 10 }),
    }, ownerTok);
    assert.equal(board.status, 200);
    assert.equal(board.json.me.points, 107);
    assert.equal(board.json.me.correct, 2);
    assert.equal(board.json.me.bingos, 1);
    assert.equal(board.json.rows[0].points, 107);

    const viewerTok = await login(base, "viewer@local.test");
    const viewerBoard = await api(base, "/rest/v1/rpc/bingo_leaderboard", {
      method: "POST",
      body: JSON.stringify({ p_limit: 10 }),
    }, viewerTok);
    assert.equal(viewerBoard.status, 200);
    assert.equal(viewerBoard.json.me.points, 0);

    const anon = await api(base, "/rest/v1/rpc/bingo_award", {
      method: "POST",
      body: JSON.stringify({ p_correct: 1, p_elapsed_ms: 1000 }),
    });
    assert.equal(anon.status, 403);
  });

  await test("admin can add, reset, and reset-all game points", async () => {
    const ownerTok = await login(base, "owner@local.test");
    const list = await api(base, "/rest/v1/rpc/admin_list_game_scores", {
      method: "POST",
      body: JSON.stringify({ p_game_key: "bingo_perkenalan" }),
    }, ownerTok);
    assert.equal(list.status, 200);
    assert.ok(Array.isArray(list.json) && list.json.length >= 6, "admin list must include every profile");
    const target = list.json.find((row) => row.email === "viewer@local.test");
    assert.ok(target, "viewer must be present in the game score list");

    const add = await api(base, "/rest/v1/rpc/admin_adjust_game_points", {
      method: "POST",
      body: JSON.stringify({ p_user_id: target.user_id, p_game_key: "bingo_perkenalan", p_delta: 250000, p_reason: "test bonus" }),
    }, ownerTok);
    assert.equal(add.status, 200);
    assert.equal(add.json.points, 250000);
    assert.equal(add.json.before, 0);

    const big = await api(base, "/rest/v1/rpc/admin_adjust_game_points", {
      method: "POST",
      body: JSON.stringify({ p_user_id: target.user_id, p_game_key: "bingo_perkenalan", p_delta: 1000000000, p_reason: "big bonus" }),
    }, ownerTok);
    assert.equal(big.status, 200);
    assert.equal(big.json.points, 1000250000, "amounts above the old 100k cap must work");

    const reset = await api(base, "/rest/v1/rpc/admin_reset_game_points", {
      method: "POST",
      body: JSON.stringify({ p_user_id: target.user_id, p_game_key: "bingo_perkenalan" }),
    }, ownerTok);
    assert.equal(reset.status, 200);
    assert.equal(reset.json.points, 0);
    assert.equal(reset.json.before, 1000250000);

    const resetAll = await api(base, "/rest/v1/rpc/admin_reset_all_game_points", {
      method: "POST",
      body: JSON.stringify({ p_game_key: "bingo_perkenalan" }),
    }, ownerTok);
    assert.equal(resetAll.status, 200);
    assert.ok(resetAll.json.reset >= 1);

    const viewerTok = await login(base, "viewer@local.test");
    assert.equal((await api(base, "/rest/v1/rpc/admin_adjust_game_points", {
      method: "POST",
      body: JSON.stringify({ p_user_id: target.user_id, p_game_key: "bingo_perkenalan", p_delta: 1 }),
    }, viewerTok)).status, 403);
  });

  await test("app.js runtime safeguards block cross-environment URLs and external calls in local mode", async () => {
    const el = () => ({
      innerHTML: "", textContent: "", value: "", dataset: {}, style: {},
      classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
      setAttribute() {}, removeAttribute() {}, addEventListener() {}, appendChild() {}, remove() {}, focus() {}, querySelector: () => null,
    });
    const storeMock = () => ({ getItem: () => null, setItem() {}, removeItem() {} });
    const ctx = {
      KNOWLEDGE_DATA: { meta: { env: "local", supabase: { url: "http://127.0.0.1:4173", key: "local-dev-anon-key" } }, categories: [], sessions: [], paths: [], glossary: [], cheatsheets: [], sources: [] },
      URL, URLSearchParams, location: { hash: "", origin: "http://127.0.0.1:4173", pathname: "/index.html" },
      localStorage: storeMock(), sessionStorage: storeMock(),
      document: { querySelector: () => el(), querySelectorAll: () => [], getElementById: () => null, createElement: el, addEventListener() {}, body: el(), documentElement: el() },
      addEventListener() {}, scrollTo() {}, scrollY: 0, innerHeight: 800, innerWidth: 1200,
      setTimeout() {}, clearTimeout() {}, setInterval() {}, requestAnimationFrame() {},
      IntersectionObserver: class { observe() {} disconnect() {} },
      fetch() { throw new Error("network should not be called in local helper check"); },
    };
    ctx.window = ctx;
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, "app.js"), "utf8"), ctx);

    // Local mode rejects production URL
    ctx.JMHub.state.data.meta.env = "local";
    ctx.JMHub.state.remote.cfg = { url: "https://prod.supabase.co", key: "sb_publishable_x" };
    assert.throws(() => ctx.JMHub.validateRuntimeEnv(), /LOCAL/);

    // Production mode rejects local URL
    ctx.JMHub.state.data.meta.env = "production";
    ctx.JMHub.state.remote.cfg = { url: "http://127.0.0.1:4173", key: "local-dev-anon-key" };
    assert.throws(() => ctx.JMHub.validateRuntimeEnv(), /PRODUCTION/);

    // Local publicIP returns 127.0.0.1 without fetch
    ctx.JMHub.state.data.meta.env = "local";
    ctx.JMHub.state.remote.cfg = { url: "http://127.0.0.1:4173", key: "local-dev-anon-key" };
    const ip = await ctx.JMHub.publicIP();
    assert.equal(ip, "127.0.0.1");
  });

  await test("store.reset() restores clean initial fixtures", async () => {
    const resetDb = store.reset();
    assert.equal(resetDb.users.length, 6);
    assert.equal(resetDb.quiz_questions.length, 4);
  });

  console.log(`\nLocal server & runtime safeguards: ${passed} passed.`);
} finally {
  server.close();
  if (fs.existsSync(tmpDb)) fs.unlinkSync(tmpDb);
}
