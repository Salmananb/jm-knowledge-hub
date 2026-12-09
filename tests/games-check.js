const fs = require("fs");
const path = require("path");

const projectDir = path.join(__dirname, "..");
const rosterPath = path.join(projectDir, "assets", "games", "participants.local.json");
if (!fs.existsSync(rosterPath)) {
  console.log("SKIP: private participant photos and roster are local-only.");
  process.exit(0);
}
const participants = JSON.parse(fs.readFileSync(rosterPath, "utf8"));

if (!Array.isArray(participants) || participants.length < 25) {
  throw new Error("The Bingo roster must contain at least 25 participants.");
}

const ids = new Set();
for (const participant of participants) {
  if (!/^Jet\d+$/.test(participant.id) || ids.has(participant.id)) {
    throw new Error(`Invalid or duplicate participant ID: ${participant.id}`);
  }
  ids.add(participant.id);

  const firstNames = participant.name.split(/\s+/).slice(0, 2).join(" ");
  if (participant.answer !== `${participant.id}_${firstNames}`) {
    throw new Error(`Unexpected answer format for ${participant.id}: ${participant.answer}`);
  }

  if (path.basename(participant.storagePath) !== participant.storagePath) {
    throw new Error(`Photo path must be a filename: ${participant.storagePath}`);
  }
  const imagePath = path.join(projectDir, "assets", "games", "participants", participant.storagePath);
  if (!fs.existsSync(imagePath)) {
    throw new Error(`Missing participant photo: ${participant.storagePath}`);
  }
}

const grace = participants.find((participant) => participant.name === "Grace Mutiara Nauli");
if (!grace || grace.answer !== "Jet00251_Grace Mutiara") {
  throw new Error("Grace Mutiara Nauli must use the requested answer format.");
}

console.log(`OK: ${participants.length} participant photos and answer labels verified.`);
