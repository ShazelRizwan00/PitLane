import type { PredictionApiResponse } from '@shared/prediction';

export type ProviderStatusKind = 'live' | 'archived' | 'heuristic';

/** Returns true when a forecast was generated after the Grand Prix start time. */
export function isGeneratedAfterRace(
  generatedAt: string | undefined,
  raceIsoDateTime: string | undefined
): boolean {
  if (!generatedAt || !raceIsoDateTime) return false;
  const genMs = new Date(generatedAt).getTime();
  const raceMs = new Date(raceIsoDateTime).getTime();
  if (Number.isNaN(genMs) || Number.isNaN(raceMs)) return false;
  return genMs > raceMs;
}

/** Shows "Connected AI model" strictly when live, never for archived or heuristic snapshots. */
export function classifyProviderStatus(data: PredictionApiResponse): {
  kind: ProviderStatusKind;
  label: string;
} {
  if (data.provider.isMock) {
    return { kind: 'heuristic', label: 'Baseline heuristic' };
  }
  if (data.meta.stale) {
    return { kind: 'archived', label: 'Archived snapshot' };
  }
  return { kind: 'live', label: 'Connected AI model' };
}

/**
 * Signed position delta from predicted to actual finish.
 * Positive = finished higher than predicted (e.g., P3 -> P1 is +2).
 * Negative = finished lower than predicted (e.g., P2 -> P8 is -6).
 */
export function computeMovement(
  predictedPos: number,
  actualPos: number | null | undefined
): {
  delta: number | null;
  label: string;
  tone: 'exact' | 'gain' | 'miss' | 'none';
} {
  if (actualPos === null || actualPos === undefined || actualPos <= 0) {
    return { delta: null, label: '—', tone: 'none' };
  }
  const roundedPred = Math.round(predictedPos);
  const delta = roundedPred - actualPos;
  if (delta === 0) return { delta: 0, label: 'Exact', tone: 'exact' };
  if (delta > 0) return { delta, label: `+${delta}`, tone: 'gain' };
  return { delta, label: `${delta}`, tone: 'miss' };
}

/** Plain documentary verdict label for "The Verdict" reveal. */
export function verdictLabel(
  predictedPos: number,
  actualPos: number | null | undefined
): { label: string; tone: 'called' | 'missed' | 'none'; absDelta: number | null } {
  if (actualPos === null || actualPos === undefined || actualPos <= 0) {
    return { label: '—', tone: 'none', absDelta: null };
  }
  const absDelta = Math.abs(Math.round(predictedPos) - actualPos);
  if (absDelta === 0) return { label: 'Called it', tone: 'called', absDelta: 0 };
  return {
    label: `Missed by ${absDelta} ${absDelta === 1 ? 'place' : 'places'}`,
    tone: 'missed',
    absDelta,
  };
}
