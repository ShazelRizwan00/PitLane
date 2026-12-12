import cors from '@fastify/cors';
import compress from '@fastify/compress';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import type { AppConfig } from './config';
import { TtlCache } from './cache/ttl';
import { createDatabase, type DatabaseHandle } from './db';
import { createRepo, type Repo } from './db/repo';
import { createJolpicaClient } from './upstream/jolpica';
import { createOpenF1Client } from './upstream/openf1';
import { createSeasonService, type SeasonService } from './services/season';
import { createLiveService, type LiveService } from './services/live';
import { createPredictionService, type PredictionService } from './services/prediction';
import { createHttpProvider } from './predict/http';
import { createMockProvider } from './predict/mock';
import type { PredictionProvider } from '../../shared/src/prediction';
import { ApiError } from './lib/errors';
import { registerHealthRoute } from './routes/health';
import { registerSeasonRoutes } from './routes/season';
import { registerLiveRoutes } from './routes/live';
import { registerPredictionRoutes } from './routes/predictions';

export const API_VERSION = '2.0.0';

export interface AppBundle {
  app: FastifyInstance;
  config: AppConfig;
  cache: TtlCache;
  database: DatabaseHandle;
  repo: Repo;
  season: SeasonService;
  live: LiveService;
  predictions: PredictionService;
  provider: PredictionProvider;
  hasRealtimeKey: boolean;
  shutdown: () => Promise<void>;
}

export function resolveProvider(config: AppConfig): PredictionProvider {
  if (config.PREDICTION_PROVIDER === 'http') return createHttpProvider(config);
  return createMockProvider(config.PREDICTION_MODEL_VERSION);
}

export async function buildApp(config: AppConfig, overrides: { database?: DatabaseHandle } = {}): Promise<AppBundle> {
  const app = Fastify({
    logger:
      config.NODE_ENV === 'test'
        ? false
        : {
            level: config.LOG_LEVEL,
          },
    trustProxy: true,
  });

  const database = overrides.database ?? createDatabase(config.databasePath);
  const repo = createRepo(database);
  const cache = new TtlCache(600);
  const jolpica = createJolpicaClient(config);
  const openf1 = createOpenF1Client(config);
  const provider = resolveProvider(config);

  const season = createSeasonService({ cache, jolpica });
  const live = createLiveService(openf1, cache, repo);
  const predictions = createPredictionService({ config, repo, season, cache, provider });

  await app.register(cors, {
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : true,
    methods: ['GET', 'OPTIONS'],
    maxAge: 86400,
  });
  await app.register(compress, { global: true, threshold: 1024 });
  await app.register(rateLimit, {
    max: config.RATE_LIMIT_PER_MINUTE,
    timeWindow: '1 minute',
    allowList: ['127.0.0.1', '::1'],
  });

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('x-api-version', API_VERSION);
    reply.header('x-content-type-options', 'nosniff');
    return payload;
  });

  app.setErrorHandler((error, request, reply) => {
    const requestId = request.id;
    if (error instanceof ApiError) {
      if (error.status >= 500) request.log.warn({ err: error, code: error.code }, 'api error');
      return reply.status(error.status).send(error.toBody(requestId));
    }
    if (error instanceof ZodError) {
      return reply.status(400).send({
        error: { code: 'VALIDATION', message: 'Request validation failed.', requestId, detail: error.message },
      });
    }
    if ((error as { statusCode?: number }).statusCode === 429) {
      return reply.status(429).send({
        error: { code: 'RATE_LIMITED', message: 'Too many requests. Slow down and retry shortly.', requestId },
      });
    }
    request.log.error({ err: error }, 'unhandled error');
    return reply.status(500).send({
      error: { code: 'INTERNAL', message: 'The API could not complete this request.', requestId },
    });
  });

  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      error: { code: 'NOT_FOUND', message: `No route matches ${request.method} ${request.url}.`, requestId: request.id },
    });
  });

  registerHealthRoute(app, { cache, repo, provider, version: API_VERSION });
  registerSeasonRoutes(app, { season, config });
  registerLiveRoutes(app, { live, config, hasRealtimeKey: openf1.hasRealtimeKey });
  registerPredictionRoutes(app, { predictions, config });

  // Convenience alias so `GET /api` explains itself instead of 404ing.
  app.get('/api', async (_request, reply) => {
    reply.header('x-hint', 'Try /api/health, /api/season/2026/calendar, /api/live/sessions, /api/model/schema');
    return reply.send({
      name: 'PitLane API',
      version: API_VERSION,
      season: config.SEASON,
      routes: [
        '/api/health',
        '/api/season/:year/calendar',
        '/api/season/:year/results',
        '/api/season/:year/round/:round/results',
        '/api/season/:year/standings/drivers',
        '/api/season/:year/standings/constructors',
        '/api/season/:year/stats',
        '/api/live/sessions?year=',
        '/api/live/session/:key/summary',
        '/api/live/session/:key/telemetry?driver=',
        '/api/predictions/:year/:round',
        '/api/model/schema',
      ],
    });
  });

  const shutdown = async (): Promise<void> => {
    await app.close();
    database.close();
  };

  return { app, config, cache, database, repo, season, live, predictions, provider, hasRealtimeKey: openf1.hasRealtimeKey, shutdown };
}
