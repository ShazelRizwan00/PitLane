import { describe, expect, it } from 'vitest';
import type { RaceResult } from '@shared/schemas';
import {
  computeRaceMoments,
  formatClassificationTime,
  formatStartedLabel,
  parseGapSeconds,
  parseLapDurationMs,
} from './resultsUtils';

function makeResult(overrides: Partial<Omit<RaceResult, 'constructor'>> = {}): RaceResult {
  return {
    position: 1,
    positionText: '1',
    points: 25,
    driver: {
      id: 'ver',
      code: 'VER',
      number: 3,
      givenName: 'Max',
      familyName: 'Verstappen',
      fullName: 'Max Verstappen',
      nationality: 'Dutch',
      teamColor: '#3671C6',
      teamName: 'Red Bull',
    },
    constructor: {
      id: 'red_bull',
      name: 'Red Bull',
      shortName: 'Red Bull',
      nationality: 'Austrian',
      color: '#3671C6',
    },
    grid: 4,
    laps: 58,
    status: 'Finished',
    timeFormatted: '1:27:36.635',
    fastestLapRank: 1,
    fastestLapTime: '1:27.335',
    averageSpeed: 217.5,
    positionsGained: 3,
    ...overrides,
  };
}

describe('resultsUtils', () => {
  it('formats lapped finishers as +1 lap / +N laps instead of small time gaps', () => {
    const oneLapDown = makeResult({
      position: 14,
      laps: 57,
      status: 'Lapped',
      timeFormatted: '+25.512',
    });
    const twoLapsDown = makeResult({
      position: 19,
      laps: 56,
      status: 'Lapped',
      timeFormatted: '+11.733',
    });
    expect(formatClassificationTime(oneLapDown, 58)).toEqual({
      label: '+1 lap',
      kind: 'lapped',
      gapSeconds: null,
      lapsDown: 1,
    });
    expect(formatClassificationTime(twoLapsDown, 58)).toEqual({
      label: '+2 laps',
      kind: 'lapped',
      gapSeconds: null,
      lapsDown: 2,
    });
  });

  it('parses lead-lap gaps and lap durations accurately', () => {
    expect(parseGapSeconds('+1.672')).toBeCloseTo(1.672, 3);
    expect(parseGapSeconds('+1:26.852')).toBeCloseTo(86.852, 3);
    expect(parseLapDurationMs('1:27.335')).toBe(87_335);
    expect(formatStartedLabel(4)).toBe('P4');
    expect(formatStartedLabel(1)).toBe('Pole (P1)');
    expect(formatStartedLabel(0)).toBe('Pit lane');
  });

  it('computes fastest lap, biggest gain, biggest classified drop, and retirements', () => {
    const rows: RaceResult[] = [
      makeResult({ position: 1, grid: 4, positionsGained: 3, fastestLapRank: 1, fastestLapTime: '1:27.335' }),
      makeResult({
        position: 10,
        grid: 16,
        positionsGained: 6,
        fastestLapRank: 8,
        fastestLapTime: '1:28.500',
        driver: { ...makeResult({}).driver, id: 'bea', code: 'BEA', fullName: 'Oliver Bearman' },
      }),
      makeResult({
        position: 12,
        grid: 7,
        positionsGained: -5,
        fastestLapRank: 11,
        fastestLapTime: '1:28.900',
        driver: { ...makeResult({}).driver, id: 'gas', code: 'GAS', fullName: 'Pierre Gasly' },
      }),
      makeResult({
        position: 20,
        grid: 18,
        laps: 36,
        status: 'Retired',
        timeFormatted: null,
        positionsGained: -2,
        driver: { ...makeResult({}).driver, id: 'bor', code: 'BOR', fullName: 'Gabriel Bortoleto' },
      }),
    ];
    const moments = computeRaceMoments(rows);
    expect(moments.fastestLap?.driver.code).toBe('VER');
    expect(moments.biggestGain?.driver.code).toBe('BEA');
    expect(moments.biggestDrop?.driver.code).toBe('GAS');
    expect(moments.retirements.map((r) => r.driver.code)).toEqual(['BOR']);
  });
});
