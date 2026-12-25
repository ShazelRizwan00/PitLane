import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import {
  CalendarResponseSchema,
  ConstructorStandingsResponseSchema,
  DriverStandingsResponseSchema,
  HealthResponseSchema,
  ResultsResponseSchema,
  SeasonResultsResponseSchema,
  SeasonStatsResponseSchema,
  SessionSummaryResponseSchema,
  SessionsResponseSchema,
  TelemetryResponseSchema,
  TrackOutlineResponseSchema,
  type CalendarResponse,
  type ConstructorStandingsResponse,
  type DriverStandingsResponse,
  type HealthResponse,
  type ResultsResponse,
  type SeasonResultsResponse,
  type SeasonStatsResponse,
  type SessionSummaryResponse,
  type SessionsResponse,
  type TelemetryResponse,
  type TrackOutlineResponse,
} from '@shared/schemas';
import {
  PredictionApiResponseSchema,
  type PredictionApiResponse,
  type PredictionTarget,
} from '@shared/prediction';
import { apiGet } from './http';

export const SEASON = Number(import.meta.env.VITE_SEASON ?? 2026);

export const queryKeys = {
  calendar: (season: number) => ['calendar', season] as const,
  seasonResults: (season: number) => ['season-results', season] as const,
  driverStandings: (season: number) => ['standings-drivers', season] as const,
  constructorStandings: (season: number) => ['standings-constructors', season] as const,
  seasonStats: (season: number) => ['season-stats', season] as const,
  results: (season: number, round: number) => ['results', season, round] as const,
  sessions: (year: number) => ['sessions', year] as const,
  sessionSummary: (key: number) => ['session-summary', key] as const,
  telemetry: (key: number, driver: number, lap?: number | null) =>
    ['telemetry', key, driver, lap ?? 'all'] as const,
  trackOutline: (year: number, date: string) => ['track-outline', year, date] as const,
  prediction: (season: number, round: number, target: PredictionTarget) =>
    ['prediction', season, round, target] as const,
  health: () => ['health'] as const,
};

export function useCalendar(season = SEASON): UseQueryResult<CalendarResponse> {
  return useQuery({
    queryKey: queryKeys.calendar(season),
    queryFn: ({ signal }) => apiGet(`/season/${season}/calendar`, CalendarResponseSchema, { signal }),
  });
}

export function useSeasonResults(season = SEASON): UseQueryResult<SeasonResultsResponse> {
  return useQuery({
    queryKey: queryKeys.seasonResults(season),
    queryFn: ({ signal }) => apiGet(`/season/${season}/results`, SeasonResultsResponseSchema, { signal }),
  });
}

export function useDriverStandings(season = SEASON): UseQueryResult<DriverStandingsResponse> {
  return useQuery({
    queryKey: queryKeys.driverStandings(season),
    queryFn: ({ signal }) =>
      apiGet(`/season/${season}/standings/drivers`, DriverStandingsResponseSchema, { signal }),
  });
}

export function useConstructorStandings(season = SEASON): UseQueryResult<ConstructorStandingsResponse> {
  return useQuery({
    queryKey: queryKeys.constructorStandings(season),
    queryFn: ({ signal }) =>
      apiGet(`/season/${season}/standings/constructors`, ConstructorStandingsResponseSchema, { signal }),
  });
}

export function useSeasonStats(season = SEASON): UseQueryResult<SeasonStatsResponse> {
  return useQuery({
    queryKey: queryKeys.seasonStats(season),
    queryFn: ({ signal }) => apiGet(`/season/${season}/stats`, SeasonStatsResponseSchema, { signal }),
  });
}

export function useRaceResults(season = SEASON, round: number | null): UseQueryResult<ResultsResponse> {
  return useQuery({
    queryKey: queryKeys.results(season, round ?? 0),
    enabled: round !== null && round > 0,
    queryFn: ({ signal }) =>
      apiGet(`/season/${season}/round/${round}/results`, ResultsResponseSchema, { signal }),
  });
}

export function useSessions(year = SEASON): UseQueryResult<SessionsResponse> {
  return useQuery({
    queryKey: queryKeys.sessions(year),
    queryFn: ({ signal }) => apiGet(`/live/sessions?year=${year}`, SessionsResponseSchema, { signal }),
    staleTime: 90_000,
  });
}

export function useSessionSummary(sessionKey: number | null): UseQueryResult<SessionSummaryResponse> {
  return useQuery({
    queryKey: queryKeys.sessionSummary(sessionKey ?? 0),
    enabled: sessionKey !== null,
    queryFn: ({ signal }) =>
      apiGet(`/live/session/${sessionKey}/summary`, SessionSummaryResponseSchema, { signal }),
    refetchInterval: (query) => {
      const data = query.state.data;
      if (!data) return false;
      return data.session.isLive ? 15_000 : false;
    },
    refetchIntervalInBackground: false,
    staleTime: 15_000,
  });
}

export function useTelemetry(
  sessionKey: number | null,
  driverNumber: number | null,
  lapNumber?: number | null
): UseQueryResult<TelemetryResponse> {
  const hasLap = lapNumber !== undefined && lapNumber !== null && lapNumber > 0;
  return useQuery({
    queryKey: queryKeys.telemetry(sessionKey ?? 0, driverNumber ?? 0, lapNumber),
    enabled:
      sessionKey !== null &&
      driverNumber !== null &&
      (lapNumber === undefined || hasLap),
    queryFn: ({ signal }) =>
      apiGet(
        `/live/session/${sessionKey}/telemetry?driver=${driverNumber}${hasLap ? `&lap=${lapNumber}` : ''}`,
        TelemetryResponseSchema,
        { signal }
      ),
    staleTime: 60_000,
  });
}

export function usePrediction(
  season = SEASON,
  round: number | null,
  target: PredictionTarget = 'race'
): UseQueryResult<PredictionApiResponse> {
  return useQuery({
    queryKey: queryKeys.prediction(season, round ?? 0, target),
    enabled: round !== null && round > 0,
    queryFn: ({ signal }) =>
      apiGet(`/predictions/${season}/${round}?target=${target}`, PredictionApiResponseSchema, {
        signal,
      }),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

export function useTrackOutline(
  year: number,
  date: string | null,
  country?: string,
  enabled = true
): UseQueryResult<TrackOutlineResponse> {
  return useQuery({
    queryKey: queryKeys.trackOutline(year, date ?? ''),
    enabled: enabled && Boolean(date),
    queryFn: ({ signal }) =>
      apiGet(
        `/live/track-outline?year=${year}&date=${encodeURIComponent(date ?? '')}${country ? `&country=${encodeURIComponent(country)}` : ''}`,
        TrackOutlineResponseSchema,
        { signal }
      ),
    staleTime: Infinity,
    retry: 0,
  });
}

export function useHealth(): UseQueryResult<HealthResponse> {
  return useQuery({
    queryKey: queryKeys.health(),
    queryFn: ({ signal }) => apiGet('/health', HealthResponseSchema, { signal }),
    refetchInterval: 60_000,
    retry: 0,
  });
}
