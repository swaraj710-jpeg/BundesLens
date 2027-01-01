import type { Player } from "./data";

export type PositionBucket = "DF" | "MF" | "FW" | "GK";
export type ScoutingMetric = {
  id: string;
  label: string;
  radarLabel?: string;
  fields: string[];
  group?:
    | "defending"
    | "aerial"
    | "discipline"
    | "buildup"
    | "attacking"
    | "team";
  radar?: boolean;
  similarity?: boolean;
  lowerIsBetter?: boolean;
  ratio?: boolean;
  ratioMultiplier?: number;
  precomputedRate?: boolean;
  derived?: boolean;
  defensive?: boolean;
  components?: string[];
};
export type ScoutingValue = {
  metric: ScoutingMetric;
  raw: number | null;
  rate: number | null;
  percentile: number | null;
};
export type SimilarPlayer = {
  player: Player;
  score: number;
  deltas: { label: string; delta: number }[];
};

const DEFENSE_COMPONENTS = [
  ["tackles", "Tkl"],
  ["tacklesWon", "TklW"],
  ["interceptions", "Int"],
  ["clearances", "Clr"],
  ["blocks", "Blocks"],
] as const;

const spec = (
  id: string,
  label: string,
  fields: string[],
  options: Partial<ScoutingMetric> = {},
): ScoutingMetric => ({ id, label, fields, ...options });

export function positionBucket(
  player: Pick<Player, "pos">,
): PositionBucket | null {
  const raw = String(player.pos || "").toUpperCase();
  if (/\b(GK|GOALKEEPER|KEEPER)\b/.test(raw)) return "GK";
  if (/\b(DF|D|DEFENDER|DEFENCE|DEFENSE)\b/.test(raw)) return "DF";
  if (/\b(MF|M|MIDFIELDER|MIDFIELD)\b/.test(raw)) return "MF";
  if (/\b(FW|F|FORWARD|ATTACKER|STRIKER)\b/.test(raw)) return "FW";
  return null;
}

export function playerSubRole(player: Player): string | null {
  const raw = `${player.subRole ?? ""} ${player.position ?? ""}`.toUpperCase();
  if (/\b(CB|CENTRE[- ]BACK|CENTER[- ]BACK|CENTRAL DEFENDER)\b/.test(raw))
    return "CB";
  if (/\b(FB|WB|LB|RB|LWB|RWB|FULL[- ]BACK|WING[- ]BACK)\b/.test(raw))
    return "FB/WB";
  return null;
}

function hasValue(player: Player, field: string) {
  const value = player[field as keyof Player];
  return typeof value === "number" && Number.isFinite(value);
}

export const defensiveSourceColumns = [
  { label: "Tkl", fields: ["tackles"] },
  { label: "TklW", fields: ["tacklesWon"] },
  { label: "Int", fields: ["interceptions"] },
  { label: "Clr", fields: ["clearances"] },
  { label: "Blocks", fields: ["blocks"] },
  { label: "Sh_Blocked", fields: ["shotBlocks"] },
  { label: "Pass_Blocked", fields: ["passBlocks"] },
  { label: "Recov", fields: ["recoveries", "rec"] },
  { label: "Chal_Att", fields: ["chalAttempts", "challengeAttempts"] },
  { label: "Chal_Tkl_Pct", fields: ["challengeTacklePct"] },
  { label: "Dribbled_Past", fields: ["dribbledPast"] },
  { label: "Err", fields: ["errorsLeadingToShot"] },
  { label: "Aerial_Won", fields: ["aerialWon"] },
  { label: "Aerial_Won_Pct", fields: ["aerialWinPct"] },
  { label: "Fls", fields: ["fouls"] },
  { label: "2CrdY", fields: ["secondYellowCards"] },
  { label: "PKcon", fields: ["penaltiesConceded"] },
  { label: "OG", fields: ["ownGoals"] },
  { label: "Def 3rd", fields: ["defensive3rd"] },
  { label: "Mid 3rd", fields: ["midfield3rd"] },
  { label: "Att 3rd", fields: ["attacking3rd"] },
] as const;

