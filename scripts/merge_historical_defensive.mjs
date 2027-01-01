import fs from "node:fs";
import path from "node:path";
import { TextDecoder } from "node:util";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const seasonArg = args.find((arg) => arg.startsWith("--season="));
if (args.length > 1 || (args.length === 1 && !seasonArg))
  throw new Error("Usage: node scripts/merge_historical_defensive.mjs [--season=YEAR]");
const selectedYear = seasonArg?.slice("--season=".length);
const seasons = [
  { year: "2021", label: "2021/22", csv: "bundesliga_defensive_2021_22.csv" },
  { year: "2022", label: "2022/23", csv: "bundesliga_defensive_2022_23.csv" },
  { year: "2023", label: "2023/24", csv: "bundesliga_defensive_2023_24.csv" },
  { year: "2025", label: "2025/26", csv: "bundesliga_defensive_2025_26.csv" },
];
if (seasonArg && !seasons.some((season) => season.year === selectedYear))
  throw new Error(`Unsupported season "${selectedYear}".`);

const fields = [
  {
    target: "tackles",
    aliases: ["Tkl", "Tackles_Tkl", "Tackles", "Total Tackles", "totalTackles"],
  },
  {
    target: "tacklesWon",
    aliases: [
      "TklW",
      "TklWon",
      "Tackles_TklW",
      "Tackles Won",
      "TacklesWon",
      "totalTacklesWon",
    ],
  },
  {
    target: "chalAttempts",
    aliases: [
      "Chal_Att",
      "TklDriAtt",
      "Challenges_Att",
      "Challenge Attempts",
      "challengeAttempts",
    ],
  },
  {
    target: "challengeTacklePct",
    aliases: [
      "Chal_Tkl_Pct",
      "TklDri%",
      "Challenges_Tkl%",
      "TklDri_Pct",
      "Dribblers Tackled %",
      "Challenge Tackle %",
    ],
    percentage: true,
    attempts: "chalAttempts",
  },
  {
    target: "interceptions",
    aliases: ["Int", "Interceptions_Int", "Interceptions", "totalInterceptions"],
  },
  {
    target: "clearances",
    aliases: ["Clr", "Clearances_Clr", "Clearances", "totalClearances"],
  },
  { target: "blocks", aliases: ["Blocks", "Blocks_Blocks", "totalBlocks"] },
  {
    target: "shotBlocks",
    aliases: [
      "Sh_Blocked",
      "BlkSh",
      "Blocks_BlocksSh",
      "BlockedShots",
      "shotsBlocked",
    ],
  },
  {
    target: "passBlocks",
    aliases: [
      "Pass_Blocked",
      "BlkPass",
      "Blocks_BlocksPass",
      "BlockedPasses",
      "passesBlocked",
    ],
  },
  {
    target: "recoveries",
    aliases: [
      "Recov",
      "Performance_Recov",
      "Recoveries",
      "Ball Recoveries",
      "ballRecoveries",
    ],
  },
  {
    target: "aerialWon",
    aliases: [
      "Aerial_Won",
      "AerWon",
      "Aerial Duels_Won",
      "aerialDuelsWon",
    ],
  },
  {
    target: "aerialWinPct",
    aliases: [
      "Aerial_Won_Pct",
      "AerWon%",
      "Aerial Duels_Won%",
      "Aerial Win %",
      "aerialDuelsWonPct",
      "aerialDuelsWonPercentage",
    ],
    percentage: true,
    attempts: "aerial",
  },
  {
    target: "aerialLost",
    aliases: [
      "Aerial_Lost",
      "AerLost",
      "Aerial Duels_Lost",
      "aerialDuelsLost",
    ],
  },
  {
    target: "dribbledPast",
    aliases: [
      "Dribbled_Past",
      "TklDriPast",
      "Take-Ons_TklPast",
      "Dribbled Past",
      "dribbledPast",
    ],
  },
  {
    target: "errorsLeadingToShot",
    aliases: [
      "Err",
      "Performance_Err",
      "Errors",
      "errorsLeadToShot",
      "errorsLeadingToShot",
    ],
  },
  { target: "fouls", aliases: ["Fls", "Performance_Fls", "Fouls", "fouls"] },
  {
    target: "yellowCards",
    aliases: ["CrdY", "Performance_CrdY", "Yellow Cards"],
  },
  { target: "redCards", aliases: ["CrdR", "Performance_CrdR", "Red Cards"] },
  {
    target: "secondYellowCards",
    aliases: ["2CrdY", "Performance_2CrdY", "secondYellowCards"],
  },
  {
    target: "penaltiesConceded",
    aliases: ["PKcon", "Performance_PKcon", "penaltyConceded"],
  },
  { target: "ownGoals", aliases: ["OG", "Performance_OG", "ownGoals"] },
  {
    target: "defensive3rd",
    aliases: [
      "Def 3rd",
      "TklDef3rd",
      "Tackles_Def 3rd",
      "tacklesDefensiveThird",
    ],
  },
  {
    target: "midfield3rd",
    aliases: [
      "Mid 3rd",
      "TklMid3rd",
      "Tackles_Mid 3rd",
      "tacklesMidfieldThird",
    ],
  },
  {
    target: "attacking3rd",
    aliases: [
      "Att 3rd",
      "TklAtt3rd",
      "Tackles_Att 3rd",
      "tacklesAttackingThird",
    ],
  },
  {
    target: "progressivePasses",
    aliases: ["PrgP", "PasProg", "Progression_PrgP"],
  },
  {
    target: "progressiveCarries",
    aliases: ["PrgC", "CarProg", "Progression_PrgC"],
  },
  {
    target: "onPitchPlusMinus90",
    aliases: ["+/-90", "OnPitch+/-90", "On-Pitch +/-90"],
    precomputed: true,
  },
  {
    target: "onOff",
    aliases: ["On-Off", "OnOff", "On-Off GD"],
    precomputed: true,
  },
  {
    target: "onGA90",
    aliases: ["onGA/90", "OnGA90", "OnGA_per90"],
    precomputed: true,
  },
  { target: "minPct", aliases: ["Min%", "Minutes%"], percentage: true },
  { target: "ppm", aliases: ["PPM", "Points Per Match"], precomputed: true },
];
const playerAliases = new Map([
  ["bote baku", "ridle baku"],
  ["konstantinos stafylidis", "kostas stafylidis"],
  ["eric junior dina ebimbe", "junior dina ebimbe"],
  ["felix uduokhai", "ohis felix uduokhai"],
  ["joshua vagnoman", "josha vagnoman"],
  ["dayotchanculle upamecano", "dayot upamecano"],
  ["philipp mwene", "phillipp mwene"],
  ["merveille papela", "matondo merveille papela"],
  ["william pacho", "willian pacho"],
  ["paul jackel", "paul jaeckel"],
]);

