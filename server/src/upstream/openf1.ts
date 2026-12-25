import type {
  Interval,
  Lap,
  LiveSession,
  OpenF1CarData,
  OpenF1Driver,
  OpenF1Interval,
  OpenF1Lap,
  OpenF1Session,
  OpenF1SessionResult,
  OpenF1Stint,
  OpenF1Weather,
  SessionDriver,
  SessionResultRow,
  Stint,
  TelemetryPoint,
  TelemetrySeries,
  Weather,
} from '../../../shared/src/index';
import {
  isRankedSessionResult,
  latestIntervalsPerDriver,
  mapOpenF1Driver,
  mapOpenF1Lap,
  mapOpenF1Session,
  mapOpenF1SessionResult,
  mapOpenF1Stint,
  mapOpenF1Weather,
  parseLapsDown,
  sanitizePercentSensor,
} from '../../../shared/src/mappers';
import { downsampleLttb } from '../../../shared/src/downsample';
import { ApiError } from '../lib/errors';
import { fetchJson } from '../lib/http';
import type { AppConfig } from '../config';

export interface OpenF1Client {
  /** True when a subscription key is present, which unlocks real-time responses. */
  readonly hasRealtimeKey: boolean;
  sessions: (year: number) => Promise<LiveSession[]>;
  drivers: (sessionKey: number) => Promise<SessionDriver[]>;
  laps: (sessionKey: number) => Promise<Lap[]>;
  intervals: (sessionKey: number) => Promise<Interval[]>;
  stints: (sessionKey: number) => Promise<Stint[]>;
  weather: (sessionKey: number) => Promise<Weather | null>;
  sessionResult: (sessionKey: number) => Promise<SessionResultRow[]>;
  telemetry: (
    sessionKey: number,
    driverNumber: number,
    range?: { fromIso: string; toIso: string; lapNumber?: number }
  ) => Promise<TelemetrySeries>;
  location: (
    sessionKey: number,
    driverNumber: number,
    range: { fromIso: string; toIso: string }
  ) => Promise<{ x: number; y: number; date: string }[]>;
}

function asArray<T>(payload: unknown, label: string): T[] {
  if (!Array.isArray(payload)) {
    throw new ApiError('UPSTREAM_ERROR', `Unexpected payload from the telemetry service (${label}).`);
  }
  return payload as T[];
}