export function missingDefensiveSourceColumns(players: Player[]) {
  return defensiveSourceColumns.filter(
    ({ fields }) =>
      !players.some((player) => fields.some((field) => hasValue(player, field))),
  );
}

export function possessionAvailable(players: Player[]) {
  return players.some(
    (player) =>
      typeof player.teamPossShare === "number" &&
      Number.isFinite(player.teamPossShare) &&
      player.teamPossShare >= 0 &&
      player.teamPossShare <= 1,
  );
}

export function metricSpecs(
  position: PositionBucket,
  pool: Player[],
): ScoutingMetric[] {
  const inGroup = pool.filter((player) => positionBucket(player) === position);
  const available = (fields: string[]) =>
    fields.some((field) => inGroup.some((player) => hasValue(player, field)));
  const metricAvailable = (metric: ScoutingMetric) =>
    metric.ratio
      ? inGroup.some((player) =>
          metric.fields.every((field) => hasValue(player, field)),
        )
      : available(metric.fields);
  const common = (items: ScoutingMetric[]) =>
    items.filter(metricAvailable);

  if (position === "DF") {
    const hasTotalTackles = available(["tackles"]);
    const components = DEFENSE_COMPONENTS.filter(
      ([field]) =>
        available([field]) && !(hasTotalTackles && field === "tacklesWon"),
    );
    const defense: ScoutingMetric[] = [];
    if (components.length > 0)
      defense.push(
        spec(
          "defensiveActions",
          `Total defensive actions/90 (${components.map(([, label]) => label).join(" + ")})`,
          components.map(([field]) => field),
          {
            components: components.map(([field]) => field),
            group: "defending",
            defensive: true,
            radarLabel: "DefAct",
          },
        ),
      );
    const tacklingMetric = available(["tackles"])
      ? spec("tackles", "Tackles/90 (Tkl)", ["tackles"], {
          group: "defending",
          defensive: true,
          radarLabel: "Tkl",
        })
      : spec("tacklesWon", "Tackles won/90 (TklW)", ["tacklesWon"], {
          group: "defending",
          defensive: true,
          radarLabel: "TklW",
        });
    const tacklesWonTableMetric = hasTotalTackles
      ? spec("tacklesWon", "Tackles won/90 (TklW)", ["tacklesWon"], {
          group: "defending",
          radar: false,
          defensive: true,
        })
      : null;
    defense.push(
      ...common([
        tacklingMetric,
        ...(tacklesWonTableMetric ? [tacklesWonTableMetric] : []),
        spec("clearances", "Clearances/90", ["clearances"], {
          group: "defending",
          defensive: true,
          radarLabel: "Clr",
        }),
        spec(
          "challengeTacklePct",
          "Dribblers tackled %",
          ["challengeTacklePct"],
          {
            group: "defending",
            ratio: true,
            radarLabel: "Chal%",
          },
        ),
        spec("interceptions", "Interceptions/90", ["interceptions"], {
          group: "defending",
          defensive: true,
          radarLabel: "Int",
        }),
        spec("fouls", "Fouls/90 (Fls, lower better)", ["fouls"], {
          group: "discipline",
          lowerIsBetter: true,
          defensive: true,
          radarLabel: "Fls↓",
        }),
        spec("blocks", "Blocks/90", ["blocks"], {
          group: "defending",
          defensive: true,
          radarLabel: "Blk",
        }),
        spec("shotBlocks", "Shot blocks/90", ["shotBlocks"], {
          group: "defending",
          radar: false,
          defensive: true,
        }),
        spec("passBlocks", "Pass blocks/90", ["passBlocks"], {
          group: "defending",
          radar: false,
          defensive: true,
        }),
        spec("recoveries", "Ball recoveries/90", ["recoveries", "rec"], {
          group: "defending",
          defensive: true,
          radarLabel: "Rec",
        }),
        spec("aerialWon", "Aerial duels won/90", ["aerialWon"], {
          group: "aerial",
          defensive: true,
          radarLabel: "AerW",
        }),
        spec("aerialWinPct", "Aerial win %", ["aerialWinPct"], {
          group: "aerial",
          ratio: true,
          radarLabel: "Aer%",
        }),
        spec("dribbledPast", "Dribbled past/90 (lower better)", [
          "dribbledPast",
        ], {
          group: "discipline",
          lowerIsBetter: true,
          defensive: true,
          radarLabel: "Drib↓",
        }),
        spec(
          "errorsLeadingToShot",
          "Errors leading to shot/90 (lower better)",
          ["errorsLeadingToShot"],
          {
            group: "discipline",
            lowerIsBetter: true,
            defensive: true,
            radarLabel: "Err↓",
          },
        ),
        spec("yellowCards", "Yellow cards/90 (lower better)", ["yellowCards"], {
          group: "discipline",
          lowerIsBetter: true,
          defensive: true,
          radarLabel: "Yel↓",
        }),
        spec(
          "secondYellowCards",
          "Second yellow cards/90 (lower better)",
          ["secondYellowCards"],
          {
            group: "discipline",
            radar: false,
            lowerIsBetter: true,
            defensive: true,
          },
        ),
        spec("redCards", "Red cards/90 (lower better)", ["redCards"], {
          group: "discipline",
          lowerIsBetter: true,
          defensive: true,
          radarLabel: "Red↓",
        }),
        spec(
          "penaltiesConceded",
          "Penalties conceded/90 (lower better)",
          ["penaltiesConceded"],
          {
            group: "discipline",
            radar: false,
            lowerIsBetter: true,
            defensive: true,
          },
        ),
        spec("ownGoals", "Own goals/90 (lower better)", ["ownGoals"], {
          group: "discipline",
          radar: false,
          lowerIsBetter: true,
          defensive: true,
        }),
        spec("defensive3rd", "Def 3rd tackles/90", ["defensive3rd"], {
          group: "buildup",
          radar: false,
          defensive: true,
        }),
        spec("midfield3rd", "Mid 3rd tackles/90", ["midfield3rd"], {
          group: "buildup",
          radar: false,
          defensive: true,
        }),
        spec("attacking3rd", "Att 3rd tackles/90", ["attacking3rd"], {
          group: "buildup",
          radar: false,
          defensive: true,
        }),
        spec("progressivePasses", "Progressive passes/90", [
          "progressivePasses",
        ], { group: "buildup", radar: false }),
        spec("progressiveCarries", "Progressive carries/90", [
          "progressiveCarries",
        ], { group: "buildup", radar: false }),
        ...(available(["tacklesWon"]) && available(["fouls"])
          ? [
              spec("tackleFoulRatio", "TklW/Fls ratio (derived)", [
                "tacklesWon",
                "fouls",
              ], {
                group: "defending",
                ratio: true,
                ratioMultiplier: 1,
                derived: true,
                radarLabel: "TklW/Fls",
              }),
            ]
          : []),
        spec("onPitchPlusMinus90", "On-pitch +/-90 (team)", [
          "onPitchPlusMinus90",
        ], {
          group: "team",
          precomputedRate: true,
          similarity: false,
          radar: false,
          radarLabel: "+/-90 (team)",
        }),
        spec("onOff", "On-Off GD swing (team)", ["onOff"], {
          group: "team",
          precomputedRate: true,
          similarity: false,
          radar: false,
          radarLabel: "On-Off (team)",
        }),
        spec("onGA90", "onGA/90 (team)", ["onGA90"], {
          group: "team",
          precomputedRate: true,
          similarity: false,
          radar: false,
          lowerIsBetter: true,
        }),
        spec("minPct", "Min% (availability)", ["minPct"], {
          group: "team",
          ratio: true,
          similarity: false,
          radar: false,
        }),
        spec("ppm", "PPM (team)", ["ppm"], {
          group: "team",
          precomputedRate: true,
          similarity: false,
          radar: false,
        }),
        spec("goals", "Goals/90", ["g"], {
          group: "attacking",
          radar: false,
        }),
        spec("assists", "Assists/90", ["assists"], {
          group: "attacking",
          radar: false,
        }),
        spec("xg", "xG/90", ["xg"], {
          group: "attacking",
          radar: false,
        }),
        spec("xa", "xA/90", ["xa"], {
          group: "attacking",
          radar: false,
        }),
        spec("shots", "Shots/90", ["shots"], {
          group: "attacking",
          radar: false,
        }),
        spec("kp", "Key passes/90", ["kp"], {
          group: "attacking",
          radar: false,
        }),
        spec("sca", "Shot-creating actions/90", ["sca"], {
          group: "attacking",
          radar: false,
        }),
      ]),
    );
    return defense;
  }

  if (position === "MF")
    return common([
      spec("prog", "Progressive passes/90", ["prog"]),
      spec("kp", "Key passes/90", ["kp"]),
      spec("sca", "Shot-creating actions/90", ["sca"]),
      spec("assists", "Assists/90", ["assists"]),
      spec("xa", "xA/90", ["xa"]),
      spec("recoveries", "Ball recoveries/90", ["recoveries", "rec"], {
        defensive: true,
      }),
      spec("tackles", "Tackles/90", ["tackles"], { defensive: true }),
      spec("interceptions", "Interceptions/90", ["interceptions"], {
        defensive: true,
      }),
      spec("duelsWon", "Duels won/90", ["duelsWon"]),
      spec("goals", "Goals/90", ["g"]),
      spec("xg", "xG/90", ["xg"]),
    ]);

  if (position === "FW")
    return common([
      spec("goals", "Goals/90", ["g"]),
      spec("xg", "xG/90", ["xg"]),
      spec("npxg", "Non-penalty xG/90", ["npxg"]),
      spec("shots", "Shots/90", ["shots"]),
      spec("shotConversion", "Shot conversion %", ["g", "shots"], {
        ratio: true,
      }),
      spec("assists", "Assists/90", ["assists"]),
      spec("xa", "xA/90", ["xa"]),
      spec("boxTouches", "Touches in box/90", ["boxTouches"]),
    ]);

  return common([
    spec("saves", "Saves/90", ["saves"]),
    spec("savePct", "Save %", ["saves", "shotsOnTargetAgainst"], {
      ratio: true,
    }),
    spec("cleanSheets", "Clean sheets", ["cleanSheets"]),
    spec("goalsAgainst", "Goals against/90", ["goalsAgainst"], {
      lowerIsBetter: true,
    }),
  ]);
}

