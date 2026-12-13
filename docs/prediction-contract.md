# PitLane prediction contract (v1.0)

The web client never talks to a model. It asks the PitLane API, the API asks a
`PredictionProvider`, and the answer is validated, labelled and stored.

Swapping in a real model is an environment change, not a UI change.

```
browser ──▶ GET /api/predictions/:year/:round?target=race
                │
                ▼
        PredictionService ──▶ PredictionProvider
                                 ├── mock  (built-in baseline heuristic)
                                 └── http  (POST PREDICTION_API_URL)
                │
                ▼
        prediction_runs table (SQLite)  ──▶ history + snapshots
```

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/predictions/:year/:round?target=race\|qualifying` | Current prediction, provider info and stored history |
| `GET` | `/api/model/schema` | JSON Schema for the request and response contract |
| `GET` | `/api/model/info` | Provider id, label, configured flag, mock flag |

`GET /api/predictions/...` never returns fabricated numbers. If no provider is
configured it answers `200` with `prediction: null` and a `message` explaining
what to set.

## Wiring your model

```bash
# api host environment
PREDICTION_PROVIDER=http
PREDICTION_API_URL=https://your-model.example.com/predict
PREDICTION_API_TOKEN=your-bearer-token        # optional
PREDICTION_MODEL_VERSION=my-model-1.0.0       # appears in the UI and history
PREDICTION_TIMEOUT_MS=12000
```

The API sends the request below as JSON with
`Authorization: Bearer <PREDICTION_API_TOKEN>` and `Content-Type: application/json`.
It expects a `PredictionResult` body. One retry is attempted; a timeout, a
non-2xx status, or a payload that fails zod validation becomes
`503 PROVIDER_UNAVAILABLE`. The interface then shows the failure instead of an
invented forecast.

## PredictionRequest

```json
{
  "schemaVersion": "1.0",
  "target": "race",
  "season": 2026,
  "round": 1,
  "raceName": "Australian Grand Prix",
  "circuitId": "albert_park",
  "circuitName": "Albert Park Grand Prix Circuit",
  "circuitCountry": "Australia",
  "requestedAt": "2026-03-05T09:12:44.190Z",
  "drivers": [
    {
      "driverId": "russell",
      "driverNumber": 63,
      "code": "RUS",
      "constructorId": "mercedes",
      "constructorName": "Mercedes",
      "gridPosition": 2,
      "points": 442,
      "wins": 10,
      "recentForm": [1, 3, 1, 4, 2]
    }
  ],
  "context": {
    "totalLaps": null,
    "isSprint": false,
    "weather": null,
    "trackType": null
  }
}
```

Field notes:

- `drivers` is the current championship classification, so every driver on the
  grid appears exactly once.
- `driverId` is the Jolpica/Ergast driver id (`russell`, `max_verstappen`).
  Also include `driverNumber` and `code` so your model can join on whichever
  key it uses.
- `gridPosition` is `null` until a starting grid exists for that round.
- `recentForm` is the driver's finishing positions, oldest first, capped at the
  last five rounds.
- `context` is optional and currently carries `isSprint` only; `totalLaps`,
  `weather` and `trackType` are reserved for richer models.

## PredictionResult

```json
{
  "schemaVersion": "1.0",
  "modelVersion": "my-model-1.0.0",
  "provider": "http",
  "isMock": false,
  "generatedAt": "2026-03-05T09:12:45.020Z",
  "target": "race",
  "season": 2026,
  "round": 1,
  "entries": [
    {
      "driverId": "russell",
      "driverNumber": 63,
      "code": "RUS",
      "expectedPosition": 1,
      "winProbability": 0.281,
      "podiumProbability": 0.612,
      "pointsProbability": 0.74,
      "expectedPoints": 21.4,
      "confidence": 0.66
    }
  ],
  "overallConfidence": 0.58,
  "notes": ["Dry race, no grid penalties applied."]
}
```

Rules the validator enforces:

- `entries` must include one object per driver in the request. The API does not
  reorder or fill gaps.
- All probabilities are `0..1` floats, not percentages.
- `podiumProbability >= winProbability` is expected to hold; the baseline
  provider guarantees it.
- `expectedPosition` is a float (1.0 = predicted winner) so models can express
  fractional expectations.
- `expectedPoints` is the model's points expectation for that driver.
- `confidence` is per driver; `overallConfidence` is the score shown in the UI
  header and stored with every snapshot.
- `notes` are surfaced verbatim in the interface. Put caveats there.
- `provider` and `isMock` are overwritten by the API for `http` providers, so
  the UI always knows whether the numbers come from a real model.

## Versioning and persistence

- Every successful answer is written to `prediction_runs`
  (`season`, `round`, `target`, `provider`, `model_version`, `schema_version`,
  `request_hash`, `overall_confidence`, `is_mock`, `payload`, `created_at`).
- Identical requests are cached for ten minutes and de-duplicated by
  `request_hash`, so re-running a page does not hammer your endpoint.
- `schemaVersion` on a result records what the model spoke. Bump it only for
  breaking changes; stored snapshots keep their original version.
- History for the round is returned with the prediction, which is what the
  `/predictions` page renders as "stored snapshots".

## Reference provider: the PitLane plan-3 model

The first real model connected to this gateway is the frozen pre-race model from
the sibling research repository (`F1-race-predictor`, `methodologies/P3_final`,
frozen config sha256 `24ef86b6…be00`). It is served by `serve/` in that repo,
which answers this document's contract directly:

```bash
# in F1-race-predictor/
python -m serve.api --port 8100 --token devtoken        # GET /health, POST /predict

