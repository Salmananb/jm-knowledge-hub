import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = path.dirname(scriptDir);
const photoDir = path.join(projectDir, "assets", "games", "participants");
const outputPath = path.join(projectDir, "assets", "games", "participants.json");
const filenamePattern = /^(Jet\d+)_([^.]*)\.(jpe?g|png|webp)$/i;

const files = fs.readdirSync(photoDir, { withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => entry.name)
  .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

const participants = files.map((filename) => {
  const match = filename.match(filenamePattern);
  if (!match || !match[2].trim()) {
    throw new Error(`Unsupported participant photo filename: ${filename}`);
  }

  const [, id, rawName] = match;
  const name = rawName.trim().replace(/\s+/g, " ");
  const firstNames = name.split(" ").slice(0, 2).join(" ");

  return {
    id,
    name,
    answer: `${id}_${firstNames}`,
    image: `assets/games/participants/${filename}`,
  };
});

if (participants.length < 25) {
  throw new Error(`Bingo needs at least 25 participant photos; found ${participants.length}.`);
}

if (new Set(participants.map((participant) => participant.id)).size !== participants.length) {
  throw new Error("Participant photo filenames must have unique Jet IDs.");
}

fs.writeFileSync(outputPath, `${JSON.stringify(participants, null, 2)}\n`, "utf8");
console.log(`Wrote ${participants.length} participants to ${path.relative(projectDir, outputPath)}.`);
