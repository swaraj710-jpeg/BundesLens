import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const csvPath = path.join(
  root,
  "uploads",
  "bundesliga_defensive_2025_26.csv",
);
const jsonPath = path.join(root, "public", "data", "2025.json");
const fields = [
  ["TklW", "tacklesWon"],
  ["Int", "interceptions"],
  ["Fls", "fouls"],
  ["Fld", "foulsDrawn"],
  ["Crs", "crosses"],
  ["CrdY", "yellowCards"],
  ["CrdR", "redCards"],
  ["2CrdY", "secondYellowCards"],
  ["OG", "ownGoals"],
  ["+/-90", "onPitchPlusMinus90"],
  ["On-Off", "onOff"],
];
const squadAliases = new Map([
  ["eintracht frankfurt", "ein frankfurt"],
  ["koln", "fc koln"],
  ["hamburger sv", "hamburg"],
  ["gladbach", "m gladbach"],
  ["mainz 05", "mainz"],
]);

function normalize(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function key(name, squad) {
  const normalizedSquad = normalize(squad);
  return `${normalize(name)}\u0000${squadAliases.get(normalizedSquad) ?? normalizedSquad}`;
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        value += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
    } else if (char === '"' && value.length === 0) {
      quoted = true;
    } else if (char === ",") {
      row.push(value);
      value = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i += 1;
      row.push(value);
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }
  if (quoted) throw new Error("CSV ended inside a quoted field.");
  if (value.length > 0 || row.length > 0) {
    row.push(value);
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

const csvText = readFileSync(csvPath, "utf8").replace(/^\uFEFF/, "");
const [headers, ...records] = parseCsv(csvText);
if (!headers) throw new Error("The defensive CSV is empty.");
const column = new Map(headers.map((header, index) => [header, index]));
for (const required of ["Player", "Squad", ...fields.map(([name]) => name)]) {
  if (!column.has(required))
    throw new Error(`The defensive CSV is missing column "${required}".`);
}

const data = JSON.parse(readFileSync(jsonPath, "utf8"));
const players = new Map();
for (const player of data.players ?? []) {
  const playerKey = key(player.name, player.club);
  if (players.has(playerKey))
    throw new Error(`Duplicate player-team row in JSON: ${player.name} (${player.club}).`);
  players.set(playerKey, player);
}

const seen = new Set();
const updates = [];
for (const record of records) {
  const name = record[column.get("Player")];
  const squad = record[column.get("Squad")];
  const playerKey = key(name, squad);
  if (seen.has(playerKey))
    throw new Error(`Duplicate player-team row in CSV: ${name} (${squad}).`);
  seen.add(playerKey);
  const player = players.get(playerKey);
  if (!player)
    throw new Error(`No 2025/26 player match for ${name} (${squad}); JSON left unchanged.`);

  const update = {};
  for (const [source, target] of fields) {
    const raw = record[column.get(source)]?.trim() ?? "";
    if (!raw) continue;
    const value = Number(raw);
    if (!Number.isFinite(value))
      throw new Error(`Invalid ${source} value for ${name} (${squad}): ${raw}`);
    if (player[target] !== value) update[target] = value;
  }
  if (Object.keys(update).length) updates.push({ player, update });
}

for (const { player, update } of updates) Object.assign(player, update);
writeFileSync(jsonPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
console.log(
  `Merged ${fields.length} defensive fields into ${records.length} existing player-team rows; added no players.`,
);
