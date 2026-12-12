import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema';

export type AppDatabase = BetterSQLite3Database<typeof schema>;

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS prediction_runs (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     season INTEGER NOT NULL,
     round INTEGER NOT NULL,
     target TEXT NOT NULL,
     provider TEXT NOT NULL,
     model_version TEXT NOT NULL,
     schema_version TEXT NOT NULL,
     request_hash TEXT NOT NULL,
     overall_confidence REAL NOT NULL,
     is_mock INTEGER NOT NULL DEFAULT 0,
     payload TEXT NOT NULL,
     created_at INTEGER NOT NULL
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS prediction_runs_unique
     ON prediction_runs (season, round, target, provider, request_hash)`,
  `CREATE INDEX IF NOT EXISTS prediction_runs_lookup ON prediction_runs (season, round, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS session_snapshots (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     session_key INTEGER NOT NULL,
     kind TEXT NOT NULL,
     payload TEXT NOT NULL,
     fetched_at INTEGER NOT NULL
   )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS session_snapshots_unique ON session_snapshots (session_key, kind)`,
  `CREATE TABLE IF NOT EXISTS upstream_log (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     host TEXT NOT NULL,
     route TEXT NOT NULL,
     status INTEGER NOT NULL,
     duration_ms INTEGER NOT NULL,
     created_at INTEGER NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS upstream_log_created ON upstream_log (created_at DESC)`,
];

export interface DatabaseHandle {
  db: AppDatabase;
  sqlite: Database.Database;
  close: () => void;
}

export function createDatabase(path: string): DatabaseHandle {
  const sqlite = new Database(path);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('synchronous = NORMAL');
  for (const statement of MIGRATIONS) {
    sqlite.exec(statement);
  }
  const db = drizzle(sqlite, { schema });
  return {
    db,
    sqlite,
    close: () => sqlite.close(),
  };
}
