# PitLane — 2026 Formula 1 showroom

An interactive Formula 1 experience: a code-built 2026 car on a lit showroom
floor, live session timing, real championship data, and a prediction gateway
that is ready the day your model is.

Nothing on the site is invented. Every number traces back to Jolpica or OpenF1
through the PitLane API, and the interface says so when it cannot get fresh data.

```
motion-driven React frontend  ──▶  Fastify API  ──▶  Jolpica + OpenF1
        + Three.js hero             TTL cache + SWR      (timing, results)
        + React Query                SQLite snapshots
                                     ──▶ your prediction model (optional)
```

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 19, Vite 6, TypeScript (strict), Tailwind v4 |
| Motion | `motion` (motion/react) — shared springs, scroll choreography, shared-layout nav |
| 3D | `three`, `@react-three/fiber` 9, `@react-three/drei` 10 |
| Data | `@tanstack/react-query` + zod-validated client |
| API | Fastify 5, TypeScript, Drizzle ORM, SQLite (`better-sqlite3`) |
| Contracts | `shared/` — zod schemas used by both server and client |
| Tests | Vitest (cache semantics, downsampling, mappers, prediction contract) |

## Quickstart

```bash
npm install

# one command: web on :5173 and API on :3001
npm run dev
```

The Vite dev server proxies `/api` to `http://localhost:3001`, so no CORS setup
is needed locally. The API creates `server/data/pitlane.db` on first boot.

Other scripts:

```bash
npm run dev:web      # Vite only
npm run dev:api      # API only (tsx watch)
npm run build        # typecheck + production build
npm run start:api    # API for a Node host
npm run typecheck    # web + server
npm test             # vitest
npm run model:check  # smoke-test the configured prediction model (PREDICTION_API_URL)
npm run db:reset     # delete the local SQLite directory
```

## What is on the site

| Route | What it does |
| --- | --- |
| `/` | 3D hero with a scroll-driven camera journey, championship strip, title trajectory, last classification, calendar rail, session feed, prediction teaser |
| `/live` | OpenF1 session picker, sector-coloured lap table, speed trace with throttle/brake, intervals, stint strategy, weather |
| `/predictions` | Provider card, probability table, confidence, stored snapshots, "no model connected" state with the exact env vars |
| `/races` | Full calendar as a timeline, session schedule, filters and search |
| `/results` | Round selector, winner spotlight, full classification with grid deltas and fastest lap |
| `/drivers` | Championship table, trajectory chart, form sparklines, points bars |
| `/teams` | Constructor cards with share-of-points meters, driver breakdown, order table |

## The 3D car

`src/scene/` builds a 2026-spec car from primitives: monocoque, nose, front and
rear wings, halo, sidepods, floor, diffuser, wheels with rims and spokes,
suspension arms, mirrors, airbox. Nothing is downloaded, so there is no licence
to negotiate.

- **Livery** is a 2D canvas texture: race number, team code, accent flash and
  carbon weave, drawn per constructor.
- **Stage**: a procedural studio environment (drei `<Lightformer>` softboxes,
  no external HDR), contact shadows, a showroom floor with a warm light pool, an
  emissive platform ring and a tiered post-processing composer (bloom confined
  to emissives, depth of field, chromatic aberration, vignette, SMAA).
- **Interaction**: pointer-drag orbit (azimuth/polar/zoom, clamped, damping),
  and a scroll-driven camera journey — front wing → nose → cockpit/halo → rear
  wing → pulled back. Scroll and orbit blend; the camera always returns to the
  path. After ~8 s without input the stage starts a slow museum turntable and a
  light sweep tracks scroll.
- **Performance**: the whole scene is a lazy chunk; renders pause when the
  canvas is offscreen or the tab is hidden. Four explicit tiers
  (`cinematic`, `standard`, `reduced`, `reduced-motion`) decide DPR, composer,
  shadows and motion, a governor can step down from the measured frame rate, and
  the live tier is readable as `window.__PITLANE_QUALITY__`.
- **Shipped model**: `public/models/f1.glb` (6.6 MB) and
  `public/models/f1-mobile.glb` (2.0 MB) are the **2026 Mercedes-AMG W17** by
  Dave Love ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), so the
  showroom car matches the 2026 championship data. Attribution is required by
  the licence and appears in the footer, the hero caption and
  [`CREDITS.md`](CREDITS.md). The unoptimised source file is kept at
  `art-source/models/` so it is not served.
- **Swap in another model**: drop your `.glb` at `public/models/f1.glb` (and the
  simplified cut at `public/models/f1-mobile.glb`), keep
  `VITE_CAR_MODEL=auto` (or `glb`), and the stage normalises it — axis
  conversion, 5.6 m scale, grounding and nose detection. The procedural car stays
  as the fallback. Format, scene, material and size requirements:
  [`docs/car-asset-spec.md`](docs/car-asset-spec.md).