function normalizeHeader(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9%]+/g, "");
}

function normalizeName(value) {
  return String(value ?? "")
    .replace(/&amp;/gi, "&")
    .replace(/&#0?39;|&apos;/gi, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeSquad(value) {
  let squad = normalizeName(value).replace(
    /^(?:(?:1\s+)?fc|sc|tsg|vfb|vfl|spvgg|dsc|1\s+fsv)\s+/,
    "",
  );
  const canonical = new Map([
    ["eintracht frankfurt", "frankfurt"],
    ["eint frankfurt", "frankfurt"],
    ["ein frankfurt", "frankfurt"],
    ["borussia monchengladbach", "gladbach"],
    ["m gladbach", "gladbach"],
    ["gladbach", "gladbach"],
    ["borussia dortmund", "dortmund"],
    ["dortmund", "dortmund"],
    ["bayern munchen", "bayern"],
    ["bayern munich", "bayern"],
    ["bayern", "bayern"],
    ["bayer leverkusen", "leverkusen"],
    ["leverkusen", "leverkusen"],
    ["mainz 05", "mainz"],
    ["mainz", "mainz"],
    ["arminia", "bielefeld"],
    ["arminia bielefeld", "bielefeld"],
    ["bielefeld", "bielefeld"],
    ["fc koln", "koln"],
    ["koln", "koln"],
    ["cologne", "koln"],
    ["hamburger sv", "hamburg"],
    ["hamburg", "hamburg"],
    ["rb leipzig", "leipzig"],
    ["leipzig", "leipzig"],
    ["1899 hoffenheim", "hoffenheim"],
    ["hoffenheim", "hoffenheim"],
    ["greuther furth", "greuther furth"],
    ["furth", "greuther furth"],
    ["darmstadt 98", "darmstadt"],
    ["darmstadt", "darmstadt"],
    ["wolfsburg", "wolfsburg"],
    ["freiburg", "freiburg"],
    ["stuttgart", "stuttgart"],
    ["union berlin", "union berlin"],
    ["werder bremen", "werder bremen"],
    ["bochum", "bochum"],
    ["schalke 04", "schalke 04"],
    ["hertha bsc", "hertha"],
    ["hertha", "hertha"],
    ["augsburg", "augsburg"],
  ]);
  return canonical.get(squad) ?? squad;
}

function key(name, squad) {
  const normalizedName = normalizeName(name);
  return `${playerAliases.get(normalizedName) ?? normalizedName}|${normalizeSquad(squad)}`;
}

function parseCsv(text, delimiter) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;
  const input = text.replace(/^\uFEFF/, "");

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        value += char;
      }
    } else if (char === '"' && value.length === 0) {
      quoted = true;
    } else if (char === delimiter) {
      row.push(value);
      value = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[index + 1] === "\n") index += 1;
      row.push(value);
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      value = "";
    } else {
      value += char;
    }
  }
  if (quoted) throw new Error("CSV ended inside a quoted field.");
  if (value !== "" || row.length) {
    row.push(value);
    if (row.some((cell) => cell !== "")) rows.push(row);
  }
  return rows;
}

