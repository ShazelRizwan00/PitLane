import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';

/**
 * Environment configuration for the PitLane API.
 *
 * Everything is validated once at boot so a typo in a deployment dashboard
 * fails loudly instead of producing confusing upstream errors at runtime.
 */

const DEFAULT_DB_PATH = 'server/data/pitlane.db';

const numeric = (fallback: number, min: number, max: number) =>
  z
    .string()
    .optional()
    .transform((value) => (value === undefined || value.trim() === '' ? fallback : Number(value)))
    .pipe(z.number().int().min(min).max(max));

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: numeric(3001, 1, 65535),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().default(DEFAULT_DB_PATH),
  JOLPICA_BASE_URL: z.string().url().default('https://api.jolpi.ca/ergast/f1'),
  OPENF1_BASE_URL: z.string().url().default('https://api.openf1.org/v1'),
  OPENF1_API_KEY: z.string().optional(),
  SEASON: numeric(new Date().getUTCFullYear(), 1950, 2100),
  UPSTREAM_TIMEOUT_MS: numeric(8000, 500, 60000),
  UPSTREAM_RETRIES: numeric(2, 0, 5),
  RATE_LIMIT_PER_MINUTE: numeric(240, 10, 10000),
  TELEMETRY_MAX_POINTS: numeric(600, 50, 5000),
  PREDICTION_PROVIDER: z.enum(['mock', 'http']).default('mock'),
  PREDICTION_API_URL: z.string().url().optional(),
  PREDICTION_API_TOKEN: z.string().optional(),
  PREDICTION_MODEL_VERSION: z.string().default('baseline-0.1.0'),
  PREDICTION_TIMEOUT_MS: numeric(12000, 1000, 60000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type AppConfig = z.infer<typeof EnvSchema> & {
  corsOrigins: string[];
  databasePath: string;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  for (const candidate of ['.env', 'server/.env']) {
    if (existsSync(candidate)) {
      try {
        process.loadEnvFile(candidate);
      } catch {
        // A malformed optional env file must not stop boot; zod still validates.
      }
    }
  }

  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid environment configuration — ${detail}`);
  }

  const raw = parsed.data;
  const databasePath = resolve(raw.DATABASE_URL === ':memory:' ? raw.DATABASE_URL : raw.DATABASE_URL);
  if (databasePath !== ':memory:') {
    mkdirSync(dirname(databasePath), { recursive: true });
  }

  return {
    ...raw,
    databasePath,
    corsOrigins: raw.CORS_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0),
  };
}