## API

All frontend data goes through the API — the browser never calls an upstream
directly, which keeps rate limits honest and lets the server cache.

```
GET /api/health
GET /api/season/:year/calendar
GET /api/season/:year/results
GET /api/season/:year/round/:round/results
GET /api/season/:year/standings/drivers
GET /api/season/:year/standings/constructors
GET /api/season/:year/stats
GET /api/live/sessions?year=
GET /api/live/session/:key/summary
GET /api/live/session/:key/laps
GET /api/live/session/:key/drivers
GET /api/live/session/:key/telemetry?driver=
GET /api/predictions/:year/:round?target=race|qualifying
GET /api/model/schema
GET /api/model/info
```

Behaviour worth knowing:

- **TTL cache with stale-while-revalidate.** A fresh entry is a `HIT`; an expired
  one is served immediately as `STALE` while it refreshes; upstream failures
  keep serving the last good value instead of emptying the page. Every cached
  data response carries `x-cache: HIT | MISS | STALE` (health and the model
  schema do not, because nothing upstream backs them).
- **Typed errors.** `{ "error": { "code", "message", "requestId" } }` with codes
  `UPSTREAM_TIMEOUT`, `UPSTREAM_ERROR`, `NOT_FOUND`, `RATE_LIMITED`,
  `PROVIDER_UNAVAILABLE`, `VALIDATION`, `INTERNAL`.
- **Contracts on both ends.** Responses are validated against `shared/` zod
  schemas before they are sent, and parsed again on the client.
- **Resilience.** 8s upstream timeouts, two jittered retries, per-host
  concurrency cap and request spacing to stay inside Jolpica's budget.
- **Telemetry is downsampled** with Largest-Triangle-Three-Buckets to ≤600
  points per driver, preserving braking spikes and top-speed plateaus.
- **SQLite snapshots keep the site alive.** The last good session summary is
  written to `session_snapshots`; if OpenF1 is unreachable, the API serves that
  snapshot as `x-cache: STALE` instead of an error page. Verified against a dead
  upstream host.

## Data sources and their limits

- **Jolpica** (`api.jolpi.ca/ergast/f1`) — calendar, classifications, standings.
  Free, no key, rate limited.
- **OpenF1** (`api.openf1.org/v1`) — sessions, laps, sectors, car data,
  intervals, stints, weather. Historical data from 2023 is free and needs no
  authentication.

**OpenF1 real-time is a paid subscription.** Without `OPENF1_API_KEY` the
`/live` page replays the most recently completed session and labels itself
`REPLAY · LAST SESSION`. With a key it polls every 15s and shows `LIVE`. The
product never pretends otherwise.

## Prediction gateway

See [`docs/prediction-contract.md`](docs/prediction-contract.md) for the full
contract. In short:

```bash
PREDICTION_PROVIDER=http
PREDICTION_API_URL=https://your-model.example.com/predict
PREDICTION_API_TOKEN=...
PREDICTION_MODEL_VERSION=my-model-1.0.0   # labels the baseline only
PREDICTION_TIMEOUT_MS=60000
```

The API builds a `PredictionRequest`, POSTs it with a bearer token, validates the
`PredictionResult` with zod, stores the snapshot in SQLite, and serves it to the
UI. With no endpoint configured, the built-in deterministic baseline runs and is
labelled `BASELINE HEURISTIC` everywhere it appears.

**The reference model** is the frozen PitLane plan-3 pre-race predictor from the
sibling repository `F1-race-predictor` (`serve/`). It answers this contract
directly, ships as a Render Docker service, and is wired in with environment
variables only — no UI changes:

```bash
# the model, in F1-race-predictor/
python -m serve.api --port 8100 --token devtoken

# this API, server/.env — mock stays the default for a fresh clone
PREDICTION_PROVIDER=http
PREDICTION_API_URL=http://127.0.0.1:8100/predict
PREDICTION_API_TOKEN=devtoken
PREDICTION_TIMEOUT_MS=60000

# is the model alive and contract-compliant? (no database, no Fastify)
npm run model:check
```

It serves the **race target only** — the model has no qualifying model, so
`target=qualifying` answers `422` and the page hides that toggle while a
connected provider answers. Its numbers are the model's own (win, podium, points
probabilities, expected position and points, and a confidence defined as
`1 − normalised entropy` of the simulated position distribution), and its
caveats travel to the interface in `notes`. Mapping table and deployment steps:
`F1-race-predictor/serve/README.md`.

## Deployment

The frontend and API deploy separately by design: Vercel is serverless, and this
API is a long-lived Node process with SQLite and an in-memory cache.

**Frontend → Vercel**

1. Import the repo. Framework preset: Vite. Build: `npm run build`. Output:
   `dist`.
