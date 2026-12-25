import type {
  ConstructorStanding,
  DriverStanding,
  Race,
  RaceResult,
  SeasonRoundResults,
  SeasonStats,
  SourceMeta,
} from '../../../shared/src/index';
import {
  computeSeasonStats,
  countConstructorPodiums,
  countPodiums,
  cumulativePoints,
} from '../../../shared/src/stats';
import { TtlCache } from '../cache/ttl';
import type { JolpicaClient } from '../upstream/jolpica';

export interface SeasonServiceDeps {
  cache: TtlCache;
  jolpica: JolpicaClient;
}

export interface ServiceResult<T> {
  value: T;
  meta: SourceMeta;
}

export const TTL = {
  calendar: 10 * 60_000,
  standings: 5 * 60_000,
  results: 6 * 60 * 60_000,
  seasonResults: 30 * 60_000,
  stats: 10 * 60_000,
} as const;

export function metaFrom(status: 'HIT' | 'MISS' | 'STALE', provider: SourceMeta['provider']): SourceMeta {
  return {
    provider,
    fetchedAt: new Date().toISOString(),
    cached: status !== 'MISS',
    stale: status === 'STALE',
  };
}

export interface SeasonService {
  calendar: (season: number) => Promise<ServiceResult<Race[]>>;
  results: (season: number, round: number) => Promise<ServiceResult<{ race: Race; results: RaceResult[] }>>;
  seasonResults: (season: number) => Promise<ServiceResult<SeasonRoundResults[]>>;
  seasonSprints: (season: number) => Promise<ServiceResult<SeasonRoundResults[]>>;
  driverStandings: (
    season: number
  ) => Promise<ServiceResult<{ season: number; round: number; standings: DriverStanding[] }>>;
  constructorStandings: (
    season: number
  ) => Promise<ServiceResult<{ season: number; round: number; standings: ConstructorStanding[] }>>;
  stats: (season: number) => Promise<ServiceResult<SeasonStats>>;
}

export function createSeasonService({ cache, jolpica }: SeasonServiceDeps): SeasonService {
  const calendar = async (season: number): Promise<ServiceResult<Race[]>> => {
    const result = await cache.get<Race[]>(`calendar:${season}`, () => jolpica.calendar(season), TTL.calendar);
    return { value: result.value, meta: metaFrom(result.status, 'jolpica') };
  };

  const seasonResults = async (season: number): Promise<ServiceResult<SeasonRoundResults[]>> => {
    const result = await cache.get<SeasonRoundResults[]>(
      `season-results:${season}`,
      () => jolpica.seasonResults(season),
      TTL.seasonResults
    );
    return { value: result.value, meta: metaFrom(result.status, 'jolpica') };
  };

  const seasonSprints = async (season: number): Promise<ServiceResult<SeasonRoundResults[]>> => {
    const result = await cache.get<SeasonRoundResults[]>(
      `sprint-results:${season}`,
      () => jolpica.seasonSprints(season),
      TTL.seasonResults
    );
    return { value: result.value, meta: metaFrom(result.status, 'jolpica') };
  };

  const loadRoundsForHistory = async (
    season: number
  ): Promise<{ rounds: SeasonRoundResults[]; sprints: SeasonRoundResults[] }> => {
    const [rounds, sprints] = await Promise.all([
      seasonResults(season).then((r) => r.value).catch(() => []),
      seasonSprints(season).then((r) => r.value).catch(() => []),
    ]);
    return { rounds, sprints };
  };

  const driverStandings = async (season: number) => {
    const result = await cache.get(
      `driver-standings:${season}`,
      () => jolpica.driverStandings(season),
      TTL.standings
    );
    const { rounds, sprints } = await loadRoundsForHistory(season);
    const history = cumulativePoints(rounds, (entry) => entry.driver.id, sprints);

    const standings: DriverStanding[] = result.value.standings.map((standing) => ({
      ...standing,
      podiums: countPodiums(rounds, standing.driver.id),
      pointsHistory: history.get(standing.driver.id) ?? [],
    }));

    return {
      value: { season: result.value.season, round: result.value.round, standings },
      meta: metaFrom(result.status, 'jolpica'),
    };
  };

  const constructorStandings = async (season: number) => {
    const result = await cache.get(
      `constructor-standings:${season}`,
      () => jolpica.constructorStandings(season),
      TTL.standings
    );
    const { rounds, sprints } = await loadRoundsForHistory(season);
    const history = cumulativePoints(rounds, (entry) => entry.constructor.id, sprints);

    const standings: ConstructorStanding[] = result.value.standings.map((standing) => ({
      ...standing,
      podiums: countConstructorPodiums(rounds, standing.constructor.id),
      pointsHistory: history.get(standing.constructor.id) ?? [],
    }));

    return {
      value: { season: result.value.season, round: result.value.round, standings },
      meta: metaFrom(result.status, 'jolpica'),
    };
  };

  const results = async (season: number, round: number) => {
    const result = await cache.get(
      `results:${season}:${round}`,
      () => jolpica.results(season, round),
      TTL.results
    );
    return { value: result.value, meta: metaFrom(result.status, 'jolpica') };
  };

  const stats = async (season: number): Promise<ServiceResult<SeasonStats>> => {
    const result = await cache.get<SeasonStats>(
      `stats:${season}`,
      async () => {
        const [calendarValue, resultsValue, drivers, constructors] = await Promise.all([
          calendar(season),
          seasonResults(season),
          driverStandings(season),
          constructorStandings(season),
        ]);

        return computeSeasonStats({
          season,
          round: drivers.value.round,
          calendar: calendarValue.value,
          results: resultsValue.value,
          drivers: drivers.value.standings.map((standing) => ({
            id: standing.driver.id,
            name: standing.driver.fullName,
            points: standing.points,
          })),
          constructors: constructors.value.standings.map((standing) => ({
            id: standing.constructor.id,
            name: standing.constructor.name,
            points: standing.points,
          })),
        });
      },
      TTL.stats
    );
    return { value: result.value, meta: metaFrom(result.status, 'derived') };
  };

  return { calendar, results, seasonResults, seasonSprints, driverStandings, constructorStandings, stats };
}