function readCsv(filePath) {
  const bytes = fs.readFileSync(filePath);
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = bytes.toString("latin1");
  }
  const firstLine = text.split(/\r?\n/, 1)[0];
  const delimiter =
    (firstLine.match(/;/g) ?? []).length >
    (firstLine.match(/,/g) ?? []).length
      ? ";"
      : ",";
  return { rows: parseCsv(text, delimiter), delimiter };
}

function numeric(value, context) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const number = Number(raw);
  if (!Number.isFinite(number))
    throw new Error(`Invalid numeric value for ${context}: ${raw}`);
  return number;
}

function resolveColumn(indexes, field) {
  const aliases = field.aliases.map(normalizeHeader);
  for (const alias of aliases) {
    const column = indexes.get(alias);
    if (column !== undefined) return column;
  }
  for (const [header, column] of indexes) {
    const unitStripped = header.replace(/per90minutes|per90/g, "");
    const variants = [
      header,
      header.replace(/90$/, ""),
      unitStripped,
      header.replace(/^(?:performance|progression|per90minutes|per90)/, ""),
      header.replace(/(?:per90minutes|per90)$/, ""),
      unitStripped.replace(/^(?:performance|progression|per90minutes|per90)/, ""),
    ];
    if (variants.some((variant) => aliases.includes(variant))) return column;
  }
  return undefined;
}

