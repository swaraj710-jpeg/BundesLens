import type { Research } from "./forecast";
export type Match = {
  h: string;
  a: string;
  hg: number;
  ag: number;
  md: number;
  date: string;
  hs?: number | null;
  as?: number | null;
  hst?: number | null;
  ast?: number | null;
  hx?: number | null;
  ax?: number | null;
  hxp?: number;
  axp?: number;
  hpp?: number;
  app?: number;
  hnp?: number;
  anp?: number;
  scorers?: [string, string, number][];
};
export type Player = {
  id: string;
  name: string;
  club: string;
  pos: string;
  minutes: number;
  subRole?: string;
  position?: string;
  teamPossShare?: number | null;
  minPct?: number | null;
  ppm?: number | null;
  onGA90?: number | null;
  onPitchPlusMinus90?: number | null;
  onOff?: number | null;
  g?: number | null;
  xg?: number | null;
  xa?: number | null;
  shots?: number | null;
  kp?: number | null;
  npxg?: number | null;
  assists?: number | null;
  prog?: number | null;
  sca?: number | null;
  rec?: number | null;
  recoveries?: number | null;
  clearances?: number | null;
  tackles?: number | null;
  tacklesWon?: number | null;
  chalAttempts?: number | null;
  challengeAttempts?: number | null;
  challengeTacklePct?: number | null;
  interceptions?: number | null;
  blocks?: number | null;
  shotBlocks?: number | null;
  passBlocks?: number | null;
  aerialWon?: number | null;
  aerialLost?: number | null;
  aerialWinPct?: number | null;
  defensive3rd?: number | null;
  midfield3rd?: number | null;
  attacking3rd?: number | null;
  progressivePasses?: number | null;
  progressiveCarries?: number | null;
  dribbledPast?: number | null;
  errorsLeadingToShot?: number | null;
  fouls?: number | null;
  yellowCards?: number | null;
  redCards?: number | null;
  secondYellowCards?: number | null;
  penaltiesConceded?: number | null;
  ownGoals?: number | null;
  foulsDrawn?: number | null;
  crosses?: number | null;
  totalDefensiveActions?: number | null;
  duelsWon?: number | null;
  saves?: number | null;
  shotsOnTargetAgainst?: number | null;
  cleanSheets?: number | null;
  goalsAgainst?: number | null;
  boxTouches?: number | null;
};
export type Club = { id: string; name: string; short: string; logo: string };
export type ScheduledFixture = {
  h: string;
  a: string;
  date: string;
  md: number;
  status: "scheduled";
};
export type Stump = {
  f: number;
  t: number;
  l: number;
  r: number;
  mean: number;
};
export type Model = {
  home: Stump[];
  away: Stump[];
  base: number;
  rho: number;
  temp: number;
  samples: number;
  metrics: number[];
};
export type Season = {
  year: string;
  status?: "in_progress" | "completed";
  lastUpdated?: string;
  clubs: Club[];
  matches: Match[];
  fixtures?: ScheduledFixture[];
  history: Match[];
  players: Player[];
  playerSource: string;
  research: Research;
  updated: string;
  prevAvg: number;
  xgSource: string;
  availability?: {
    xg?: boolean;
    ppda?: boolean;
    players?: boolean;
    playerMetrics?: boolean;
    defensiveMetrics?: boolean;
    possession?: boolean;
  };
  defensiveAvailability?: Record<string, boolean>;
  sources?: Record<string, string>;
  researchSourceYear?: string;
};
export type Row = Club & {
  mp: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  gd: number;
  pts: number;
  xg: number;
  xga: number;
  xpts: number;
  diff: number;
  form: string[];
  pos: number;
  shots: number;
  sot: number;
  cs: number;
  trajectory: number[];
};
export const ranges = [
  [1, 34],
  [1, 10],
  [11, 22],
  [23, 34],
];
export const rangeNames = [
  "Full season",
  "Opening phase",
  "Mid-season",
  "Run-in",
];
export const seasonLabel = (y: string) => `${y}/${String(+y + 1).slice(-2)}`;
export const f = (n: number, d = 1) => n.toFixed(d);
export const signed = (n: number, d = 1) =>
  `${n > 0 ? "+" : ""}${n.toFixed(d)}`;