# in this repo, server/.env
PREDICTION_PROVIDER=http
PREDICTION_API_URL=http://127.0.0.1:8100/predict
PREDICTION_API_TOKEN=devtoken
PREDICTION_TIMEOUT_MS=60000
```

`npm run model:check` POSTs `scripts/fixtures/prediction-request.json` straight to
`PREDICTION_API_URL` and validates the answer with the same zod schema the API
enforces — the fastest way to tell "the model is alive" from "the API is up".

### What it reads from the request

Only `schemaVersion`, `target`, `season`, `round` and `drivers[].{driverId, code,
driverNumber}`. The model does not consume the championship snapshot, points,
wins, `recentForm` or `gridPosition`: it scores the race from its own walk-forward
tables (grid, qualifying, practice, circuit and car history) as of that round.
Those tables ship with the service, which is what makes the same round produce
the same answer regardless of when it is asked.

### What it answers

| `PredictionResult` | Source |
| --- | --- |
| `modelVersion` | `p3-final-<first 8 of the frozen config hash>` |
| `entries` | the model's field, restricted to the drivers in the request, **in predicted order** — the UI renders the array order unchanged |
| `expectedPosition` | the simulator's `E[position]`, fractional (e.g. `4.76`); the page prints one decimal |
| `winProbability` / `podiumProbability` / `pointsProbability` | the simulated position distribution's mass on P1 / P1-P3 / P1-P10 |
| `expectedPoints` | `Σ P(finish position) · points`, so a likely DNF scores near zero |
| `confidence` | `1 − H(position distribution)/log n`: how sure the simulation is about that driver's slot |
| `overallConfidence` | mean of the per-driver confidences (what the header shows) |
| `notes` | the model identity and hash, its dev accuracy, the confidence definition, the data cutoff, and any driver it had no row for |

Behaviour worth knowing:

- **The race target only.** `target=qualifying` answers `422`. The frozen model has
  no qualifying model, and its practice-only horizon predicts race order without
  probabilities, so there is nothing honest to send. While a non-mock provider is
  connected the interface hides the Qualifying toggle and says so.
- **Driver sets are not identical.** The request carries the season standings,
  which can include drivers who did not enter that race. Those drivers are
  omitted and named in `notes`; nothing is interpolated for them.
- **Positions are a soft ordering.** Dev accuracy (2021-23, 66 races) is
  Spearman rho 0.663 and an exact-position rate of 0.151 against 0.164 for
  starting-grid order. The interface shows the model's caveats verbatim; treat
  the order as a ranking, not a set of hit predictions.
- **The answer names its data.** `/health` reports the snapshot's cutoff, and the
  `notes` repeat it, so a stale deployment cannot pass for a fresh one. Refreshing
  means re-ingesting in the model repo, re-copying the serving snapshot and
  redeploying the image.
- **Refusals are refusals.** A non-2xx, a timeout or a payload that fails this
  contract becomes `503 PROVIDER_UNAVAILABLE`, and the page shows the failure
  state instead of a forecast. The reason appears in the model service's log.

Deployment (Render Docker web service, cold-start behaviour on the free plan) and
the full mapping table live in `F1-race-predictor/serve/README.md`.

## Baseline heuristic (still what runs with no model)

`PREDICTION_PROVIDER=mock` runs a deterministic heuristic:

```
score  = 0.50·normalisedPoints + 0.15·normalisedWins + 0.20·recentForm + 0.15·grid
weight = exp(score^1.9 · 4.5)
win%   = weight / Σ weight
```

It is explicitly labelled `isMock: true`, carries the note "not a trained
model", and is rendered with a `BASELINE HEURISTIC` badge. Same input always
produces the same output, which is why the contract could be built and tested
before a real model existed — and why `PREDICTION_PROVIDER=mock` stays the
default for a fresh clone.