export const defenderSuite = [
  spec("defensiveActions", "Total defensive actions/90", [], {
    defensive: true,
  }),
  spec("clearances", "Clearances/90", ["clearances"], { defensive: true }),
  spec("tackles", "Tackles/90 (Tkl)", ["tackles"], { defensive: true }),
  spec("tacklesWon", "Tackles won/90 (TklW)", ["tacklesWon"], {
    defensive: true,
  }),
  spec(
    "challengeTacklePct",
    "Dribblers tackled %",
    ["challengeTacklePct"],
    { ratio: true },
  ),
  spec("interceptions", "Interceptions/90", ["interceptions"], {
    defensive: true,
  }),
  spec("blocks", "Blocks/90", ["blocks"], { defensive: true }),
  spec("recoveries", "Ball recoveries/90", ["recoveries", "rec"], {
    defensive: true,
  }),
  spec("dribbledPast", "Dribbled past/90 (lower better)", ["dribbledPast"], {
    lowerIsBetter: true,
    defensive: true,
  }),
  spec("errorsLeadingToShot", "Errors leading to shot/90", [
    "errorsLeadingToShot",
  ], { lowerIsBetter: true, defensive: true }),
  spec("fouls", "Fouls/90 (Fls, lower better)", ["fouls"], {
    lowerIsBetter: true,
    defensive: true,
  }),
  spec("tackleFoulRatio", "TklW/Fls ratio (derived)", [
    "tacklesWon",
    "fouls",
  ], {
    ratio: true,
    ratioMultiplier: 1,
    derived: true,
  }),
  spec("yellowCards", "Yellow cards/90 (lower better)", ["yellowCards"], {
    lowerIsBetter: true,
    defensive: true,
  }),
  spec("secondYellowCards", "Second yellow cards/90 (lower better)", [
    "secondYellowCards",
  ], { lowerIsBetter: true, defensive: true }),
  spec("aerialWon", "Aerial duels won/90", ["aerialWon"], {
    defensive: true,
  }),
  spec("aerialWinPct", "Aerial win %", ["aerialWinPct"], { ratio: true }),
  spec("shotBlocks", "Shot blocks/90", ["shotBlocks"], { defensive: true }),
  spec("passBlocks", "Pass blocks/90", ["passBlocks"], { defensive: true }),
  spec("redCards", "Red cards/90 (lower better)", ["redCards"], {
    lowerIsBetter: true,
    defensive: true,
  }),
  spec(
    "penaltiesConceded",
    "Penalties conceded/90 (lower better)",
    ["penaltiesConceded"],
    { lowerIsBetter: true, defensive: true },
  ),
  spec("ownGoals", "Own goals/90 (lower better)", ["ownGoals"], {
    lowerIsBetter: true,
    defensive: true,
  }),
  spec("defensive3rd", "Def 3rd tackles/90", ["defensive3rd"], {
    defensive: true,
  }),
  spec("midfield3rd", "Mid 3rd tackles/90", ["midfield3rd"], {
    defensive: true,
  }),
  spec("attacking3rd", "Att 3rd tackles/90", ["attacking3rd"], {
    defensive: true,
  }),
  spec("progressivePasses", "Progressive passes/90", ["progressivePasses"]),
  spec("progressiveCarries", "Progressive carries/90", ["progressiveCarries"]),
];

