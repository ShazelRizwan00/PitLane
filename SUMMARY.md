# PitLane — project handoff & session summary

**Version:** 2.0.0 (showroom redesign + backend)
**Updated:** 12 December 2026
**Location:** `E:\Projects\F1 FanRouter`

This file records the state of the project, the decisions behind it, and what was
actually verified. For how to use it, read [`README.md`](README.md); for the
model contract, read [`docs/prediction-contract.md`](docs/prediction-contract.md).
If anything here disagrees with the code, the code wins.

---

## 1. Current state

PitLane is no longer a frontend-only dashboard. It is now a three-part system:

```
React 19 SPA (Vercel)  ──▶  Fastify 5 API (Node host)  ──▶  Jolpica (results/standings)
   motion + three.js              TTL cache + SQLite           OpenF1  (timing/telemetry)
                                  prediction gateway    ──▶  your model (optional)
```

- `npm run typecheck` — clean for web and server (strict,
  `noUncheckedIndexedAccess`, `noUnusedLocals`).
- `npm test` — 8 passing (cache HIT/MISS/STALE/SWR/in-flight dedupe, LTTB
  downsampling, OpenF1 and Jolpica mappers, prediction contract + determinism).
- `npm run build` — clean; entry 23.5 kB gz, motion 57.9 kB gz, react 92.4 kB gz,
  lazy 3D chunk 264.4 kB gz.
- `npm run dev` — starts web on `:5173` and API on `:3001`, `/api` proxied.

## 2. Quickstart

```bash
cd "E:\Projects\F1 FanRouter"
npm install

npm run dev          # web + API together
npm run build        # typecheck + production bundle
npm run preview      # serve dist (proxies /api to :3001)
npm test             # vitest
npm run typecheck    # web + server
npm run db:reset     # delete server/data (local SQLite)
```

The API creates `server/data/pitlane.db` on first boot and seeds nothing: every
number on screen comes from an upstream request or a stored snapshot.

## 3. Where things live

| Concern | Path | Notes |
| --- | --- | --- |
| Routes and page transitions | `src/App.tsx` | Lazy pages, `AnimatePresence`, skip link |
| Data access | `src/api/http.ts`, `src/api/hooks.ts` | zod-parsed client, React Query hooks |
| Design tokens, type, grain | `src/index.css` | Tailwind v4 `@theme`, Archivo + Instrument Sans + JetBrains Mono |
| Motion language | `src/motion/` | Springs, variants, `Reveal`, `Words` |
| 3D hero | `src/scene/` | `HeroScene` (stage, rig, GLB normaliser, governor), `quality.ts` (tiers), `StudioEnvironment.tsx` (procedural softboxes), `ScenePost.tsx` (tiered composer), `modelMode.ts` (LOD + credit), `F1Car`/`livery` (procedural fallback) |
| UI kit and charts | `src/components/` | Hand-built SVG charts, no charting dependency |
| Contracts and domain logic | `shared/src/` | zod schemas, mappers, stats, downsampling, prediction |
| API | `server/src/` | `app.ts`, `routes/`, `services/`, `cache/`, `upstream/`, `db/`, `predict/` |
| Model contract | `docs/prediction-contract.md` | Request/response JSON, rules, versioning |

## 4. Decisions and why

1. **Cinematic dark showroom** over the old flat "race control" grid. Near-black
   canvas, one hot accent, condensed display type, generous negative space, the
   car as the only "hero image" on the site.
2. **Real GLB car, procedural fallback.** The shipped hero is the **2026
   Mercedes-AMG W17** by Dave Love, CC BY 4.0 (`public/models/f1.glb`, 6.6 MB,
   267,690 triangles; `public/models/f1-mobile.glb`, 2.0 MB, 58,297 triangles for
   ≤768 px viewports). The licence requires attribution, so the credit lives in
   the footer, hero caption, `CREDITS.md` and `CAR_MODEL_CREDIT`. The procedural
   car in `src/scene/F1Car.tsx` remains the fallback when the GLB is missing or
   fails to parse. The car is a 2026 model, matching the 2026 data.
3. **Custom orbit instead of drei OrbitControls.** Scroll and pointer both drive
   one damped camera rig, so the scroll journey and manual orbit cannot fight.
4. **React 19 was required**, not preferred: `@react-three/fiber` 9 needs it.
5. **Backend owns all upstream traffic.** Browser never calls Jolpica/OpenF1, so
   rate limits, retries, downsampling and caching live in one place.
6. **TTL cache with stale-while-revalidate + in-flight dedupe.** A page that
   reads four derived resources issues one upstream call per resource, not four
   per component. Expired entries are served while refreshing; failures keep the
   last good value.
7. **SQLite snapshots are a real fallback**, not decoration: if OpenF1 is
   unreachable, `/live` serves the stored session marked `x-cache: STALE`.
8. **Polling, not SSE.** Chosen for hosting simplicity; the live hook polls every
   15s only while a session is live and the tab is visible.
9. **Prediction provider interface + labelled mock.** The UI ships today with a
   deterministic heuristic that is labelled everywhere it appears. Connecting a
   real model is four environment variables and no frontend change.
10. **Vercel for the SPA, Node host for the API.** Vercel functions have no
    persistent disk and reset the in-memory cache per invocation, so Fastify +
    SQLite does not belong there.
11. **No accounts.** Read-only fan project; nothing to authenticate.

