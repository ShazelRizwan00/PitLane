import { describe, expect, it } from 'vitest';
import type { DriverStanding } from '@shared/schemas';
import {
  buildTeammateStyleMap,
  computeChampionMargin,
  standingsAtRound,
} from './driversUtils';

function makeStanding(
  id: string,
  position: number,
  teamId: string,
  pointsHistory: number[]
): DriverStanding {
  return {
    position,
    positionText: String(position),
    points: pointsHistory[pointsHistory.length - 1] ?? 0,
    wins: position === 1 ? 10 : 3,
    podiums: position === 1 ? 18 : 9,
    driver: {
      id,
      code: id.toUpperCase(),
      number: position * 10,
      givenName: id,
      familyName: id,
      fullName: id,
      nationality: 'Test',
      teamColor: '#27F4D2',
      teamName: teamId,
    },
    constructor: {
      id: teamId,
      name: teamId,
      shortName: teamId,
      nationality: 'Test',
      color: '#27F4D2',
    },
    pointsHistory,
  };
}

describe('driversUtils', () => {
  const standings: DriverStanding[] = [
    makeStanding('ant', 1, 'merc', [18, 51, 442]),
    makeStanding('ver', 2, 'rbr', [15, 30, 341]),
    makeStanding('rus', 3, 'merc', [25, 50, 294]),
  ];

  it('gives teammates distinct solid vs dashed line styles', () => {
    const map = buildTeammateStyleMap(standings);
    expect(map.get('ant')?.dashed).toBe(false);
    expect(map.get('rus')?.dashed).toBe(true);
    expect(map.get('ver')?.dashed).toBe(false);
  });

  it('ranks standings accurately round by round including overtakes', () => {
    const r1 = standingsAtRound(standings, 0);
    expect(r1.map((e) => e.standing.driver.id)).toEqual(['rus', 'ant', 'ver']);
    const r2 = standingsAtRound(standings, 1);
    expect(r2.map((e) => e.standing.driver.id)).toEqual(['ant', 'rus', 'ver']);
    const r3 = standingsAtRound(standings, 2);
    expect(r3.map((e) => e.standing.driver.id)).toEqual(['ant', 'ver', 'rus']);
  });

  it('computes the exact champion winning margin', () => {
    expect(computeChampionMargin(standings)).toBe(101);
  });
});