export function createOpenF1Client(config: AppConfig): OpenF1Client {
  const base = config.OPENF1_BASE_URL.replace(/\/+$/, '');
  const hasRealtimeKey = Boolean(config.OPENF1_API_KEY && config.OPENF1_API_KEY.length > 0);

  const get = async <T>(path: string): Promise<T> =>
    fetchJson<T>(`${base}${path}`, {
      timeoutMs: config.UPSTREAM_TIMEOUT_MS,
      retries: config.UPSTREAM_RETRIES,
      headers: hasRealtimeKey ? { Authorization: `Bearer ${config.OPENF1_API_KEY}` } : {},
    });

  return {
    hasRealtimeKey,

    sessions: async (year) => {
      const rows = asArray<OpenF1Session>(
        await get(`/sessions?year=${year}`),
        'sessions'
      );
      return rows
        .map((row) => mapOpenF1Session(row))
        .sort((a, b) => b.dateStart.localeCompare(a.dateStart));
    },

    drivers: async (sessionKey) => {
      const rows = asArray<OpenF1Driver>(await get(`/drivers?session_key=${sessionKey}`), 'drivers');
      return rows.map(mapOpenF1Driver).sort((a, b) => a.number - b.number);
    },

    laps: async (sessionKey) => {
      const rows = asArray<OpenF1Lap>(await get(`/laps?session_key=${sessionKey}`), 'laps');
      return rows
        .map(mapOpenF1Lap)
        .sort((a, b) => a.driverNumber - b.driverNumber || a.lapNumber - b.lapNumber);
    },

    intervals: async (sessionKey) => {
      const rows = asArray<OpenF1Interval>(await get(`/intervals?session_key=${sessionKey}`), 'intervals');
      return latestIntervalsPerDriver(rows).sort((a, b) => {
        // Lead-lap cars with numeric gaps come first (leader 0 at top).
        if (a.gapToLeader !== null && b.gapToLeader !== null) return a.gapToLeader - b.gapToLeader;
        if (a.gapToLeader !== null) return -1;
        if (b.gapToLeader !== null) return 1;
        // Lapped cars follow in ascending lap-down order.
        const aLaps = parseLapsDown(a.gapToLeaderLabel);
        const bLaps = parseLapsDown(b.gapToLeaderLabel);
        if (aLaps !== null && bLaps !== null) return aLaps - bLaps || a.driverNumber - b.driverNumber;
        if (aLaps !== null) return -1;
        if (bLaps !== null) return 1;
        // Retired / unknown gaps always sort last.
        return a.driverNumber - b.driverNumber;
      });
    },

    stints: async (sessionKey) => {
      const rows = asArray<OpenF1Stint>(await get(`/stints?session_key=${sessionKey}`), 'stints');
      return rows
        .map(mapOpenF1Stint)
        .sort((a, b) => a.driverNumber - b.driverNumber || a.stintNumber - b.stintNumber);
    },

    weather: async (sessionKey) => {
      const rows = asArray<OpenF1Weather>(await get(`/weather?session_key=${sessionKey}`), 'weather');
      const latest = rows.sort((a, b) => a.date.localeCompare(b.date)).at(-1);
      return latest ? mapOpenF1Weather(latest) : null;
    },

    sessionResult: async (sessionKey) => {
      const rows = asArray<OpenF1SessionResult>(
        await get(`/session_result?session_key=${sessionKey}`),
        'session_result'
      );
      const statusRank = (row: SessionResultRow): number => {
        if (row.position !== null) return 0;
        if (row.dnf) return 1;
        if (row.dns) return 2;
        if (row.dsq) return 3;
        return 4;
      };
      return rows
        .filter(isRankedSessionResult)
        .map(mapOpenF1SessionResult)
        .sort((a, b) => {
          const rankDiff = statusRank(a) - statusRank(b);
          if (rankDiff !== 0) return rankDiff;
          if (a.position !== null && b.position !== null) return a.position - b.position;
          return b.numberOfLaps - a.numberOfLaps || a.driverNumber - b.driverNumber;
        });
    },

    telemetry: async (sessionKey, driverNumber, range) => {
      const queryPath = range
        ? `/car_data?session_key=${sessionKey}&driver_number=${driverNumber}&date>=${encodeURIComponent(range.fromIso)}&date<=${encodeURIComponent(range.toIso)}`
        : `/car_data?session_key=${sessionKey}&driver_number=${driverNumber}`;
      const rows = asArray<OpenF1CarData>(await get(queryPath), 'car_data');

      if (rows.length === 0) {
        return {
          driverNumber,
          sessionKey,
          lapNumber: range?.lapNumber ?? null,
          invalidSensorCount: 0,
          points: [],
          maxSpeed: 0,
          averageSpeed: 0,
          drsOpenPercent: 0,
          fullThrottlePercent: 0,
          downsampledFrom: 0,
        };
      }

      const ordered = [...rows].sort((a, b) => a.date.localeCompare(b.date));
      const startMs = new Date(ordered[0]?.date ?? '').getTime();
      const withTime = ordered.map((row) => ({
        row,
        t: Math.max(0, (new Date(row.date).getTime() - startMs) / 1000),
      }));

      // Preserve raw ~3.7 Hz samples for per-lap views (never downsample <= 1200 points).
      const sampled =
        range !== undefined || withTime.length <= 1200
          ? withTime
          : downsampleLttb(
              withTime,
              config.TELEMETRY_MAX_POINTS,
              (entry) => entry.t,
              (entry) => entry.row.speed ?? 0
            );

      let invalidSensorCount = 0;
      const points: TelemetryPoint[] = sampled.map((entry) => {
        const throttle = sanitizePercentSensor(entry.row.throttle);
        const brake = sanitizePercentSensor(entry.row.brake);
        if (throttle.invalid || brake.invalid) invalidSensorCount += 1;
        return {
          t: Math.round(entry.t * 1000) / 1000,
          date: entry.row.date,
          speed: entry.row.speed ?? 0,
          throttle: throttle.value,
          brake: brake.value,
          gear: entry.row.n_gear ?? 0,
          drs: entry.row.drs ?? 0,
          rpm: entry.row.rpm ?? 0,
        };
      });

      const speedSum = ordered.reduce((total, row) => total + (row.speed ?? 0), 0);
      const drsSamples = ordered.filter((row) => row.drs !== null && row.drs !== undefined);
      const drsOpen = drsSamples.filter((row) => [10, 12, 14].includes(row.drs ?? 0)).length;
      const validThrottleSamples = ordered
        .map((row) => sanitizePercentSensor(row.throttle))
        .filter((entry) => !entry.invalid);
      const fullThrottle = validThrottleSamples.filter((entry) => entry.value >= 95).length;

      return {
        driverNumber,
        sessionKey,
        lapNumber: range?.lapNumber ?? null,
        invalidSensorCount,
        points,
        maxSpeed: ordered.reduce((max, row) => Math.max(max, row.speed ?? 0), 0),
        averageSpeed: Math.round(speedSum / ordered.length),
        drsOpenPercent: drsSamples.length > 0 ? Math.round((drsOpen / drsSamples.length) * 100) : 0,
        fullThrottlePercent:
          validThrottleSamples.length > 0
            ? Math.round((fullThrottle / validThrottleSamples.length) * 100)
            : 0,
        downsampledFrom: ordered.length,
      };
    },

    location: async (sessionKey, driverNumber, range) => {
      const path = `/location?session_key=${sessionKey}&driver_number=${driverNumber}&date>=${encodeURIComponent(range.fromIso)}&date<=${encodeURIComponent(range.toIso)}`;
      const rows = asArray<{ x?: number | null; y?: number | null; date?: string | null }>(
        await get(path),
        'location'
      );
      return rows
        .filter(
          (r): r is { x: number; y: number; date: string } =>
            typeof r.x === 'number' &&
            Number.isFinite(r.x) &&
            typeof r.y === 'number' &&
            Number.isFinite(r.y) &&
            typeof r.date === 'string'
        )
        .map((r) => ({ x: r.x, y: r.y, date: r.date }));
    },
  };
}
