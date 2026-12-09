import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.dirname(scriptDir);
const photoDir = path.join(projectDir, "assets", "games", "participants");
const rosterPath = path.join(projectDir, "assets", "games", "participants.local.json");
const bucket = "jetro-participant-photos";
const supabaseUrl = process.env.SUPABASE_URL?.trim();
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!supabaseUrl || !serviceKey) {
  throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the local environment.");
}

if (!fs.existsSync(rosterPath)) {
  throw new Error("Local roster manifest not found. Run node scripts/build_game_roster.mjs first.");
}

const projectUrl = new URL(supabaseUrl);
if (projectUrl.protocol !== "https:" && projectUrl.hostname !== "localhost") {
  throw new Error("SUPABASE_URL must use HTTPS (localhost is allowed for development).");
}

const participants = JSON.parse(fs.readFileSync(rosterPath, "utf8"));
if (!Array.isArray(participants) || participants.length < 25) {
  throw new Error("The generated roster must contain at least 25 participants.");
}

const ids = new Set();
const rosterRows = participants.map((participant) => {
  const { id, name, answer, storagePath } = participant;
  if (!/^Jet\d+$/.test(id) || ids.has(id) || typeof name !== "string" ||
      typeof answer !== "string" || typeof storagePath !== "string" ||
      path.basename(storagePath) !== storagePath ||
      !storagePath.startsWith(`${id}_`) ||
      !/^Jet\d+_.+\.(jpe?g|png|webp)$/i.test(storagePath)) {
    throw new Error(`Invalid roster entry for ${id || "unknown participant"}.`);
  }
  ids.add(id);

  const firstNames = name.trim().replace(/\s+/g, " ").split(" ").slice(0, 2).join(" ");
  if (answer !== `${id}_${firstNames}`) {
    throw new Error(`Unexpected answer label for ${id}.`);
  }

  return {
    jet_id: id,
    full_name: name,
    answer_label: answer,
    photo_path: storagePath,
  };
});

function contentType(filename) {
  const extension = path.extname(filename).toLowerCase();
  if (extension === ".jpg" || extension === ".jpeg") return "image/jpeg";
  if (extension === ".png") return "image/png";
  if (extension === ".webp") return "image/webp";
  throw new Error(`Unsupported photo format: ${filename}`);
}

async function uploadPhoto(participant) {
  const localPath = path.join(photoDir, participant.photo_path);
  if (!fs.existsSync(localPath)) {
    throw new Error(`Missing local photo for ${participant.jet_id}: ${participant.photo_path}`);
  }

  const response = await fetch(
    `${projectUrl.origin}/storage/v1/object/${bucket}/${encodeURIComponent(participant.photo_path)}`,
    {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": contentType(participant.photo_path),
        "x-upsert": "true",
      },
      body: fs.readFileSync(localPath),
    },
  );

  if (!response.ok) {
    const details = await response.text();
    throw new Error(`Upload failed for ${participant.jet_id} (${response.status}): ${details}`);
  }
}

for (let index = 0; index < rosterRows.length; index += 1) {
  const participant = rosterRows[index];
  await uploadPhoto(participant);
  console.log(`Uploaded ${index + 1}/${rosterRows.length}: ${participant.jet_id}`);
}

const rosterResponse = await fetch(
  `${projectUrl.origin}/rest/v1/jetro_game_participants?on_conflict=jet_id`,
  {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal",
    },
    body: JSON.stringify(rosterRows),
  },
);

if (!rosterResponse.ok) {
  const details = await rosterResponse.text();
  throw new Error(`Roster upload failed (${rosterResponse.status}): ${details}`);
}

console.log(`Uploaded ${rosterRows.length} roster records to the private bucket.`);
