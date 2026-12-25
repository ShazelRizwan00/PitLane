import { describe, expect, it } from 'vitest';
import type { PredictionApiResponse } from '@shared/prediction';
import {
  classifyProviderStatus,
  computeMovement,
  isGeneratedAfterRace,
  verdictLabel,
} from './pitWallUtils';

describe('isGeneratedAfterRace', () => {
  it('flags forecasts generated after race start', () => {
    expect(isGeneratedAfterRace('2026-12-13T10:00:00Z', '2026-12-06T13:00:00Z')).toBe(true);
    expect(isGeneratedAfterRace('2026-12-05T10:00:00Z', '2026-12-06T13:00:00Z')).toBe(false);
    expect(isGeneratedAfterRace(undefined, '2026-12-06T13:00:00Z')).toBe(false);
  });
});

describe('classifyProviderStatus', () => {
  const base = {
    prediction: null,
    history: [],
    message: null,
    provider: { id: 'http', label: 'Model', configured: true, isMock: false },
    meta: { provider: 'derived' as const, fetchedAt: '2026-12-13T00:00:00Z', cached: false, stale: false },
  } as PredictionApiResponse;

  it('distinguishes live, archived, and heuristic honestly', () => {
    expect(classifyProviderStatus(base).label).toBe('Connected AI model');
    expect(classifyProviderStatus({ ...base, meta: { ...base.meta, stale: true } }).label).toBe('Archived snapshot');
    expect(classifyProviderStatus({ ...base, provider: { ...base.provider, isMock: true } }).label).toBe('Baseline heuristic');
  });
});

describe('computeMovement', () => {
  it('reports exact calls, gains, misses, and missing actuals', () => {
    expect(computeMovement(4, 4)).toEqual({ delta: 0, label: 'Exact', tone: 'exact' });
    expect(computeMovement(3, 1)).toEqual({ delta: 2, label: '+2', tone: 'gain' });
    expect(computeMovement(2, 8)).toEqual({ delta: -6, label: '-6', tone: 'miss' });
    expect(computeMovement(1, null)).toEqual({ delta: null, label: '—', tone: 'none' });
  });
});

describe('verdictLabel', () => {
  it('formats exact and missed position calls clearly', () => {
    expect(verdictLabel(4, 4)).toEqual({ label: 'Called it', tone: 'called', absDelta: 0 });
    expect(verdictLabel(2, 3)).toEqual({ label: 'Missed by 1 place', tone: 'missed', absDelta: 1 });
    expect(verdictLabel(2, 8)).toEqual({ label: 'Missed by 6 places', tone: 'missed', absDelta: 6 });
    expect(verdictLabel(1, null)).toEqual({ label: '—', tone: 'none', absDelta: null });
  });
});