2. Set `VITE_API_BASE_URL=https://your-api-host.example.com/api`.
3. `vercel.json` rewrites unknown paths to `index.html` for client-side routing,
   keeps `/assets/*` and `/models/*` out of that rewrite, and sets immutable
   caching for hashed assets plus a week of caching for the car files.

The hero downloads `public/models/f1.glb` (6.6 MB, 268k tris) or
`public/models/f1-mobile.glb` (2.0 MB, 58k tris, chosen for ≤768 px viewports and
for the `reduced` quality tier). Both ship in the repo, so the build needs no
extra asset pipeline.

**API → a free host, or Render, Railway, Fly, a VPS or plain Docker**

1. **Hugging Face Spaces (free, no card, 2 vCPU / 16 GB)** — everything needed is
   in `deploy/huggingface/`: a `README.md` with the Space metadata and a
   `Dockerfile` that clones this repo at build time, so it never drifts. Create a
   *Docker / Blank / CPU basic* Space, push those two files, set `CORS_ORIGIN`
   (and optionally `OPENF1_API_KEY`) as Space variables, then use
   `https://<user>-pitlane-api.hf.space/api` as `VITE_API_BASE_URL`. Trade-off:
   the container disk is ephemeral, so prediction snapshots are rebuilt on
   restart, and an idle Space cold-starts in a few seconds. Full steps:
   [`deploy/huggingface/README.md`](deploy/huggingface/README.md).
2. **Render** — dashboard → New → Blueprint → pick this repo. `render.yaml`
   provisions the service, mounts a 1 GB disk at `/data` for SQLite and sets the
   environment (Render injects `PORT`; the app binds to it). Fill in `CORS_ORIGIN`
   (your Vercel origin) and optionally `OPENF1_API_KEY`.
   On Render's **free** plan a disk cannot be mounted: delete the `disk:` block
   and set `DATABASE_URL=/tmp/pitlane.db`, accepting that snapshots are rebuilt
   after each spin-down and the UI labels the data as served stale.
   To serve real predictions, also set `PREDICTION_PROVIDER=http`,
   `PREDICTION_API_URL` (the model service's `/predict`), `PREDICTION_API_TOKEN` and
   `PREDICTION_TIMEOUT_MS=60000` on this service — the model itself deploys as its
   own Render Docker service from the sibling repo's `render.yaml`.
3. **Anywhere else**: `docker build -t pitlane-api .` then
   `docker run -p 3001:3001 -v pitlane-data:/data -e CORS_ORIGIN=https://your-app.vercel.app pitlane-api`.
   Without Docker: `npm ci && CORS_ORIGIN=… npm run start:api` (Node 20+). Koyeb's
   free instance and a free Oracle Cloud VM both run the same image.
4. Persist the directory holding `DATABASE_URL` (`/data/pitlane.db` in the
   container, `server/data/pitlane.db` locally) so snapshots survive restarts.
   On an ephemeral host that directory is re-created — a cache miss, not data
   loss.
5. Verify `GET /api/health` returns `{"status":"ok", ...}` before pointing the
   frontend at it — the footer health dot reads the same endpoint.

`vercel.json` is frontend-only on purpose; do not deploy `server/` to Vercel
functions — serverless has no persistent SQLite volume and the cache would reset
per invocation.

## Environment

`.env.example` (web) and `server/.env.example` (API) document every variable.
The ones that matter most:

| Variable | Where | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | web | API origin. Unset = Vite proxy in dev |
| `VITE_CAR_MODEL` | web | `procedural` \| `glb` \| `auto` |
| `CORS_ORIGIN` | api | Allowed browser origins |
| `DATABASE_URL` | api | SQLite path |
| `OPENF1_API_KEY` | api | Unlocks real-time OpenF1 polling |
| `PREDICTION_PROVIDER` | api | `mock` or `http` |
| `PREDICTION_API_URL` | api | Model endpoint (the plan-3 service's `/predict`) |
| `PREDICTION_API_TOKEN` | api | Bearer token sent to the model |
| `PREDICTION_TIMEOUT_MS` | api | Up to `60000`; a cold-started container needs the headroom |

## Project layout

```
src/
  api/          typed client + React Query hooks
  components/   charts, hero, layout, ui kit
  motion/       springs, variants, reveal primitives
  pages/        one file per route
  scene/        three.js car, stage, camera rig, livery
shared/src/     zod contracts, mappers, stats, downsampling, prediction
server/src/     Fastify app, routes, cache, upstream clients, db, prediction
docs/           prediction contract
```

## Notes

- Strict TypeScript everywhere (`strict`, `noUncheckedIndexedAccess`,
  `noUnusedLocals`) — including the server.
- No authentication and no accounts: this is a read-only fan project.
- PitLane is unofficial and not affiliated with Formula 1.
