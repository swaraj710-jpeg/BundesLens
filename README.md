# BundesLens
A public, authentication-free and fully static Bundesliga research workspace built in React, TypeScript, Chart.js and Vite. Netlify serves the generated season JSON directly from `public/data`; the browser does not require an API server, database, account, or session.

## Run
Run `npm install` and `npm run build`. Use `npm run dev` for local development.

## Rebuild the archive
Install `analysis/requirements.txt`, then run `python etl\clean_bundesliga.py --season 2026` from the repository root to refresh 2026/27. The command writes `public/data/2026.json` atomically and can be repeated at any time. OpenLigaDB provides the fixture/matchday map; `BUNDESLENS_LIVE_SOURCE` selects result precedence (`openligadb`, the default, or `football-data`). Missing upstream metrics remain unavailable rather than being synthesized. `.github/workflows/refresh-current-season.yml` runs weekly and on demand, validates the static build, and commits only changed live-season data. The historical rebuild remains `python etl\clean_bundesliga.py` followed by `OPENBLAS_NUM_THREADS=1 python models\ensemble_pipeline.py`. `python analysis\package_sources.py` regenerates the downloadable project archive. The legacy `analysis\publish.mjs` is an optional research export and is not part of the static site deployment.

## Data
- Football-Data.co.uk: observed historical results and match shooting statistics, 2021/22–2025/26. All five seasons have 18 clubs, 306 fixtures and 34 complete matchdays. Its 2026/27 HxG/AxG fields are included only when present and matched.
- OpenLigaDB: historical recorded matchday assignments and goal events; 2026/27 fixture dates, matchdays, results and scheduled fixtures.
- Understat match archive: European Football Leagues Match Statistics Dataset, compiled by Fahrisyaifullah on Kaggle. Historical xG, non-penalty xG, expected points, and PPDA.
- FBref season player archives: hubertsidorowicz, Football Players Stats 2024/2025, and mamounkabbaj, 2023/2024 Big 5 European Soccer Player Statistics (Kaggle). Observed goals, xG, xA, minutes, progressive passes, shot creation, and recoveries.
- 2025/26 scouting: chuongtrinh, Top 5 League Individual Stats; hiuhiuthen, Understat Player League 2025–26. Earlier seasons use the archived Understat player aggregates. Missing advanced player measures remain pending, never proxies. No 2026/27 player metrics are copied from prior seasons.
- Team crests: ESPN, property of their respective clubs. Player portrait: FotMob. Stadium photograph: ShotsBy Csongii / Pexels.

## Defensive Data Provenance
Player comparisons are position-locked; attackers, midfielders, defenders and goalkeepers are never compared across cohorts. Defensive counting stats are stored as season totals (per-90 source counts are converted using minutes) and normalized to per 90 only in the scouting view. Percentages stay on their observed 0–100 scale and are null when attempts are zero. Team/availability context is visibly badged and excluded from radar and similarity vectors. The 2025/26 source lacks most Opta defensive columns after FBref's 20 January 2026 license change; only locally present columns are shown, with missing fields left pending rather than fabricated. GitHub Actions refreshes the 2026/27 match snapshot weekly; no player data is copied forward.

## Machine learning
`models/ensemble_pipeline.py` fits a Dixon–Coles joint likelihood (rho = −0.11) and paired XGBoost goal regressors. The archived report retains its original 50:50 experiment, with 34 forward-only test rounds and 306 held-out forecasts per season. Run `OPENBLAS_NUM_THREADS=1 python models/calibrate_predictor_stack.py` after that pipeline to regenerate the simulator’s 55:45 blend calibration, including all 120 matchday-block bootstrap temperatures. These fixed weights are not inferred optimal weights; temperature minimizes held-out RPS. Venue changes the log goal rates separately from intrinsic Elo. The six-input SHAP decomposition evaluates 64 coalitions against 12 neutral-venue profiles, exponentially reweighted to the requested 39.3% reference. It describes the model, not a causal estimate. Display rounding preserves the visible additive identity.

## Static snapshot schema
Completed matches are stored in `matches`; future fixtures are kept separately in `fixtures` and do not affect standings. The live snapshot includes `status`, `lastUpdated`, and per-metric availability flags. The predictor reuses the archived 2025/26 model until live-season training data exists; clubs without top-flight history use neutral Elo and five-match shrinkage priors, which are model assumptions rather than reported club statistics.

## View scope
Club tables, goal-leader cards, matchday charts, team splits and the match simulator respond to the matchday slicer. Scouting profiles are season-level observations rather than invented per-fixture allocations. Rest days exclude cup fixtures and injuries; explanations are associative, not causal. There is no authentication, paywall, or account menu.

Developed by Swaraj Deshmukh · Data Analytics & Machine Learning Portfolio. Repository: https://github.com/swaraj710-jpeg/bundeslens.