export function defenseFieldAvailable(
  players: Player[],
  metric: ScoutingMetric,
): boolean {
  if (metric.id === "defensiveActions")
    return players.some((player) => hasValue(player, "totalDefensiveActions")) ||
      DEFENSE_COMPONENTS.filter(([field]) =>
        players.some((player) => hasValue(player, field)),
      ).length > 0;
  if (metric.ratio)
    return players.some((player) =>
      metric.fields.every((field) => hasValue(player, field)),
    );
  return metric.fields.some((field) =>
    players.some((player) => hasValue(player, field)),
  );
}

export function metricRaw(player: Player, metric: ScoutingMetric): number | null {
  if (metric.id === "defensiveActions") {
    if (hasValue(player, "totalDefensiveActions"))
      return Number(player["totalDefensiveActions" as keyof Player]);
    const components = metric.components ?? [];
    if (
      components.length < 1 ||
      components.some((field) => !hasValue(player, field))
    )
      return null;
    return components.reduce(
      (sum, field) => sum + Number(player[field as keyof Player]),
      0,
    );
  }
  const values =
    metric.id === "recoveries"
      ? [player.recoveries ?? player.rec]
      : metric.fields.map((field) => player[field as keyof Player]);
  if (
    values.some(
      (value) => typeof value !== "number" || !Number.isFinite(value),
    )
  )
    return null;
  const numbers = values as number[];
  if (metric.ratio) {
    if (
      metric.id === "challengeTacklePct" &&
      (player.chalAttempts ?? player.challengeAttempts) === 0
    )
      return null;
    if (
      metric.id === "aerialWinPct" &&
      player.aerialWon != null &&
      player.aerialLost != null &&
      player.aerialWon + player.aerialLost === 0
    )
      return null;
    if (metric.fields.length === 1) return numbers[0];
    const denominator = numbers.at(-1)!;
    return denominator > 0
      ? (numbers[0] / denominator) * (metric.ratioMultiplier ?? 100)
      : null;
  }
  return numbers.reduce((sum, value) => sum + value, 0);
}

