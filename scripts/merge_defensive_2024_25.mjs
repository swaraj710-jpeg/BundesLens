import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const csvPath = path.join(root, "uploads", "bundesliga_defensive_2024_25.csv");
const jsonPath = path.join(root, "public", "data", "2024.json");
const outputPath = `${jsonPath}.tmp`;
const requiredColumns = [
  "Player",
  "Squad",
  "Tkl",
  "TklW",
  "Chal_Tkl_Pct",
  "Chal_Att",
  "Int",
  "Clr",
  "Sh_Blocked",
  "Pass_Blocked",
  "Dribbled_Past",
  "Err",
  "Recov",
  "Fls",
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

function playerKey(name, squad) {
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

function numeric(record, columns, name, context) {
  const raw = record[columns.get(name)]?.trim() ?? "";
  if (!raw) return null;
  const value = Number(raw);
  if (!Number.isFinite(value))
    throw new Error(`Invalid ${name} value for ${context}: ${raw}`);
  return value;
}

const csvText = readFileSync(csvPath, "utf8").replace(/^\uFEFF/, "");
const [headers, ...records] = parseCsv(csvText);
if (!headers) throw new Error("The defensive CSV is empty.");
const columns = new Map(headers.map((header, index) => [header, index]));
for (const name of requiredColumns) {
  if (!columns.has(name))
    throw new Error(`The defensive CSV is missing column "${name}".`);
}

const data = JSON.parse(readFileSync(jsonPath, "utf8"));
const players = new Map();
for (const player of data.players ?? []) {
  const key = playerKey(player.name, player.club);
  if (players.has(key))
    throw new Error(`Duplicate player-team row in JSON: ${player.name} (${player.club}).`);
  players.set(key, player);
}

const seen = new Set();
const updates = [];
for (const record of records) {
  const name = record[columns.get("Player")];
  const squad = record[columns.get("Squad")];
  const key = playerKey(name, squad);
  if (seen.has(key))
    throw new Error(`Duplicate player-team row in CSV: ${name} (${squad}).`);
  seen.add(key);
  const player = players.get(key);
  if (!player)
    throw new Error(`No 2024/25 player match for ${name} (${squad}); JSON left unchanged.`);

  const context = `${name} (${squad})`;
  const tackles = numeric(record, columns, "Tkl", context);
  const tacklesWon = numeric(record, columns, "TklW", context);
  const attempts = numeric(record, columns, "Chal_Att", context);
  const challengePct =
    attempts === null || attempts === 0
      ? null
      : numeric(record, columns, "Chal_Tkl_Pct", context);
  const interceptions = numeric(record, columns, "Int", context);
  const clearances = numeric(record, columns, "Clr", context);
  const shotsBlocked = numeric(record, columns, "Sh_Blocked", context);
  const passesBlocked = numeric(record, columns, "Pass_Blocked", context);
  const blocks =
    shotsBlocked === null || passesBlocked === null
      ? null
      : shotsBlocked + passesBlocked;
  const totalDefensiveActions =
    tackles === null ||
    interceptions === null ||
    clearances === null ||
    blocks === null
      ? null
      : tackles + interceptions + clearances + blocks;

  updates.push({
    player,
    values: {
      tackles,
      tacklesWon,
      challengeAttempts: attempts,
      challengeTacklePct: challengePct,
      interceptions,
      clearances,
      shotsBlocked,
      passesBlocked,
      blocks,
      dribbledPast: numeric(record, columns, "Dribbled_Past", context),
      errorsLeadingToShot: numeric(record, columns, "Err", context),
      recoveries: numeric(record, columns, "Recov", context),
      fouls: numeric(record, columns, "Fls", context),
      totalDefensiveActions,
    },
  });
}

for (const { player, values } of updates) Object.assign(player, values);
writeFileSync(outputPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
renameSync(outputPath, jsonPath);
console.log(
  `Merged defensive data into ${updates.length} existing player-team rows; added no players or missing values.`,
);
