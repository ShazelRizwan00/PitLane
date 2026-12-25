import { and, desc, eq, lt, sql } from 'drizzle-orm';
import type { PredictionResult, PredictionSnapshot } from '../../../shared/src/prediction';
import type { DatabaseHandle } from './index';
import { predictionRuns, sessionSnapshots, upstreamLog } from './schema';

export interface SavePredictionInput {
  requestHash: string;
  result: PredictionResult;
}

export interface SessionSnapshotInput {
  sessionKey: number;
  kind: string;
  payload: unknown;
}

export interface Repo {
  countPredictionRuns: () => number;
  savePredictionRun: (input: SavePredictionInput) => void;
  listPredictionRuns: (query: {
    season: number;
    round: number;
    target?: string;
    limit?: number;
  }) => PredictionSnapshot[];
  readLatestPredictionResult: (query: {
    season: number;
    round: number;
    target?: string;
    provider?: string;
  }) => PredictionResult | null;
  latestPredictionRun: () => PredictionSnapshot | null;
  saveSessionSnapshot: (input: SessionSnapshotInput) => void;
  readSessionSnapshot: <T>(query: {
    sessionKey: number;
    kind: string;
    maxAgeMs?: number;
  }) => T | null;
  logUpstream: (entry: { host: string; route: string; status: number; durationMs: number }) => void;
  prune: (options?: { logRetentionDays?: number }) => void;
}

function toSnapshot(row: {
  id: number;
  createdAt: number;
  provider: string;
  modelVersion: string;
  schemaVersion: string;
  overallConfidence: number;
  isMock: number;
}): PredictionSnapshot {
  return {
    id: row.id,
    generatedAt: new Date(row.createdAt).toISOString(),
    provider: row.provider,
    modelVersion: row.modelVersion,
    schemaVersion: row.schemaVersion,
    overallConfidence: row.overallConfidence,
    isMock: row.isMock === 1,
  };
}

export function createRepo(handle: DatabaseHandle): Repo {
  const { db } = handle;

  return {
    countPredictionRuns: () => {
      const row = db.select({ value: sql<number>`count(*)` }).from(predictionRuns).get();
      return row?.value ?? 0;
    },

    savePredictionRun: ({ requestHash, result }) => {
      const createdAt = Date.now();
      db.insert(predictionRuns)
        .values({
          season: result.season,
          round: result.round,
          target: result.target,
          provider: result.provider,
          modelVersion: result.modelVersion,
          schemaVersion: result.schemaVersion,
          requestHash,
          overallConfidence: result.overallConfidence,
          isMock: result.isMock ? 1 : 0,
          payload: JSON.stringify(result),
          createdAt,
        })
        .onConflictDoUpdate({
          target: [
            predictionRuns.season,
            predictionRuns.round,
            predictionRuns.target,
            predictionRuns.provider,
            predictionRuns.requestHash,
          ],
          set: {
            modelVersion: result.modelVersion,
            overallConfidence: result.overallConfidence,
            payload: JSON.stringify(result),
            createdAt,
          },
        })
        .run();
    },

    listPredictionRuns: ({ season, round, target, limit = 10 }) => {
      const conditions = [eq(predictionRuns.season, season), eq(predictionRuns.round, round)];
      if (target) conditions.push(eq(predictionRuns.target, target));
      const rows = db
        .select()
        .from(predictionRuns)
        .where(and(...conditions))
        .orderBy(desc(predictionRuns.createdAt))
        .limit(limit)
        .all();
      return rows.map(toSnapshot);
    },

    readLatestPredictionResult: ({ season, round, target, provider }) => {
      const conditions = [eq(predictionRuns.season, season), eq(predictionRuns.round, round)];
      if (target) conditions.push(eq(predictionRuns.target, target));
      if (provider) conditions.push(eq(predictionRuns.provider, provider));
      const row = db
        .select({ payload: predictionRuns.payload })
        .from(predictionRuns)
        .where(and(...conditions))
        .orderBy(desc(predictionRuns.createdAt))
        .limit(1)
        .get();
      if (!row) return null;
      try {
        return JSON.parse(row.payload) as PredictionResult;
      } catch {
        return null;
      }
    },

    latestPredictionRun: () => {
      const row = db
        .select()
        .from(predictionRuns)
        .orderBy(desc(predictionRuns.createdAt))
        .limit(1)
        .get();
      return row ? toSnapshot(row) : null;
    },

    saveSessionSnapshot: ({ sessionKey, kind, payload }) => {
      const fetchedAt = Date.now();
      db.insert(sessionSnapshots)
        .values({ sessionKey, kind, payload: JSON.stringify(payload), fetchedAt })
        .onConflictDoUpdate({
          target: [sessionSnapshots.sessionKey, sessionSnapshots.kind],
          set: { payload: JSON.stringify(payload), fetchedAt },
        })
        .run();
    },

    readSessionSnapshot: <T>({ sessionKey, kind, maxAgeMs }: { sessionKey: number; kind: string; maxAgeMs?: number }): T | null => {
      const row = db
        .select()
        .from(sessionSnapshots)
        .where(and(eq(sessionSnapshots.sessionKey, sessionKey), eq(sessionSnapshots.kind, kind)))
        .get();
      if (!row) return null;
      if (maxAgeMs !== undefined && Date.now() - row.fetchedAt > maxAgeMs) return null;
      try {
        return JSON.parse(row.payload) as T;
      } catch {
        return null;
      }
    },

    logUpstream: ({ host, route, status, durationMs }) => {
      db.insert(upstreamLog).values({ host, route, status, durationMs, createdAt: Date.now() }).run();
    },

    prune: ({ logRetentionDays = 7 } = {}) => {
      const cutoff = Date.now() - logRetentionDays * 24 * 60 * 60 * 1000;
      db.delete(upstreamLog).where(lt(upstreamLog.createdAt, cutoff)).run();
    },
  };
}
