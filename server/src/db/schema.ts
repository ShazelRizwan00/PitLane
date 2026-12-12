import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const predictionRuns = sqliteTable(
  'prediction_runs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    season: integer('season').notNull(),
    round: integer('round').notNull(),
    target: text('target').notNull(),
    provider: text('provider').notNull(),
    modelVersion: text('model_version').notNull(),
    schemaVersion: text('schema_version').notNull(),
    requestHash: text('request_hash').notNull(),
    overallConfidence: real('overall_confidence').notNull(),
    isMock: integer('is_mock').notNull().default(0),
    payload: text('payload').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [
    uniqueIndex('prediction_runs_unique').on(
      table.season,
      table.round,
      table.target,
      table.provider,
      table.requestHash
    ),
    index('prediction_runs_lookup').on(table.season, table.round, table.createdAt),
  ]
);

export const sessionSnapshots = sqliteTable(
  'session_snapshots',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    sessionKey: integer('session_key').notNull(),
    kind: text('kind').notNull(),
    payload: text('payload').notNull(),
    fetchedAt: integer('fetched_at').notNull(),
  },
  (table) => [uniqueIndex('session_snapshots_unique').on(table.sessionKey, table.kind)]
);

export const upstreamLog = sqliteTable(
  'upstream_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    host: text('host').notNull(),
    route: text('route').notNull(),
    status: integer('status').notNull(),
    durationMs: integer('duration_ms').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (table) => [index('upstream_log_created').on(table.createdAt)]
);