export function metricRate(
  player: Player,
  metric: ScoutingMetric,
  adjusted: boolean,
): number | null {
  const raw = metricRaw(player, metric);
  if (raw === null) return null;
  if (metric.precomputedRate) return raw;
  if (metric.ratio) return raw;
  if (!player.minutes || player.minutes <= 0) return null;
  let rate = (raw * 90) / player.minutes;
  if (adjusted && metric.defensive && !metric.ratio) {
    const share = player.teamPossShare;
    if (typeof share !== "number" || share < 0 || share > 1) return null;
    rate *= 2 / (1 + Math.exp(-10 * (share - 0.5)));
  }
  return rate;
}

export function percentile(
  player: Player,
  metric: ScoutingMetric,
  pool: Player[],
  adjusted: boolean,
): number | null {
  const value = metricRate(player, metric, adjusted);
  if (value === null) return null;
  const cohort = pool
    .filter((peer) => positionBucket(peer) === positionBucket(player))
    .map((peer) => metricRate(peer, metric, adjusted))
    .filter((rate): rate is number => rate !== null);
  if (!cohort.length) return null;
  const below = cohort.filter((rate) =>
    metric.lowerIsBetter ? rate > value : rate < value,
  ).length;
  const equal = cohort.filter((rate) => rate === value).length;
  return Math.min(99, Math.max(0, Math.round((100 * (below + equal / 2)) / cohort.length)));
}

