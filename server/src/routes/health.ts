import type { FastifyInstance } from 'fastify';
import { HealthResponseSchema } from '../../../shared/src/schemas';
import type { TtlCache } from '../cache/ttl';
import type { Repo } from '../db/repo';
import type { PredictionProvider } from '../../../shared/src/prediction';
import { sendContract } from './helpers';

const startedAt = Date.now();

export function registerHealthRoute(
  app: FastifyInstance,
  deps: { cache: TtlCache; repo: Repo; provider: PredictionProvider; version: string }
): void {
  const { cache, repo, provider, version } = deps;

  app.get('/api/health', async (_request, reply) => {
    let databaseStatus: 'ok' | 'error' = 'ok';
    let predictionRuns = 0;
    try {
      predictionRuns = repo.countPredictionRuns();
    } catch {
      databaseStatus = 'error';
    }

    const cacheStats = cache.stats();
    const configured = provider.isConfigured();

    return sendContract(reply, HealthResponseSchema, {
      status: databaseStatus === 'ok' && configured ? 'ok' : 'degraded',
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      version,
      database: { status: databaseStatus, predictionRuns },
      cache: { entries: cacheStats.entries, hits: cacheStats.hits, misses: cacheStats.misses },
      prediction: { provider: provider.id, configured, isMock: provider.isMock },
    });
  });
}
