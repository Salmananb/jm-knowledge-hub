#!/usr/bin/env node
/*
 * Dependency-free integrity check for the Angkatan archive.
 * Run with: node tests/angkatan-check.js
 */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const dataPath = path.join(root, "assets", "angkatan-data.js");
const dataSource = fs.readFileSync(dataPath, "utf8");
const context = { window: {} };
vm.createContext(context);
vm.runInContext(dataSource, context);
const data = context.window.JETRO_ANGKATAN_DATA;

assert(data, "window.JETRO_ANGKATAN_DATA is missing");
assert.strictEqual(data.schemaVersion, 2, "schemaVersion should be 2");
assert(Array.isArray(data.cohorts) && data.cohorts.length === 1, "only the verified 2026-b2 cohort should be exposed");
assert.strictEqual(data.cohorts[0].id, "2026-b2", "the only visible cohort must be 2026-b2");

const cohort = data.cohorts.find((item) => item.id === "2026-b2");
assert(cohort, "2026-b2 cohort is missing");
assert.strictEqual(cohort.year, 2026, "2026-b2 year should be 2026");
assert.strictEqual(cohort.batch, 2, "2026-b2 batch should be 2");
assert.strictEqual(cohort.members.length, 87, "2026-b2 should have 87 members");
assert.strictEqual(cohort.divisions.length, 9, "2026-b2 should have 9 divisions");

const memberIds = new Set(cohort.members.map((member) => member.id));
assert.strictEqual(memberIds.size, cohort.members.length, "member ids must be unique");
const divisionIds = new Set(cohort.divisions.map((division) => division.id));
assert.strictEqual(divisionIds.size, cohort.divisions.length, "division ids must be unique");

assert.strictEqual(cohort.members.find((member) => member.id === cohort.leadership.ketuaId)?.name, "Rafi Kamil Arief", "ketua is incorrect");
const wakilNames = cohort.leadership.wakilIds.map((id) => cohort.members.find((member) => member.id === id)?.name);
assert.strictEqual(wakilNames[0], "Muhammad Rizqi Arya Pradana", "first wakil ketua is incorrect");
assert.strictEqual(wakilNames[1], "Sekar Wulan Oktavia", "second wakil ketua is incorrect");

let linked = 0;
cohort.divisions.forEach((division) => {
  division.memberIds.forEach((id) => {
    const member = cohort.members.find((item) => item.id === id);
    assert(member, `division ${division.id} references missing member ${id}`);
    assert.strictEqual(member.divisionId, division.id, `${id} is linked to the wrong division`);
    linked += 1;
  });
});
assert.strictEqual(linked, cohort.members.length, "every member should belong to exactly one division");

const roadsters = new Set();
cohort.members.forEach((member) => {
  assert(member.name, `member ${member.id} has no name`);
  assert.strictEqual(member.displayName, member.name, `member ${member.id} must use the full name everywhere`);
  assert(/^JET\d{5}$/.test(member.idJetro), `member ${member.id} has an invalid Roadster number`);
  assert(!roadsters.has(member.idJetro), `duplicate Roadster number ${member.idJetro}`);
  roadsters.add(member.idJetro);
  assert(member.photoPath, `member ${member.id} has no photoPath`);
  assert(member.thumbPath, `member ${member.id} has no thumbPath`);
  assert(member.photoPath.startsWith("2026-b2/photos/"), `unexpected photoPath for ${member.id}`);
  assert(member.thumbPath.startsWith("2026-b2/thumbs/"), `unexpected thumbPath for ${member.id}`);
  assert(!/^data:image/i.test(member.photoPath), `member ${member.id} embeds an image in JSON`);
  assert.strictEqual(new Set(cohort.members.map((item) => item.photoPath)).size, cohort.members.length, "photo paths must be unique");
});

assert(!fs.existsSync(path.join(root, "assets", "angkatan")), "local member photos must not be committed to Git");
assert(fs.existsSync(path.join(root, "assets", "angkatan.js")), "angkatan renderer is missing");
assert(fs.existsSync(path.join(root, "assets", "angkatan-editor.js")), "angkatan editor is missing");

const storageMigration = fs.readFileSync(path.join(root, "migration", "20_angkatan_storage.sql"), "utf8");
assert(storageMigration.includes("jetro-angkatan"), "storage bucket migration is missing the bucket");
assert(storageMigration.includes("storage.objects"), "storage bucket migration has no object policies");
const stateMigration = fs.readFileSync(path.join(root, "migration", "21_angkatan_state.sql"), "utf8");
assert(stateMigration.includes("public.angkatan_state"), "angkatan state migration is missing the table");
assert(stateMigration.includes("is_hub_editor"), "angkatan state migration has no editor policy");

console.log("Angkatan data OK");
console.log(`Cohort: ${cohort.name} ${cohort.year} · ${cohort.members.length} members · ${cohort.divisions.length} divisions`);
console.log("Photos: Supabase Storage paths only (no blobs in Git)");
