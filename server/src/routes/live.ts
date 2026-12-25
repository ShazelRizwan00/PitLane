import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  SessionDriversResponseSchema,
  SessionLapsResponseSchema,
  SessionSummaryResponseSchema,
  SessionsResponseSchema,
  TelemetryResponseSchema,
  TrackOutlineResponseSchema,
} from '../../../shared/src/schemas';
import type { LiveService } from '../services/live';
import type { AppConfig } from '../config';
import { ApiError } from '../lib/errors';
import { sendContract, sessionKeyFrom } from './helpers';

export function registerLiveRoutes(
  app: FastifyInstance,
  deps: { live: LiveService; config: AppConfig; hasRealtimeKey: boolean }
): void {
  const { live, config, hasRealtimeKey } = deps;

  app.get('/api/live/sessions', async (request, reply) => {
    const query = z
      .object({ year: z.coerce.number().int().min(1950).max(2100).optional() })
      .safeParse(request.query);
    if (!query.success) throw new ApiError('VALIDATION', 'Invalid year query parameter.');
    const year = query.data.year ?? config.SEASON;
    const { value, meta } = await live.sessions(year);
    return sendContract(reply, SessionsResponseSchema, { sessions: value, meta }, meta);
  });

  app.get('/api/live/session/:key/summary', async (request, reply) => {
    const sessionKey = sessionKeyFrom(request);
    const { value, meta } = await live.summary(sessionKey);
    return sendContract(
      reply,
      SessionSummaryResponseSchema,
      { ...value, meta },
      meta
    );
  });

  app.get('/api/live/session/:key/laps', async (request, reply) => {
    const sessionKey = sessionKeyFrom(request);
    const { value, meta } = await live.laps(sessionKey);
    return sendContract(reply, SessionLapsResponseSchema, { sessionKey, laps: value, meta }, meta);
  });

  app.get('/api/live/session/:key/drivers', async (request, reply) => {
    const sessionKey = sessionKeyFrom(request);
    const { value, meta } = await live.drivers(sessionKey);
    return sendContract(reply, SessionDriversResponseSchema, { sessionKey, drivers: value, meta }, meta);
  });

  app.get('/api/live/session/:key/telemetry', async (request, reply) => {
    const sessionKey = sessionKeyFrom(request);
    const query = z
      .object({
        driver: z.coerce.number().int().min(1).max(999),
        lap: z.coerce.number().int().positive().optional(),
      })
      .safeParse(request.query);
    if (!query.success) throw new ApiError('VALIDATION', 'A driver number is required (?driver=1).');

    const { value, meta } = await live.telemetry(sessionKey, query.data.driver, query.data.lap);
    return sendContract(reply, TelemetryResponseSchema, { series: value, meta }, meta);
  });

  app.get('/api/live/track-outline', async (request, reply) => {
    const query = z
      .object({
        year: z.coerce.number().int().min(1950).max(2100).optional(),
        date: z.string().min(8),
        country: z.string().optional(),
      })
      .safeParse(request.query);
    if (!query.success) throw new ApiError('VALIDATION', 'A valid date parameter is required (?date=YYYY-MM-DD).');
    const year = query.data.year ?? config.SEASON;
    const { value, meta } = await live.trackOutline(year, query.data.date, query.data.country);
    return sendContract(reply, TrackOutlineResponseSchema, { ...value, meta }, meta);
  });

  app.get('/api/live/status', async () => ({
    realtimeEnabled: hasRealtimeKey,
    pollIntervalMs: hasRealtimeKey ? 10_000 : 15_000,
  }));
}