function bestRow(rows, indexes, minuteColumn) {
  const score = (row) => {
    const minutes =
      minuteColumn === undefined
        ? -1
        : numeric(row[minuteColumn], "minutes") ?? -1;
    const populated = fields.reduce((count, field) => {
      const column = resolveColumn(indexes, field);
      return count + (column !== undefined && row[column]?.trim() ? 1 : 0);
    }, 0);
    return [minutes, populated, row.join("\u0000")];
  };
  return rows.reduce((best, candidate) => {
    const next = score(candidate);
    const current = score(best);
    if (
      next[0] > current[0] ||
      (next[0] === current[0] && next[1] > current[1]) ||
      (next[0] === current[0] &&
        next[1] === current[1] &&
        next[2] < current[2])
    )
      return candidate;
    return best;
  });
}

function parseSource(filePath) {
  const { rows, delimiter } = readCsv(filePath);
  const [headerRow, ...records] = rows;
  if (!headerRow) throw new Error(`${filePath} is empty.`);
  const indexes = new Map(
    headerRow.map((header, index) => [normalizeHeader(header), index]),
  );
  const playerColumn =
    indexes.get("player") ??
    indexes.get("name") ??
    indexes.get("playername");
  const squadColumn =
    indexes.get("squad") ??
    indexes.get("team") ??
    indexes.get("teamname") ??
    indexes.get("club");
  const minuteColumn =
    indexes.get("min") ??
    indexes.get("playingtimemin") ??
    indexes.get("minutes") ??
    indexes.get("minutesplayed");
  if (playerColumn === undefined || squadColumn === undefined)
    throw new Error(
      `${filePath} must contain Player/Name and Squad/Team/Club columns.`,
    );

  const groups = new Map();
  for (const record of records) {
    if (
      normalizeHeader(record[playerColumn]) === "player" ||
      (minuteColumn !== undefined &&
        normalizeHeader(record[minuteColumn]) === "min")
    )
      continue;
    const rowKey = key(record[playerColumn], record[squadColumn]);
    if (!rowKey.startsWith("|")) {
      const group = groups.get(rowKey) ?? [];
      group.push(record);
      groups.set(rowKey, group);
    }
  }
  const byKey = new Map(
    [...groups].map(([rowKey, group]) => [
      rowKey,
      bestRow(group, indexes, minuteColumn),
    ]),
  );
  const legacyPer90 =
    delimiter === ";" &&
    indexes.has("90s") &&
    (indexes.has("tkldri") || indexes.has("tkldriatt"));
  return { headers: headerRow, indexes, byKey, minuteColumn, legacyPer90 };
}

function per90Column(header, legacyPer90) {
  return (
    /(?:per\s*90|\/\s*90|_per90|per90)/i.test(header) || legacyPer90
  );
}

function sourceValue(
  record,
  source,
  field,
  legacyPer90,
  context,
  fallbackMinutes,
) {
  const column = resolveColumn(source.indexes, field);
  if (column === undefined) return null;
  const value = numeric(record[column], `${field.target} for ${context}`);
  if (value === null) return null;
  if (field.percentage) {
    if (value < 0 || value > 100)
      throw new Error(
        `${field.target} must be in [0, 100] for ${context}; received ${value}.`,
      );
    return value;
  }
  const unitHeader = source.headers[column] ?? "";
  if (!field.precomputed && per90Column(unitHeader, legacyPer90)) {
    const minutes =
      (source.minuteColumn === undefined
        ? null
        : numeric(
            record[source.minuteColumn],
            `minutes for ${context}`,
          )) ?? fallbackMinutes;
    return typeof minutes === "number" && Number.isFinite(minutes)
      ? Math.round((value * minutes) / 90)
      : null;
  }
  return value;
}

function cleanNonFinite(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map(cleanNonFinite);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([name, nested]) => [
        name,
        cleanNonFinite(nested),
      ]),
    );
  return value;
}

