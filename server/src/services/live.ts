import type {
  Interval,
  Lap,
  LiveSession,
  SessionDriver,
  SessionResultRow,
  Stint,
  TelemetrySeries,
  Weather,
} from '../../../shared/src/index';
import { TtlCache } from '../cache/ttl';
import type { Repo } from '../db/repo';
import { ApiError, notFound } from '../lib/errors';
import type { OpenF1Client } from '../upstream/openf1';
import { metaFrom, type ServiceResult } from './season';

export interface LiveSessionSummary {
  session: LiveSession;
  drivers: SessionDriver[];
  laps: Lap[];
  intervals: Interval[];
  stints: Stint[];
  weather: Weather | null;
  result: SessionResultRow[];
}

export interface LiveService {
  sessions: (year: number) => Promise<ServiceResult<LiveSession[]>>;
  summary: (sessionKey: number) => Promise<ServiceResult<LiveSessionSummary>>;
  drivers: (sessionKey: number) => Promise<ServiceResult<SessionDriver[]>>;
  laps: (sessionKey: number) => Promise<ServiceResult<Lap[]>>;
  telemetry: (sessionKey: number, driverNumber: number) => Promise<ServiceResult<TelemetrySeries>>;
}

const HISTORICAL_TTL = 24 * 60 * 60_000;
const LIVE_TTL = 15_000;
const SESSION_INDEX_TTL = 90_000;

export function createLiveService(openf1: OpenF1Client, cache: TtlCache, repo?: Repo): LiveService {
  const indexOf = async (year: number): Promise<{ sessions: LiveSession[]; status: 'HIT' | 'MISS' | 'STALE' }> => {
    const result = await cache.get<LiveSession[]>(
      `openf1:sessions:${year}`,
      () => openf1.sessions(year),
      SESSION_INDEX_TTL
    );
    return { sessions: result.value, status: result.status };
  };

  const findSession = async (sessionKey: number): Promise<LiveSession> => {
    const years = [new Date().getUTCFullYear(), new Date().getUTCFullYear() - 1];
    try {
      for (const year of years) {
        const index = await indexOf(year);
        const match = index.sessions.find((session) => session.sessionKey === sessionKey);
        if (match) return match;
      }
    } catch (error) {
      // Session index unavailable: a stored snapshot still knows its session.
      const snapshot = repo?.readSessionSnapshot<LiveSessionSummary>({ sessionKey, kind: 'summary' });
      if (snapshot) return snapshot.session;
      throw error;
    }
    throw notFound(`No session found for session_key ${sessionKey}.`);
  };

  const ttlFor = (session: LiveSession): number => {
    if (session.isLive) return openf1.hasRealtimeKey ? LIVE_TTL : 60_000;
    return HISTORICAL_TTL;
  };

  return {
    sessions: async (year) => {
      const index = await indexOf(year);
      return { value: index.sessions, meta: metaFrom(index.status, 'openf1') };
    },

    summary: async (sessionKey) => {
      const session = await findSession(sessionKey);
      let result;
      try {
        result = await cache.get<LiveSessionSummary>(
        `openf1:summary:${sessionKey}`,
        async () => {
          const [drivers, laps, intervals, stints, weather, sessionResult] = await Promise.all([
            openf1.drivers(sessionKey).catch(() => []),
            openf1.laps(sessionKey).catch(() => []),
            openf1.intervals(sessionKey).catch(() => []),
            openf1.stints(sessionKey).catch(() => []),
            openf1.weather(sessionKey).catch(() => null),
            openf1.sessionResult(sessionKey).catch(() => []),
          ]);

          if (drivers.length === 0 && laps.length === 0) {
            throw new ApiError(
              'NOT_FOUND',
              'No timing data is published for this session yet.',
              `session_key ${sessionKey}`
            );
          }

          const payload: LiveSessionSummary = {
            session,
            drivers,
            laps,
            intervals,
            stints,
            weather,
            result: sessionResult,
          };
          repo?.saveSessionSnapshot({ sessionKey, kind: 'summary', payload });
          return payload;
        },
        ttlFor(session)
        );
      } catch (error) {
        // Upstream is down: fall back to the last snapshot we stored so the
        // page still shows a real session, clearly marked stale.
        const snapshot = repo?.readSessionSnapshot<LiveSessionSummary>({ sessionKey, kind: 'summary' });
        if (snapshot) {
          return {
            value: snapshot,
            meta: { ...metaFrom('MISS', 'openf1'), cached: true, stale: true },
          };
        }
        throw error;
      }

      return { value: result.value, meta: metaFrom(result.status, 'openf1') };
    },

    drivers: async (sessionKey) => {
      await findSession(sessionKey);
      const result = await cache.get<SessionDriver[]>(
        `openf1:drivers:${sessionKey}`,
        () => openf1.drivers(sessionKey),
        HISTORICAL_TTL
      );
      return { value: result.value, meta: metaFrom(result.status, 'openf1') };
    },

    laps: async (sessionKey) => {
      const session = await findSession(sessionKey);
      const result = await cache.get<Lap[]>(
        `openf1:laps:${sessionKey}`,
        () => openf1.laps(sessionKey),
        ttlFor(session)
      );
      return { value: result.value, meta: metaFrom(result.status, 'openf1') };
    },

    telemetry: async (sessionKey, driverNumber) => {
      const session = await findSession(sessionKey);
      const result = await cache.get<TelemetrySeries>(
        `openf1:telemetry:${sessionKey}:${driverNumber}`,
        () => openf1.telemetry(sessionKey, driverNumber),
        ttlFor(session)
      );
      return { value: result.value, meta: metaFrom(result.status, 'openf1') };
    },
  };
}