## 5. Data sources and constraints

- **Jolpica** (`api.jolpi.ca/ergast/f1`): calendar, classifications, standings,
  season results. Free, unauthenticated, rate limited — the API spaces requests
  320ms apart, caps concurrency at 2 per host and retries twice with jitter.
- **OpenF1** (`api.openf1.org/v1`): sessions, laps/sectors, car data, intervals,
  stints, weather.
  **Real-time requires a paid OpenF1 subscription.** Historical data from 2023 is
  free. Without `OPENF1_API_KEY`, `/live` replays the most recently completed
  session and labels itself `REPLAY · LAST SESSION`; with a key it shows `LIVE`
  and polls every 15s. The product never fakes liveness.

## 6. Verification performed

API, against live upstreams (all returned 200):

| Check | Result |
| --- | --- |
| `/api/health` | `status: ok`, database ok, provider `mock` |
| `/api/season/2026/calendar` twice | first `x-cache: MISS`, second `HIT` |
| `/api/season/2026/stats` | 23 rounds, 6 winners, 98 DNFs, 23 fastest laps, margins 101 / 191 |
| `/api/live/sessions?year=2026` | 131 sessions |
| `/api/live/session/11436/summary` | 22 drivers, 1157 laps, 19 classified, stints, intervals, weather |
| `/api/live/session/11436/telemetry?driver=1` | 33,424 raw samples → 600 LTTB points |
| `/api/predictions/2026/1` | provider `mock`, 25 entries, top 42.0%, snapshot stored |
| `/api/model/schema` | contract v1.0, request + response schemas |
| unknown route | `404` with the typed error envelope |

Offline resilience: with `OPENF1_BASE_URL` pointed at a dead host, the summary
route returned `200` with `x-cache: STALE` from the SQLite snapshot.

Browser, production bundle, headless Chrome:

- All routes render with real data; zero console or page errors.
- Pointer drag changes the rendered frame (orbit works); scroll drives the
  camera journey.
- `prefers-reduced-motion: reduce`: intro is skipped, canvas still renders, no
  scroll camera.
- 390px viewport: no horizontal page overflow; mobile menu opens and navigates.

**Not verified** (no credentials/artifacts available):

- Real-time OpenF1 polling (needs a subscription key).
- A real prediction endpoint answering the contract (no model exists yet).
- Visual QA on a real GPU (headless uses SwiftShader, so frame rate and shadow
  softness differ from production hardware).
- Deployment to Vercel / a Node host (no accounts); config is prepared in
  `vercel.json`, `README.md` and the two `.env.example` files.

## 7. Environment recap

Web: `VITE_API_BASE_URL`, `VITE_SEASON`, `VITE_CAR_MODEL`.
API: `CORS_ORIGIN`, `DATABASE_URL`, `SEASON`, `OPENF1_API_KEY`,
`UPSTREAM_TIMEOUT_MS`, `UPSTREAM_RETRIES`, `RATE_LIMIT_PER_MINUTE`,
`TELEMETRY_MAX_POINTS`, `PREDICTION_PROVIDER`, `PREDICTION_API_URL`,
`PREDICTION_API_TOKEN`, `PREDICTION_MODEL_VERSION`, `LOG_LEVEL`.

Full descriptions live in `.env.example` and `server/.env.example`.

## 8. Known limitations

- `prediction_runs` stores the full JSON payload per snapshot; there is no
  pruning of old predictions (upstream logs are pruned every 6h, 7-day window).
- The camera rig reads scroll progress on change; a remount mid-scroll starts at
  the home pose until the next scroll event.
- Constructor colours are a shared static 2026 palette
  (`shared/src/teamColors.ts`) plus OpenF1's own `team_colour` where available.
- Season is configurable, but the copy and layout assume a 2020s-era calendar.

## 9. Stale artifacts

`pitlane.html` (static prototype of the v1 design) and `screen.png` (v1
screenshot) predate this rebuild. They are not referenced by the app and can be
deleted whenever you are ready; they were left in place because they are design
artifacts rather than documentation.

## 9. Shipping

| Artifact | Purpose |
| --- | --- |
| `vercel.json` | SPA rewrite (excluding `/assets/` and `/models/`), immutable assets, one-week model cache |
| `Dockerfile` | API image (node 22-slim, production deps, `/data` volume, health check) |
| `render.yaml` | Render blueprint: docker service, `/api/health` check, 1 GB disk at `/data` |
| `public/models/f1.glb` | 6.6 MB, 267,690 tris — desktop LOD |
| `public/models/f1-mobile.glb` | 2.0 MB, 58,297 tris — ≤768 px and `reduced` tier |

Frontend and API deploy separately: the SPA is static, the API is a long-lived
Node process with SQLite. Deploy the API first, then set
`VITE_API_BASE_URL=https://<api-host>/api` on the frontend and
`CORS_ORIGIN=https://<frontend-host>` on the API.

Performance budget after the hardware pass: DPR caps 1.5 / 1.25 / 1.0, one scene
render per frame (static shadow map and contact shadow), half-resolution bloom
and DOF, SMAA only below 1.5 DPR, demand rendering so an idle stage renders zero
frames, tier-aware LOD. `window.__PITLANE_STATS__` reports tier, fps, settled,
frames and dpr. Entry chunk: 7.8 kB gz; three.js and post-processing stay in the
lazy scene chunks.