export function matrix(h: number, a: number, c = 0.08) {
  const out: { h: number; a: number; p: number }[] = [];
  const pois = (l: number, n: number) => (Math.exp(-l) * l ** n) / fact(n);
  const shared = Math.max(0, Math.min(h * 0.4, a * 0.4, c));
  let sum = 0;
  for (let i = 0; i <= 12; i++)
    for (let j = 0; j <= 12; j++) {
      let p = 0;
      for (let k = 0; k <= Math.min(i, j); k++)
        p +=
          pois(h - shared, i - k) * pois(a - shared, j - k) * pois(shared, k);
      out.push({ h: i, a: j, p });
      sum += p;
    }
  out.forEach((o) => (o.p /= sum));
  return out;
}
const factorial = [1];
for (let i = 1; i <= 16; i++) factorial.push(factorial[i - 1] * i);
function fact(n: number) {
  return factorial[n];
}
const xpCache = new Map<string, number[]>();
function expected(h: number, a: number) {
  const k = h + ":" + a;
  if (xpCache.has(k)) return xpCache.get(k)!;
  const m = matrix(h, a, 0);
  let home = 0,
    away = 0;
  for (const s of m) {
    home += s.p * (s.h > s.a ? 3 : s.h === s.a ? 1 : 0);
    away += s.p * (s.a > s.h ? 3 : s.a === s.h ? 1 : 0);
  }
  const v = [home, away];
  xpCache.set(k, v);
  return v;
}
export function standings(
  clubs: Club[],
  matches: Match[],
  venue = "all",
): Row[] {
  const rows: Row[] = clubs.map((c) => ({
    ...c,
    mp: 0,
    w: 0,
    d: 0,
    l: 0,
    gf: 0,
    ga: 0,
    gd: 0,
    pts: 0,
    xg: 0,
    xga: 0,
    xpts: 0,
    diff: 0,
    form: [],
    pos: 0,
    shots: 0,
    sot: 0,
    cs: 0,
    trajectory: [],
  }));
  const map = Object.fromEntries(rows.map((r) => [r.id, r]));
  for (const m of matches) {
    const hasXg = Number.isFinite(m.hx) && Number.isFinite(m.ax);
    const xp =
      m.hxp != null && m.axp != null
        ? [m.hxp, m.axp]
        : hasXg
          ? expected(m.hx!, m.ax!)
          : [0, 0];
    for (const home of [true, false]) {
      if ((venue === "home" && !home) || (venue === "away" && home)) continue;
      const r = map[home ? m.h : m.a];
      if (!r) continue;
      const [g, a] = home ? [m.hg, m.ag] : [m.ag, m.hg];
      r.mp++;
      r.gf += g;
      r.ga += a;
      r.gd = r.gf - r.ga;
      r.cs += +(a === 0);
      if (hasXg) {
        r.xg += home ? m.hx! : m.ax!;
        r.xga += home ? m.ax! : m.hx!;
      }
      r.xpts += xp[home ? 0 : 1];
      r.shots += (home ? m.hs : m.as) ?? 0;
      r.sot += (home ? m.hst : m.ast) ?? 0;
      if (g > a) r.w++;
      else if (g === a) r.d++;
      else r.l++;
      r.pts = r.w * 3 + r.d;
      r.form.push(g > a ? "W" : g < a ? "L" : "D");
      r.diff = r.pts - r.xpts;
      r.trajectory.push(r.pts);
    }
  }
  return rows
    .sort(
      (a, b) =>
        b.pts - a.pts ||
        b.gd - a.gd ||
        b.gf - a.gf ||
        a.name.localeCompare(b.name),
    )
    .map((r, i) => ({ ...r, pos: i + 1, form: r.form.slice(-5) }));
}
export function csv(
  name: string,
  rows: (string | number)[][],
  meta: Record<string, string | number>,
) {
  const contents = [
    ["BundesLens", "Report metadata"],
    ["Exported at (UTC)", new Date().toISOString()],
    ...Object.entries(meta),
    [],
    ...rows,
  ];
  const field = (v: string | number) => {
    const s = String(v);
    const safe =
      typeof v === "string" &&
      /^\s*[=+@-]/.test(s) &&
      !Number.isFinite(Number(s))
        ? "'" + s
        : s;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const b = new Blob(
    ["\uFEFF" + contents.map((r) => r.map(field).join(",")).join("\r\n")],
    { type: "text/csv;charset=utf-8;" },
  );
  const u = URL.createObjectURL(b),
    a = document.createElement("a");
  a.href = u;
  a.download = name + ".csv";
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 1500);
}
export function pointsForm(form: string[]) {
  return (
    form.reduce((s, v) => s + (v === "W" ? 3 : v === "D" ? 1 : 0), 0) /
    (form.length || 1)
  );
}
export const definitions: Record<string, string> = {
  xG: "Expected goals: the estimated scoring value of chances created.",
  xGA: "Expected goals against: the estimated value of chances conceded.",
  xPts: "Expected points derived from the match goal-probability distribution.",
  "xPts Δ": "Actual points minus model-expected points.",
  xA: "Expected assists: the expected goals value of shots created by a pass.",
  PPDA: "Passes allowed per defensive action; lower values indicate more intense pressing.",
  RPS: "Ranked probability score: cumulative error across the three ordered outcomes.",
  "Log-Loss": "Mean negative log probability assigned to the observed outcome.",
  GD: "Goals scored minus goals conceded.",
  Form: "Last five matches, ordered from oldest to newest.",
  Pts: "Three points for a win and one for a draw.",
  MP: "Matches played in the selected matchday range.",
  "Brier score":
    "Sum of squared errors across the three outcome probabilities, averaged over fixtures; lower is better.",
  "Non-penalty xG / shot":
    "Expected goals excluding penalties, divided by the club’s total shots in this window.",
  "Goals / shot":
    "Goals scored divided by total shots in the selected matchdays.",
  "Shots on target": "Percentage of attempts that were on target.",
  "95% CI":
    "The middle 95% of estimated probabilities from the matchday-block bootstrap refits.",
  "λ Home": "Mean home goals under the calibrated scoreline distribution.",
  "λ Away": "Mean away goals under the calibrated scoreline distribution.",
  "Goals/90": "Goals scored per 90 minutes played.",
  "xG/90": "Expected scoring output per 90 minutes played.",
  "xA/90": "Expected assists per 90 minutes played.",
  "Progressive passes/90":
    "Observed progressive passes per 90 minutes. Missing source values are not estimated.",
  "Shot creation/90":
    "Observed shot-creating actions per 90 minutes. Missing source values are not estimated.",
  "Recoveries/90":
    "Observed ball recoveries per 90 minutes. Missing source values are not estimated.",
};
