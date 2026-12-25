import type {
  ConstructorStanding,
  DriverStanding,
  Race,
  RaceResult,
  RawConstructorStanding,
  RawDriverStanding,
  RawMRData,
  RawRace,
  SeasonRoundResults,
} from '../../../shared/src/index';
import { mapRawConstructorStanding, mapRawDriverStanding, mapRawRace, mapRawResult } from '../../../shared/src/mappers';
import { ApiError } from '../lib/errors';
import { fetchJson } from '../lib/http';
import type { AppConfig } from '../config';

export type StandingsCore<T> = Omit<T, 'podiums' | 'pointsHistory'>;

export interface DriverStandingsPayload {
  season: number;
  round: number;
  standings: StandingsCore<DriverStanding>[];
}

export interface ConstructorStandingsPayload {
  season: number;
  round: number;
  standings: StandingsCore<ConstructorStanding>[];
}

export interface JolpicaClient {
  calendar: (season: number) => Promise<Race[]>;
  results: (season: number, round: number) => Promise<{ race: Race; results: RaceResult[] }>;
  seasonResults: (season: number) => Promise<SeasonRoundResults[]>;
  seasonSprints: (season: number) => Promise<SeasonRoundResults[]>;
  driverStandings: (season: number) => Promise<DriverStandingsPayload>;
  constructorStandings: (season: number) => Promise<ConstructorStandingsPayload>;
}

function mrdData(payload: unknown): RawMRData {
  if (typeof payload !== 'object' || payload === null) {
    throw new ApiError('UPSTREAM_ERROR', 'Unexpected payload from the F1 results service.');
  }
  const data = (payload as { MRData?: unknown }).MRData;
  if (typeof data !== 'object' || data === null) {
    throw new ApiError('UPSTREAM_ERROR', 'Unexpected payload from the F1 results service.');
  }
  return data as RawMRData;
}

function parseIntOr(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export function createJolpicaClient(config: AppConfig): JolpicaClient {
  const base = config.JOLPICA_BASE_URL.replace(/\/+$/, '');
  const fetchOptions = { timeoutMs: config.UPSTREAM_TIMEOUT_MS, retries: config.UPSTREAM_RETRIES };

  const getAll = async <T>(endpoint: string): Promise<T> =>
    fetchJson<T>(`${base}${endpoint}`, fetchOptions);

  return {
    calendar: async (season) => {
      const data = mrdData(await getAll(`/${season}/races.json?limit=100`));
      const races = data.RaceTable?.Races;
      if (!Array.isArray(races)) {
        throw new ApiError('NOT_FOUND', `No calendar found for the ${season} season.`);
      }
      return races.map((race: RawRace) => mapRawRace(race));
    },

    results: async (season, round) => {
      const data = mrdData(await getAll(`/${season}/${round}/results.json?limit=100`));
      const race = data.RaceTable?.Races?.[0];
      if (!race) {
        throw new ApiError('NOT_FOUND', `No classification exists for round ${round} of ${season}.`);
      }
      return {
        race: mapRawRace(race),
        results: (race.Results ?? []).map(mapRawResult),
      };
    },

    seasonResults: async (season) => {
      const firstPage = mrdData(await getAll(`/${season}/results.json?limit=100&offset=0`));
      const total = parseIntOr(firstPage.total, 0);
      const races: RawRace[] = [...(firstPage.RaceTable?.Races ?? [])];

      if (total > 100) {
        const pagesNeeded = Math.ceil(total / 100);
        const pages = await Promise.all(
          Array.from({ length: pagesNeeded - 1 }, (_, index) =>
            getAll<{ MRData: RawMRData }>(`/${season}/results.json?limit=100&offset=${(index + 1) * 100}`)
          )
        );
        for (const page of pages) {
          const pageData = mrdData(page);
          races.push(...(pageData.RaceTable?.Races ?? []));
        }
      }

      const byRound = new Map<number, SeasonRoundResults>();
      for (const rawRace of races) {
        const round = parseIntOr(rawRace.round, 1);
        const existing = byRound.get(round);
        const results = (rawRace.Results ?? []).map(mapRawResult);
        if (existing) {
          existing.results = [...existing.results, ...results];
        } else {
          byRound.set(round, { round, raceName: rawRace.raceName, results });
        }
      }
      return [...byRound.values()].sort((a, b) => a.round - b.round);
    },

    seasonSprints: async (season) => {
      try {
        const firstPage = mrdData(await getAll(`/${season}/sprint.json?limit=100&offset=0`));
        const total = parseIntOr(firstPage.total, 0);
        const races: RawRace[] = [...(firstPage.RaceTable?.Races ?? [])];
        if (races.length === 0) return [];

        if (total > 100) {
          const pagesNeeded = Math.ceil(total / 100);
          const pages = await Promise.all(
            Array.from({ length: pagesNeeded - 1 }, (_, index) =>
              getAll<{ MRData: RawMRData }>(`/${season}/sprint.json?limit=100&offset=${(index + 1) * 100}`)
            )
          );
          for (const page of pages) {
            const pageData = mrdData(page);
            races.push(...(pageData.RaceTable?.Races ?? []));
          }
        }

        const byRound = new Map<number, SeasonRoundResults>();
        for (const rawRace of races) {
          const round = parseIntOr(rawRace.round, 1);
          const existing = byRound.get(round);
          const sprintRows = (rawRace.SprintResults ?? rawRace.Results ?? []).map(mapRawResult);
          if (existing) {
            existing.results = [...existing.results, ...sprintRows];
          } else {
            byRound.set(round, { round, raceName: rawRace.raceName, results: sprintRows });
          }
        }
        return [...byRound.values()].sort((a, b) => a.round - b.round);
      } catch {
        return [];
      }
    },

    driverStandings: async (season) => {
      const data = mrdData(await getAll(`/${season}/driverstandings.json?limit=100`));
      const list = data.StandingsTable?.StandingsLists?.[0];
      if (!list?.DriverStandings) {
        throw new ApiError('NOT_FOUND', `No driver standings available for ${season}.`);
      }
      return {
        season: parseIntOr(list.season, season),
        round: parseIntOr(list.round, 0),
        standings: list.DriverStandings.map((standing: RawDriverStanding) => mapRawDriverStanding(standing)),
      };
    },

    constructorStandings: async (season) => {
      const data = mrdData(await getAll(`/${season}/constructorstandings.json?limit=100`));
      const list = data.StandingsTable?.StandingsLists?.[0];
      if (!list?.ConstructorStandings) {
        throw new ApiError('NOT_FOUND', `No constructor standings available for ${season}.`);
      }
      return {
        season: parseIntOr(list.season, season),
        round: parseIntOr(list.round, 0),
        standings: list.ConstructorStandings.map((standing: RawConstructorStanding) =>
          mapRawConstructorStanding(standing)
        ),
      };
    },
  };
}
