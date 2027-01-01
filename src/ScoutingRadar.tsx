import { useEffect, useMemo, useRef, useState } from "react";
import type { ChartConfiguration } from "chart.js";
import { Canvas } from "./ui";
import { f, type Club, type Player } from "./data";
import {
  findSimilarPlayers,
  playerSubRole,
  positionBucket,
  type ScoutingMetric,
  type ScoutingValue,
} from "./scoutingMetrics";

export type ScoutingProfile = {
  player: Player;
  values: ScoutingValue[];
};

function normalizeSearch(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function getClubName(player: Player, clubs: Club[]) {
  return clubs.find((club) => club.id === player.club)?.name ?? player.club;
}

export function PlayerCombobox({
  label,
  value,
  players,
  clubs,
  onChange,
}: {
  label: string;
  value: string;
  players: Player[];
  clubs: Club[];
  onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = players.find((player) => player.id === value);
  const filtered = useMemo(() => {
    const needle = normalizeSearch(query.trim());
    if (!needle) return players;
    return players.filter(
      (player) =>
        normalizeSearch(player.name).includes(needle) ||
        normalizeSearch(getClubName(player, clubs)).includes(needle),
    );
  }, [players, clubs, query]);
  const listId = `player-options-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  const choose = (player: Player) => {
    onChange(player.id);
    setQuery("");
    setOpen(false);
  };

  return (
    <div ref={rootRef} style={{ position: "relative", minWidth: 0 }}>
      <label
        htmlFor={`${listId}-input`}
        style={{ display: "block", marginBottom: 5 }}
      >
        {label}
      </label>
      <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
        <input
          ref={inputRef}
          id={`${listId}-input`}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={
            open && filtered[activeIndex] ? `${listId}-${activeIndex}` : undefined
          }
          value={open ? query : selected?.name ?? ""}
          placeholder="Search player or club"
          onFocus={() => {
            setQuery("");
            setActiveIndex(0);
            setOpen(true);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((index) =>
                Math.min(index + 1, Math.max(0, filtered.length - 1)),
              );
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              setActiveIndex((index) => Math.max(0, index - 1));
            } else if (event.key === "Enter" && open && filtered[activeIndex]) {
              event.preventDefault();
              choose(filtered[activeIndex]);
            } else if (event.key === "Escape") {
              setOpen(false);
              setQuery("");
            }
          }}
          style={{ minWidth: 0, flex: 1 }}
        />
        {query && (
          <button
            type="button"
            className="button"
            aria-label={`Clear ${label} search`}
            title="Clear search"
            onClick={() => {
              setQuery("");
              setActiveIndex(0);
              setOpen(true);
              inputRef.current?.focus();
            }}
          >
            ×
          </button>
        )}
      </div>
      {open && (
        <div
          id={listId}
          role="listbox"
          style={{
            position: "absolute",
            zIndex: 30,
            top: "100%",
            left: 0,
            right: 0,
            maxHeight: 260,
            overflowY: "auto",
            border: "1px solid var(--line)",
            borderRadius: 5,
            background: "var(--card)",
          }}
        >
          {filtered.map((player, index) => (
            <button
              id={`${listId}-${index}`}
              key={player.id}
              type="button"
              role="option"
              aria-selected={player.id === value}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => choose(player)}
              style={{
                display: "block",
                width: "100%",
                padding: "7px 9px",
                border: 0,
                textAlign: "left",
                color: "var(--text)",
                background: index === activeIndex ? "var(--card2)" : "var(--card)",
              }}
            >
              <span style={{ display: "block" }}>{player.name}</span>
              <small style={{ display: "block", color: "var(--muted)" }}>
                {getClubName(player, clubs)} · {playerSubRole(player) ?? positionBucket(player)} ·{" "}
                {player.minutes.toLocaleString("en-US")} min
              </small>
            </button>
          ))}
          {filtered.length === 0 && (
            <div style={{ padding: 9, color: "var(--muted)" }}>
              No players found in this position group.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ScoutingRadar({
  profiles,
  pool,
  clubs,
  metrics,
  season,
  adjusted,
  possession,
  onOverlay,
}: {
  profiles: ScoutingProfile[];
  pool: Player[];
  clubs: Club[];
  metrics: ScoutingMetric[];
  season: string;
  adjusted: boolean;
  possession: boolean;
  onOverlay: (id: string) => void;
}) {
  const [method, setMethod] = useState<"cosine" | "euclidean">("cosine");
  const [exactRole, setExactRole] = useState(false);
  const primary = profiles[0]?.player;
  const radarProfiles = profiles.map((profile) => ({
    ...profile,
    values: profile.values.filter((value) => value.metric.radar !== false),
  }));
  const radarMetrics = metrics.filter((metric) => metric.radar !== false);
  const similarityMetrics = useMemo(
    () =>
      metrics.filter(
        (metric) =>
          metric.radar !== false && metric.similarity !== false,
      ),
    [metrics],
  );
  const hasSubRoles = pool.some((player) => playerSubRole(player) !== null);
  const matches = useMemo(
    () =>
      primary
        ? findSimilarPlayers(
            primary,
            pool,
            similarityMetrics,
            method,
            exactRole && hasSubRoles,
            adjusted,
          )
        : [],
    [primary, pool, similarityMetrics, method, exactRole, hasSubRoles, adjusted],
  );
  const labels = radarMetrics.map(
    (metric) => metric.radarLabel ?? metric.label,
  );
  const fullLabels = radarMetrics.map((metric) => metric.label);
  const buildUpMetrics =
    profiles[0]?.values
      .filter((value) => value.metric.group === "buildup")
      .map((value) => value.metric.label) ?? [];
  const config: ChartConfiguration = {
      type: "radar",
      data: {
        labels,
        datasets: radarProfiles.map(({ player, values }, i) => ({
          label: player.name,
          data: values.map((value) => value.percentile),
          fill: true,
          backgroundColor: i ? "#06B6D428" : "#D2051533",
          borderColor: i ? "#06B6D4" : "#D20515",
          pointBackgroundColor: i ? "#06B6D4" : "#D20515",
          pointBorderColor: i ? "#06B6D4" : "#D20515",
          borderWidth: 2,
          pointRadius: 3,
          pointHoverRadius: 5,
          pointHitRadius: 10,
        })),
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 8, right: 3, bottom: 8, left: 3 } },
        interaction: { mode: "index", axis: "xy", intersect: false },
        plugins: {
          tooltip: {
            callbacks: {
              title: (items) => fullLabels[items[0].dataIndex],
              label: (ctx) => {
                const { player, values } = radarProfiles[ctx.datasetIndex];
                const metric = values[ctx.dataIndex];
                if (metric.rate === null || metric.percentile === null)
                  return `${player.name}: data pending`;
                if (metric.metric.ratio) {
                  if (metric.metric.ratioMultiplier === 1) {
                    return `${player.name}: ${f(metric.rate, 2)} · P${metric.percentile}`;
                  }
                  return `${player.name}: ${f(metric.rate, 2)}% · P${metric.percentile}`;
                }
                if (metric.metric.precomputedRate)
                  return `${player.name}: ${f(metric.rate, 2)} · P${metric.percentile}`;
                return `${player.name}: ${f(metric.rate, 2)} /90 · P${metric.percentile}`;
              },
            },
          },
        },
        scales: {
          r: {
            type: "radialLinear",
            min: 0,
            max: 100,
            beginAtZero: true,
            ticks: {
              stepSize: 20,
              display: true,
              showLabelBackdrop: false,
              color: "#91a0b2",
              font: { size: 8 },
              callback: (v) => (Number(v) === 0 ? "" : v),
            },
            grid: { color: "rgba(148,163,184,.25)", lineWidth: 1 },
            angleLines: { color: "rgba(148,163,184,.22)" },
            pointLabels: {
              display: true,
              color: "#91a0b2",
              font: { size: 8 },
              padding: 3,
            },
          },
        },
      },
    };

  if (!primary) return null;
  return (
    <>
      {labels.length >= 3 ? (
        <Canvas
          config={config}
          label={`${positionBucket(primary)}-only percentile radar for ${profiles.map((profile) => profile.player.name).join(" and ")}. Per-90 rates and percentiles are shown in the adjacent metric table.`}
          height={260}
        />
      ) : (
        <div className="scouting-radar-empty" role="status">
          <strong>
            {labels.length} radar-eligible defensive metrics observed
            {buildUpMetrics.length > 0 &&
              ` (+ ${buildUpMetrics.length} clean-buildup metrics)`}{" "}
            — need ≥ 3 to draw radar
          </strong>
          <span>
            {season}
          </span>
          <small>
            <b>Radar-eligible:</b>{" "}
            {fullLabels.length ? fullLabels.join(" · ") : "None observed"}
          </small>
          {buildUpMetrics.length > 0 && (
            <small>
              <b>Clean Buildup:</b> {buildUpMetrics.join(" · ")}
            </small>
          )}
        </div>
      )}
      <div className="panel similarity-finder">
        <div className="panel-head">
          <div>
            <h2>Position-locked player similarity</h2>
            <p>
              {positionBucket(primary)} only · requires at least 3 shared,
              observed metrics
            </p>
          </div>
          <label>
            Similarity
            <select
              aria-label="Similarity method"
              value={method}
              onChange={(event) =>
                setMethod(event.target.value as "cosine" | "euclidean")
              }
            >
              <option value="cosine">Cosine</option>
              <option value="euclidean">Normalized Euclidean</option>
            </select>
          </label>
        </div>
        <div className="between">
          {hasSubRoles ? (
            <button
              className="button"
              type="button"
              aria-pressed={exactRole}
              onClick={() => setExactRole((value) => !value)}
            >
              {exactRole ? "Exact Sub-Role" : "Full Group"}
            </button>
          ) : (
            <span className="chart-note">No CB/FB/WB tags in this dataset.</span>
          )}
          {possession ? (
            <span className="chart-note">
              Similarity uses {adjusted ? "PAdj /90" : "raw /90"} metrics.
            </span>
          ) : (
            <span
              className="chart-note"
              title="Possession-adjusted defensive rates require observed team possession shares."
            >
              Raw /90 · PAdj unavailable: no observed possession share
            </span>
          )}
        </div>
        {matches.length ? (
          <div
            className="table-scroll"
            style={{ maxWidth: "100%", overflowX: "auto" }}
          >
            <table style={{ minWidth: 820 }}>
              <thead>
                <tr>
                  <th>Closest player</th>
                  <th>Role</th>
                  <th>Minutes</th>
                  <th>Similarity</th>
                  <th>Largest metric deltas</th>
                  <th>Radar</th>
                </tr>
              </thead>
              <tbody>
                {matches.map(({ player, score, deltas }) => (
                  <tr key={player.id}>
                    <td>
                      <b style={{ display: "block" }}>{player.name}</b>
                      <small
                        style={{
                          display: "block",
                          color: "var(--muted)",
                          marginTop: 2,
                        }}
                      >
                        {getClubName(player, clubs)}
                      </small>
                    </td>
                    <td>{playerSubRole(player) ?? positionBucket(player)}</td>
                    <td>{player.minutes.toLocaleString()}</td>
                    <td>{f(score, 1)}%</td>
                    <td
                      style={{
                        minWidth: 220,
                        whiteSpace: "normal",
                        overflowWrap: "break-word",
                        wordBreak: "normal",
                      }}
                    >
                      {deltas.length
                        ? deltas
                            .map(
                              ({ label, delta }) =>
                                `${label} ${delta > 0 ? "+" : ""}${f(delta, 2)}`,
                            )
                            .join(" · ")
                        : "No shared metric deltas"}
                    </td>
                    <td>
                      <button
                        className="button"
                        type="button"
                        onClick={() => onOverlay(player.id)}
                      >
                        Overlay on Radar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            No comparable {positionBucket(primary)} players have at least three
            shared, observed metrics in this cohort.
          </div>
        )}
      </div>
    </>
  );
}
