import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  PREDICTION_SCHEMA_DOCUMENT,
  PredictionApiResponseSchema,
  PredictionTargetSchema,
} from '../../../shared/src/prediction';
import type { PredictionService } from '../services/prediction';
import type { AppConfig } from '../config';
import { ApiError } from '../lib/errors';
import { roundFrom, sendContract } from './helpers';

export function registerPredictionRoutes(
  app: FastifyInstance,
  deps: { predictions: PredictionService; config: AppConfig }
): void {
  const { predictions, config } = deps;

  app.get('/api/predictions/:year/:round', async (request, reply) => {
    const round = roundFrom(request);
    const yearRaw = (request.params as { year?: string }).year;
    const year = z.coerce.number().int().min(1950).max(2100).safeParse(yearRaw ?? config.SEASON);
    if (!year.success) throw new ApiError('VALIDATION', 'Invalid season year.');

    const query = z
      .object({
        target: PredictionTargetSchema.optional(),
        force: z.enum(['0', '1']).optional(),
      })
      .safeParse(request.query);
    if (!query.success) throw new ApiError('VALIDATION', 'Invalid prediction query parameters.');

    const evaluation = await predictions.evaluate({
      season: year.data,
      round,
      target: query.data.target ?? 'race',
      force: query.data.force === '1',
    });

    return sendContract(reply, PredictionApiResponseSchema, evaluation, evaluation.meta);
  });

  app.get('/api/model/schema', async (_request, reply) => {
    return reply.header('cache-control', 'public, max-age=3600').send(PREDICTION_SCHEMA_DOCUMENT);
  });

  app.get('/api/model/info', async () => predictions.providerInfo());
}