function writeAtomic(filePath, data, original) {
  const output = JSON.stringify(data, null, original.includes("\n") ? 2 : 0);
  const temporary = `${filePath}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(
      temporary,
      `${output}${original.endsWith("\n") ? "\n" : ""}`,
      "utf8",
    );
    fs.renameSync(temporary, filePath);
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
}

const summary = [
  ["Season", "DF matched / unmatched", "Active CSV columns", "Pending columns"],
];
for (const season of seasons.filter(
  (candidate) => !selectedYear || candidate.year === selectedYear,
)) {
  const csvPath = path.join(root, "uploads", season.csv);
  const jsonPath = path.join(root, "public", "data", `${season.year}.json`);
  if (!fs.existsSync(csvPath)) {
    console.log(`${season.label}: CSV missing (${season.csv}).`);
    continue;
  }
  const original = fs.readFileSync(jsonPath, "utf8");
  const data = JSON.parse(original);
  if (!Array.isArray(data.players))
    throw new Error(`${jsonPath} has no players array.`);
  const duplicatePlayers = new Set();
  for (const player of data.players) {
    const playerKey = key(player.name, player.club);
    if (duplicatePlayers.has(playerKey))
      throw new Error(
        `Duplicate JSON player-team row in ${season.label}: ${player.name} (${player.club}).`,
      );
    duplicatePlayers.add(playerKey);
  }
  const defenders = data.players.filter((player) =>
    /\bDF\b/i.test(String(player.pos ?? "")),
  );
  const source = parseSource(csvPath);
  const matchedRecords = defenders.flatMap((player) => {
    const record = source.byKey.get(key(player.name, player.club));
    return record ? [{ player, record }] : [];
  });
  let changed = false;
  for (const { player, record } of matchedRecords) {
    const context = `${player.name} (${player.club})`;
    const sourceValues = new Map();
    for (const field of fields) {
      if (field.target === "aerialLost") continue;
      sourceValues.set(
        field.target,
        sourceValue(
          record,
          source,
          field,
          source.legacyPer90,
          context,
          player.minutes,
        ),
      );
    }
    const aerialLost = sourceValue(
      record,
      source,
      fields.find((candidate) => candidate.target === "aerialLost"),
      source.legacyPer90,
      context,
      player.minutes,
    );
    const attemptValue = (field) => {
      if (field !== "aerial") return sourceValues.get(field);
      const won = sourceValues.get("aerialWon");
      return won === null || aerialLost === null ? null : won + aerialLost;
    };
    for (const field of fields) {
      if (field.target === "aerialLost") {
        const value = sourceValue(
          record,
          source,
          field,
          source.legacyPer90,
          context,
          player.minutes,
        );
        if (value !== null && player[field.target] !== value) {
          player[field.target] = value;
          changed = true;
        }
        continue;
      }
      let value = sourceValues.get(field.target);
      if (field.percentage && field.attempts && attemptValue(field.attempts) === 0)
        value = null;
      if (value !== null && value !== undefined && player[field.target] !== value) {
        player[field.target] = value;
        changed = true;
      } else if (
        value === null &&
        field.percentage &&
        player[field.target] !== null &&
        field.attempts &&
        attemptValue(field.attempts) === 0
      ) {
        player[field.target] = null;
        changed = true;
      }
    }
  }
  if (changed) writeAtomic(jsonPath, cleanNonFinite(data), original);

  const active = fields
    .filter((field) => resolveColumn(source.indexes, field) !== undefined)
    .map((field) => field.aliases[0]);
  summary.push([
    season.label,
    `${matchedRecords.length} / ${defenders.length - matchedRecords.length}`,
    active.join(", ") || "none",
    fields
      .filter((field) => resolveColumn(source.indexes, field) === undefined)
      .map((field) => field.aliases[0])
      .join(", ") || "none",
  ]);
  console.log(
    `${season.label}: matched ${matchedRecords.length}/${defenders.length} defenders${source.legacyPer90 ? " (per-90 counts converted to season totals)" : ""}${changed ? "; updated JSON atomically" : "; JSON unchanged"}.`,
  );
}

console.log(
  summary.map((row) => `| ${row.join(" | ")} |`).join("\n"),
);
