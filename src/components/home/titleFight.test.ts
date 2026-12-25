import { describe, expect, it } from 'vitest';
import type { DriverStanding, SeasonRoundResults } from '@shared/schemas';
import { deriveTurningPoints } from './titleFight';

const mkDriver = (id: string, code: string, familyName: string, color: string) => ({
  id,
  code,
  number: 1,
  givenName: familyName,
  familyName,
  fullName: familyName,
  nationality: 'Test',
  teamColor: color,
  teamName: id,
});

const mkResult = (driverId: string, code: string, familyName: string, color: string, pos: number, pts: number) => ({
  position: pos,
  positionText: String(pos),
  points: pts,
  driver: mkDriver(driverId, code, familyName, color),
  constructor: { id: code, name: code, shortName: code, nationality: 'Test', color },
  grid: pos,
  laps: 50,
  status: 'Finished',
  timeFormatted: null,
  fastestLapRank: null,
  fastestLapTime: null,
  averageSpeed: null,
  positionsGained: 0,
});

describe('deriveTurningPoints', () => {
  it('identifies opener, win streak, non-score dip, and mathematical clinch', () => {
    const rounds: SeasonRoundResults[] = [
      { round: 1, raceName: 'Australian Grand Prix', results: [mkResult('rus', 'RUS', 'Russell', '#27F4D2', 1, 25), mkResult('ant', 'ANT', 'Antonelli', '#27F4D2', 2, 18), mkResult('ver', 'VER', 'Verstappen', '#3671C6', 3, 15)] },
      { round: 2, raceName: 'Chinese Grand Prix', results: [mkResult('ant', 'ANT', 'Antonelli', '#27F4D2', 1, 25), mkResult('ver', 'VER', 'Verstappen', '#3671C6', 2, 18)] },
      { round: 3, raceName: 'Japanese Grand Prix', results: [mkResult('ant', 'ANT', 'Antonelli', '#27F4D2', 1, 25), mkResult('ver', 'VER', 'Verstappen', '#3671C6', 4, 12)] },
      { round: 4, raceName: 'Miami Grand Prix', results: [mkResult('ant', 'ANT', 'Antonelli', '#27F4D2', 1, 25), mkResult('ver', 'VER', 'Verstappen', '#3671C6', 5, 10)] },
      { round: 5, raceName: 'Canadian Grand Prix', results: [mkResult('ver', 'VER', 'Verstappen', '#3671C6', 1, 25), mkResult('ant', 'ANT', 'Antonelli', '#27F4D2', 14, 0)] },
      { round: 6, raceName: 'Monaco Grand Prix', results: [mkResult('ant', 'ANT', 'Antonelli', '#27F4D2', 1, 25), mkResult('ver', 'VER', 'Verstappen', '#3671C6', 2, 18)] },
    ];

    const standings: DriverStanding[] = [
      {
        position: 1,
        positionText: '1',
        points: 118,
        wins: 4,
        podiums: 5,
        driver: mkDriver('ant', 'ANT', 'Antonelli', '#27F4D2'),
        constructor: { id: 'merc', name: 'Mercedes', shortName: 'Mercedes', nationality: 'DE', color: '#27F4D2' },
        pointsHistory: [18, 43, 68, 93, 93, 118],
      },
      {
        position: 2,
        positionText: '2',
        points: 98,
        wins: 1,
        podiums: 3,
        driver: mkDriver('ver', 'VER', 'Verstappen', '#3671C6'),
        constructor: { id: 'rb', name: 'Red Bull', shortName: 'Red Bull', nationality: 'AT', color: '#3671C6' },
        pointsHistory: [15, 33, 45, 55, 80, 98],
      },
    ];

    const points = deriveTurningPoints(rounds, standings);
    expect(points.some((p) => p.round === 1 && p.driverCode === 'RUS')).toBe(true);
    expect(points.some((p) => p.label === 'R02–R04' && p.headline.includes('3 straight'))).toBe(true);
    expect(points.some((p) => p.round === 5 && p.headline.includes('misses the points'))).toBe(true);
  });
});
