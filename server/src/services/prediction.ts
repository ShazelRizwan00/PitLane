import { createHash } from 'node:crypto';
import {
  PREDICTION_SCHEMA_VERSION,
  type PredictionProvider,
  type PredictionProviderInfo,
  type PredictionRequest,
  type PredictionResult,
  type PredictionSnapshot,
  type PredictionTarget,
} from '../../../shared/src/prediction';
import { TtlCache } from '../cache/ttl';
import { notFound } from '../lib/errors';
import type { Repo } from '../db/repo';
import { createMockProvider } from '../predict/mock';
import type { SeasonService } from './season';
import { metaFrom } from './season';
import type { SourceMeta, SeasonRoundResults } from '../../../shared/src/schemas';
import type { AppConfig } from '../config';

export interface PredictionEvaluation {
  prediction: PredictionResult | null;
  history: PredictionSnapshot[];
  provider: PredictionProviderInfo;
  message: string | null;
  meta: SourceMeta;
}

export interface PredictionService {
  providerInfo: () => PredictionProviderInfo;
  evaluate: (query: {
    season: number;
    round: number;
    target: PredictionTarget;
    force?: boolean;
  }) => Promise<PredictionEvaluation>;
}

const RESULT_TTL = 10 * 60_000;

function requestHash(request: PredictionRequest): string {
  return createHash('sha256').update(JSON.stringify(request)).digest('hex').slice(0, 24);
}

/**
 * Computes driver points (GP + Sprint), GP wins, and recent finishing form
 * strictly from rounds *before* `targetRound` to prevent target leakage.
 */
export function buildPreRoundFeatures(
  seasonResults: SeasonRoundResults[],
  seasonSprints: SeasonRoundResults[],
  targetRound: number
): {
  pointsByDriver: Map<string, number>;
  winsByDriver: Map<string, number>;
  recentFormByDriver: Map<string, number[]>;
} {
  const pointsByDriver = new Map<string, number>();
  const winsByDriver = new Map<string, number>();
  const recentFormByDriver = new Map<string, number[]>();

  const priorGp = [...seasonResults]
    .filter((r) => r.round < targetRound)
    .sort((a, b) => a.round - b.round);

  for (const completed of priorGp) {
    for (const entry of completed.results) {
      const id = entry.driver.id;
      pointsByDriver.set(id, (pointsByDriver.get(id) ?? 0) + entry.points);
      if (entry.position === 1) {
        winsByDriver.set(id, (winsByDriver.get(id) ?? 0) + 1);
      }
      const series = recentFormByDriver.get(id) ?? [];
      series.push(entry.position);
      recentFormByDriver.set(id, series);
    }
  }

  for (const sprint of seasonSprints) {
    if (sprint.round >= targetRound) continue;
    for (const entry of sprint.results) {
      const id = entry.driver.id;
      pointsByDriver.set(id, (pointsByDriver.get(id) ?? 0) + entry.points);
    }
  }

  return { pointsByDriver, winsByDriver, recentFormByDriver };
}

