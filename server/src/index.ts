import { loadConfig } from './config';
import { buildApp } from './app';

async function main(): Promise<void> {
  const config = loadConfig();
  const bundle = await buildApp(config);

  const pruneInterval = setInterval(
    () => {
      try {
        bundle.repo.prune({ logRetentionDays: 7 });
      } catch (error) {
        bundle.app.log.warn({ err: error }, 'upstream log prune failed');
      }
    },
    6 * 60 * 60 * 1000
  );
  pruneInterval.unref();

  const shutdown = async (signal: string): Promise<void> => {
    bundle.app.log.info({ signal }, 'shutting down');
    clearInterval(pruneInterval);
    await bundle.shutdown();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));

  try {
    await bundle.app.listen({ port: config.PORT, host: config.HOST });
    bundle.app.log.info(
      {
        port: config.PORT,
        season: config.SEASON,
        predictionProvider: bundle.provider.id,
        predictionConfigured: bundle.provider.isConfigured(),
        realtimeTelemetry: bundle.hasRealtimeKey,
      },
      'PitLane API ready'
    );
  } catch (error) {
    bundle.app.log.error({ err: error }, 'failed to start');
    process.exit(1);
  }
}

void main();
