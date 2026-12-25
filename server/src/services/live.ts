import type {
  Interval,
  Lap,
  LiveSession,
  SessionDriver,
  SessionResultRow,
  Stint,
  TelemetrySeries,
  TrackOutlinePoint,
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

export interface TrackOutlinePayload {
  sessionKey: number | null;
  circuitShortName: string | null;
  driverNumber: number | null;
  lapNumber: number | null;
  points: TrackOutlinePoint[];
}

export interface LiveService {
  sessions: (year: number) => Promise<ServiceResult<LiveSession[]>>;
  summary: (sessionKey: number) => Promise<ServiceResult<LiveSessionSummary>>;
  drivers: (sessionKey: number) => Promise<ServiceResult<SessionDriver[]>>;
  laps: (sessionKey: number) => Promise<ServiceResult<Lap[]>>;
  telemetry: (
    sessionKey: number,
    driverNumber: number,
    lapNumber?: number
  ) => Promise<ServiceResult<TelemetrySeries>>;
  trackOutline: (year: number, dateIso: string, countryHint?: string) => Promise<ServiceResult<TrackOutlinePayload>>;
}

function normalizeTrackPoints(raw: { x: number; y: number }[], maxPoints = 150): TrackOutlinePoint[] {
  const valid = raw.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && !(p.x === 0 && p.y === 0));
  if (valid.length < 20) return [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of valid) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanX <= 1 || spanY <= 1) return [];

  const pad = 44;
  const box = 1000 - pad * 2;
  const scale = box / Math.max(spanX, spanY);
  const offX = pad + (box - spanX * scale) / 2;
  const offY = pad + (box - spanY * scale) / 2;

  const sampled: { x: number; y: number }[] = [];
  if (valid.length <= maxPoints) {
    sampled.push(...valid);
  } else {
    const step = (valid.length - 1) / (maxPoints - 1);
    for (let i = 0; i < maxPoints; i += 1) {
      const idx = Math.round(i * step);
      const pt = valid[idx];
      if (pt) sampled.push(pt);
    }
  }

  return sampled.map((p) => ({
    x: Math.round((offX + (p.x - minX) * scale) * 10) / 10,
    // Flip Y so north/map-up orientation reads naturally in SVG coordinates.
    y: Math.round((offY + (maxY - p.y) * scale) * 10) / 10,
  }));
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
        `openf1:summary:v2:${sessionKey}`,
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

    telemetry: async (sessionKey, driverNumber, lapNumber) => {
      const session = await findSession(sessionKey);
      const cacheKey =
        lapNumber !== undefined
          ? `openf1:telemetry:v2:${sessionKey}:${driverNumber}:lap:${lapNumber}`
          : `openf1:telemetry:v2:${sessionKey}:${driverNumber}`;

      const result = await cache.get<TelemetrySeries>(
        cacheKey,
        async () => {
          if (lapNumber === undefined) {
            return openf1.telemetry(sessionKey, driverNumber);
          }

          const lapsResult = await cache.get<Lap[]>(
            `openf1:laps:${sessionKey}`,
            () => openf1.laps(sessionKey),
            ttlFor(session)
          );
          const driverLaps = lapsResult.value
            .filter((entry) => entry.driverNumber === driverNumber)
            .sort((a, b) => a.lapNumber - b.lapNumber);
          const lap = driverLaps.find((entry) => entry.lapNumber === lapNumber);

          if (!lap || !lap.dateStart) {
            return {
              driverNumber,
              sessionKey,
              lapNumber,
              invalidSensorCount: 0,
              points: [],
              maxSpeed: 0,
              averageSpeed: 0,
              drsOpenPercent: 0,
              fullThrottlePercent: 0,
              downsampledFrom: 0,
            };
          }

          const startMs = Date.parse(lap.dateStart);
          if (!Number.isFinite(startMs)) {
            return {
              driverNumber,
              sessionKey,
              lapNumber,
              invalidSensorCount: 0,
              points: [],
              maxSpeed: 0,
              averageSpeed: 0,
              drsOpenPercent: 0,
              fullThrottlePercent: 0,
              downsampledFrom: 0,
            };
          }

          const nextLap = driverLaps.find((entry) => entry.lapNumber === lapNumber + 1);
          const durationMs = (lap.duration ?? 120) * 1000;
          let endMs = startMs + durationMs;
          if (nextLap?.dateStart) {
            const nextMs = Date.parse(nextLap.dateStart);
            if (Number.isFinite(nextMs) && nextMs > startMs && nextMs - startMs <= durationMs + 5_000) {
              endMs = nextMs;
            }
          }

          return openf1.telemetry(sessionKey, driverNumber, {
            fromIso: new Date(startMs).toISOString(),
            toIso: new Date(endMs).toISOString(),
            lapNumber,
          });
        },
        ttlFor(session)
      );
      return { value: result.value, meta: metaFrom(result.status, 'openf1') };
    },

    trackOutline: async (year, dateIso, countryHint) => {
      const empty: TrackOutlinePayload = {
        sessionKey: null,
        circuitShortName: null,
        driverNumber: null,
        lapNumber: null,
        points: [],
      };
      const targetMs = Date.parse(dateIso);
      if (!Number.isFinite(targetMs)) {
        return { value: empty, meta: metaFrom('MISS', 'openf1') };
      }

      const index = await indexOf(year);
      const threeDaysMs = 3 * 24 * 60 * 60_000;
      const hint = countryHint?.trim().toLowerCase() ?? '';
      const candidates = index.sessions
        .filter((s) => Math.abs(Date.parse(s.dateStart) - targetMs) <= threeDaysMs)
        .sort((a, b) => {
          const score = (s: LiveSession) => {
            let v = 0;
            if (s.type === 'Race' || s.name === 'Race') v += 10;
            else if (s.type === 'Qualifying' || s.name === 'Qualifying') v += 6;
            else if (/sprint/i.test(s.name)) v += 4;
            if (hint && (s.countryName.toLowerCase().includes(hint) || s.location.toLowerCase().includes(hint))) v += 2;
            return v;
          };
          return score(b) - score(a);
        });

      const match = candidates[0];
      if (!match) {
        return { value: empty, meta: metaFrom('MISS', 'openf1') };
      }

      const snapshot = repo?.readSessionSnapshot<TrackOutlinePayload>({
        sessionKey: match.sessionKey,
        kind: 'track-outline',
      });
      if (snapshot && snapshot.points.length >= 20) {
        return { value: snapshot, meta: metaFrom('HIT', 'openf1') };
      }

      try {
        const result = await cache.get<TrackOutlinePayload>(
          `openf1:track-outline:${match.sessionKey}`,
          async () => {
            const lapsResult = await cache.get<Lap[]>(
              `openf1:laps:${match.sessionKey}`,
              () => openf1.laps(match.sessionKey),
              HISTORICAL_TTL
            );
            const cleanLaps = lapsResult.value.filter(
              (l) => !l.isPitOutLap && l.duration !== null && l.duration >= 45 && l.duration <= 180 && Boolean(l.dateStart)
            );
            const preferred =
              cleanLaps.find((l) => l.lapNumber >= 8 && l.lapNumber <= 25) ??
              cleanLaps.find((l) => l.lapNumber >= 3) ??
              cleanLaps[0];
            if (!preferred || !preferred.dateStart || preferred.duration === null) {
              return {
                sessionKey: match.sessionKey,
                circuitShortName: match.circuitShortName,
                driverNumber: null,
                lapNumber: null,
                points: [],
              };
            }

            const startMs = Date.parse(preferred.dateStart);
            const endIso = new Date(startMs + preferred.duration * 1000).toISOString();
            const rawLoc = await openf1.location(match.sessionKey, preferred.driverNumber, {
              fromIso: preferred.dateStart,
              toIso: endIso,
            });
            const points = normalizeTrackPoints(rawLoc, 150);
            const payload: TrackOutlinePayload = {
              sessionKey: match.sessionKey,
              circuitShortName: match.circuitShortName,
              driverNumber: preferred.driverNumber,
              lapNumber: preferred.lapNumber,
              points,
            };
            if (points.length >= 20) {
              repo?.saveSessionSnapshot({
                sessionKey: match.sessionKey,
                kind: 'track-outline',
                payload,
              });
            }
            return payload;
          },
          HISTORICAL_TTL
        );
        return { value: result.value, meta: metaFrom(result.status, 'openf1') };
      } catch {
        return {
          value: {
            sessionKey: match.sessionKey,
            circuitShortName: match.circuitShortName,
            driverNumber: null,
            lapNumber: null,
            points: [],
          },
          meta: metaFrom('MISS', 'openf1'),
        };
      }
    },
  };
}
