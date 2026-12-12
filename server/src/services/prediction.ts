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
import type { SeasonService } from './season';
import { metaFrom } from './season';
import type { SourceMeta } from '../../../shared/src/schemas';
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
    const [calendar, results, standings, seasonResults] = await Promise.all([
      season.calendar(season_),
      season.results(season_, round).catch(() => null),
      season.driverStandings(season_),
      season.seasonResults(season_),
    ]);

    const race = calendar.value.find((candidate) => candidate.round === round);
    if (!race) throw notFound(`Round ${round} does not exist in the ${season_} calendar.`);

    const recentFormByDriver = new Map<string, number[]>();
    for (const completed of [...seasonResults.value].sort((a, b) => a.round - b.round)) {
      for (const entry of completed.results) {
        const series = recentFormByDriver.get(entry.driver.id) ?? [];
        series.push(entry.position);
        recentFormByDriver.set(entry.driver.id, series);
      }
    }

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
        points: standing.points,
        wins: standing.wins,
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
      const history = repo.listPredictionRuns({ season: season_, round, target, limit: 8 });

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

      if (cached && !force) {
        prediction = cached;
      } else {
        prediction = await provider.predict(request);
        cache.set(cacheKey, prediction, RESULT_TTL);
        repo.savePredictionRun({ requestHash: hash, result: prediction });
      }

      const nextHistory = repo.listPredictionRuns({ season: season_, round, target, limit: 8 });

      return {
        prediction,
        history: nextHistory,
        provider: info,
        message: prediction.isMock
          ? 'Served by the built-in baseline heuristic. Connect your model to replace these numbers.'
          : null,
        meta: metaFrom('MISS', prediction.isMock ? 'mock' : 'derived'),
      };
    },
  };
}