export function createPredictionService(deps: {
  config: AppConfig;
  repo: Repo;
  season: SeasonService;
  cache: TtlCache;
  provider: PredictionProvider;
}): PredictionService {
  const { config, repo, season, cache, provider } = deps;

  const providerInfo = (): PredictionProviderInfo => ({
    id: provider.id,
    label: provider.label,
    configured: provider.isConfigured(),
    isMock: provider.isMock,
  });

  const buildRequest = async (
    season_: number,
    round: number,
    target: PredictionTarget
  ): Promise<PredictionRequest> => {
    const [calendar, results, standings, seasonResults, seasonSprints] = await Promise.all([
      season.calendar(season_),
      season.results(season_, round).catch(() => null),
      season.driverStandings(season_),
      season.seasonResults(season_),
      season.seasonSprints(season_).catch(() => ({ value: [] as SeasonRoundResults[] })),
    ]);

    const race = calendar.value.find((candidate) => candidate.round === round);
    if (!race) throw notFound(`Round ${round} does not exist in the ${season_} calendar.`);

    // Strict pre-round cutoff: never leak round >= targetRound results into inputs.
    const { pointsByDriver, winsByDriver, recentFormByDriver } = buildPreRoundFeatures(
      seasonResults.value,
      seasonSprints.value,
      round
    );

    const gridByDriver = new Map<string, number>();
    for (const entry of results?.value.results ?? []) {
      if (entry.grid > 0) gridByDriver.set(entry.driver.id, entry.grid);
    }

    return {
      schemaVersion: PREDICTION_SCHEMA_VERSION,
      target,
      season: season_,
      round,
      raceName: race.name,
      circuitId: race.circuit.id,
      circuitName: race.circuit.name,
      circuitCountry: race.circuit.country,
      requestedAt: new Date().toISOString(),
      drivers: standings.value.standings.map((standing) => ({
        driverId: standing.driver.id,
        driverNumber: standing.driver.number,
        code: standing.driver.code,
        constructorId: standing.constructor.id,
        constructorName: standing.constructor.name,
        gridPosition: gridByDriver.get(standing.driver.id) ?? null,
        points: pointsByDriver.get(standing.driver.id) ?? 0,
        wins: winsByDriver.get(standing.driver.id) ?? 0,
        recentForm: (recentFormByDriver.get(standing.driver.id) ?? []).slice(-5),
      })),
      context: {
        totalLaps: null,
        isSprint: race.hasSprint,
        weather: null,
        trackType: null,
      },
    };
  };

  return {
    providerInfo,

    evaluate: async ({ season: season_, round, target, force }) => {
      const info = providerInfo();
      const history = repo.listPredictionRuns({ season: season_, round, target, limit: 20 });

      if (!info.configured) {
        return {
          prediction: null,
          history,
          provider: info,
          message: `No model endpoint configured. Set PREDICTION_PROVIDER and PREDICTION_API_URL on the API host (currently "${config.PREDICTION_PROVIDER}").`,
          meta: metaFrom('MISS', 'mock'),
        };
      }

      const request = await buildRequest(season_, round, target);
      if (request.drivers.length === 0) {
        throw notFound(`No classified drivers are available for round ${round}.`);
      }

      const hash = requestHash(request);
      const cacheKey = `prediction:${provider.id}:${hash}`;
      const cached = cache.peek<PredictionResult>(cacheKey);
      let prediction: PredictionResult;
      let fallbackMessage: string | null = null;
      let usedFallback = false;

      if (cached && !force) {
        prediction = cached;
      } else {
        try {
          prediction = await provider.predict(request);
          cache.set(cacheKey, prediction, RESULT_TTL);
          // Re-runs append under a unique suffix so earlier pre-race records are never overwritten.
          const saveHash = force ? `${hash}:rerun:${Date.now()}` : hash;
          repo.savePredictionRun({ requestHash: saveHash, result: prediction });
        } catch {
          const archived =
            repo.readLatestPredictionResult({ season: season_, round, target, provider: provider.id }) ??
            repo.readLatestPredictionResult({ season: season_, round, target });
          if (archived) {
            prediction = archived;
            usedFallback = true;
            fallbackMessage = force
              ? 'Live model offline — showing archived snapshot.'
              : 'Archived snapshot (live model offline).';
          } else {
            const mock = createMockProvider(config.PREDICTION_MODEL_VERSION);
            prediction = await mock.predict(request);
            usedFallback = true;
            fallbackMessage = 'Baseline heuristic forecast (live model offline).';
          }
        }
      }

      const nextHistory = repo.listPredictionRuns({ season: season_, round, target, limit: 20 });

      return {
        prediction,
        history: nextHistory,
        provider: usedFallback
          ? {
              ...info,
              isMock: prediction.isMock,
              label: prediction.isMock
                ? 'Baseline heuristic (archived fallback)'
                : `Archived snapshot (${prediction.modelVersion})`,
            }
          : info,
        message:
          fallbackMessage ??
          (prediction.isMock
            ? 'Served by the built-in baseline heuristic. Connect your model to replace these numbers.'
            : null),
        meta: metaFrom(usedFallback ? 'STALE' : 'MISS', prediction.isMock ? 'mock' : 'derived'),
      };
    },
  };
}