function standardized(
  player: Player,
  metric: ScoutingMetric,
  pool: Player[],
  adjusted: boolean,
): number | null {
  const value = metricRate(player, metric, adjusted);
  if (value === null) return null;
  const values = pool
    .filter((peer) => positionBucket(peer) === positionBucket(player))
    .map((peer) => metricRate(peer, metric, adjusted))
    .filter((rate): rate is number => rate !== null);
  if (!values.length) return null;
  const mean = values.reduce((sum, rate) => sum + rate, 0) / values.length;
  const deviation = Math.sqrt(
    values.reduce((sum, rate) => sum + (rate - mean) ** 2, 0) / values.length,
  );
  if (!deviation) return 0;
  const direction = metric.lowerIsBetter ? -1 : 1;
  return (direction * (value - mean)) / deviation;
}

export function scoutingProfile(
  player: Player,
  pool: Player[],
  metrics: ScoutingMetric[],
  adjusted = false,
) {
  return metrics.map((metric) => ({
    metric,
    raw: metricRaw(player, metric),
    rate: metricRate(player, metric, adjusted),
    percentile: percentile(player, metric, pool, adjusted),
  }));
}

export function findSimilarPlayers(
  selected: Player,
  pool: Player[],
  metrics: ScoutingMetric[],
  method: "cosine" | "euclidean",
  exactRole: boolean,
  adjusted = false,
): SimilarPlayer[] {
  const role = playerSubRole(selected);
  const candidates = pool.filter(
    (player) =>
      player.id !== selected.id &&
      positionBucket(selected) !== null &&
      positionBucket(player) === positionBucket(selected) &&
      (!exactRole || !role || playerSubRole(player) === role),
  );
  return candidates
    .map((player) => {
      const shared = metrics.flatMap((metric) => {
        const left = standardized(selected, metric, pool, adjusted);
        const right = standardized(player, metric, pool, adjusted);
        return left === null || right === null
          ? []
          : [{ metric, left, right }];
      });
      if (shared.length < 3) return null;
      const dot = shared.reduce((sum, item) => sum + item.left * item.right, 0);
      const leftNorm = Math.sqrt(
        shared.reduce((sum, item) => sum + item.left ** 2, 0),
      );
      const rightNorm = Math.sqrt(
        shared.reduce((sum, item) => sum + item.right ** 2, 0),
      );
      const similarity =
        method === "cosine"
          ? leftNorm && rightNorm
            ? Math.max(0, Math.min(1, (dot / (leftNorm * rightNorm) + 1) / 2))
            : 0
          : 1 /
            (1 +
              Math.sqrt(
                shared.reduce(
                  (sum, item) => sum + (item.left - item.right) ** 2,
                  0,
                ) / shared.length,
              ));
      const deltas = metrics
        .flatMap((metric) => {
          const left = metricRate(selected, metric, adjusted);
          const right = metricRate(player, metric, adjusted);
          return left === null || right === null
            ? []
            : [{ label: metric.label, delta: right - left }];
        })
        .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
        .slice(0, 3);
      return { player, score: similarity * 100, deltas };
    })
    .filter((result): result is SimilarPlayer => result !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}
