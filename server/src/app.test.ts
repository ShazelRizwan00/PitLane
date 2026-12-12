import { describe, expect, it, vi } from 'vitest';
import { TtlCache } from './cache/ttl';
import { downsampleLttb } from '../../shared/src/downsample';
import { mapOpenF1Lap, mapRawRace } from '../../shared/src/mappers';
import { PredictionRequestSchema, PredictionResultSchema } from '../../shared/src/prediction';
import { createMockProvider } from './predict/mock';

describe('TtlCache', () => {
  it('serves a miss, then a hit, then stale-while-revalidate', async () => {
    let now = 1_000;
    const cache = new TtlCache(10, () => now);
    const loader = vi.fn().mockResolvedValue('fresh');

    const first = await cache.get('k', loader, 1_000);
    expect(first.status).toBe('MISS');
    expect(loader).toHaveBeenCalledTimes(1);

    now = 1_500;
    const hit = await cache.get('k', loader, 1_000);
    expect(hit.status).toBe('HIT');
    expect(hit.value).toBe('fresh');

    now = 3_000;
    const stale = await cache.get('k', loader, 1_000);
    expect(stale.status).toBe('STALE');
    expect(stale.value).toBe('fresh');
    expect(cache.stats().stales).toBe(1);

    await Promise.resolve();
    await Promise.resolve();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('collapses concurrent misses into one loader call', async () => {
    const cache = new TtlCache(10);
    let calls = 0;
    const loader = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return 'shared';
    };

    const results = await Promise.all([cache.get('k', loader, 1_000), cache.get('k', loader, 1_000), cache.get('k', loader, 1_000)]);
    expect(calls).toBe(1);
    expect(results.map((entry) => entry.value)).toEqual(['shared', 'shared', 'shared']);
  });

  it('keeps the stale value when a background refresh fails', async () => {
    let now = 1_000;
    const cache = new TtlCache(10, () => now);
    await cache.get('k', async () => 'first', 10);
    now = 5_000;

    const stale = await cache.get('k', async () => {
      throw new Error('upstream down');
    }, 10);
    expect(stale.status).toBe('STALE');
    expect(stale.value).toBe('first');

    await new Promise((resolve) => setTimeout(resolve, 5));
    const stillThere = cache.peek('k');
    expect(stillThere).toBe('first');
  });
});

describe('downsampleLttb', () => {
  const points = Array.from({ length: 1_000 }, (_, index) => ({
    t: index,
    speed: 200 + Math.sin(index / 20) * 80,
  }));

  it('reduces to the threshold while keeping the first and last sample', () => {
    const sampled = downsampleLttb(points, 100, (point) => point.t, (point) => point.speed);
    expect(sampled).toHaveLength(100);
    expect(sampled[0]).toEqual(points[0]);
    expect(sampled[sampled.length - 1]).toEqual(points[points.length - 1]);
  });

  it('returns the input untouched when it is already small enough', () => {
    const short = points.slice(0, 20);
    expect(downsampleLttb(short, 100, (point) => point.t, (point) => point.speed)).toHaveLength(20);
  });
});

describe('openf1 mapping', () => {
  it('normalises nullable lap fields', () => {
    const lap = mapOpenF1Lap({
      date_start: null,
      driver_number: 81,
      duration_sector_1: null,
      duration_sector_2: 28.1,
      duration_sector_3: 24.4,
      i1_speed: null,
      i2_speed: 210,
      is_pit_out_lap: true,
      lap_duration: null,
      lap_number: 3,
      meeting_key: 1,
      session_key: 2,
      st_speed: null,
    });
    expect(lap.duration).toBeNull();
    expect(lap.isPitOutLap).toBe(true);
    expect(lap.sector2).toBeCloseTo(28.1);
  });
});

describe('jolpica mapping', () => {
  it('derives completion, sessions and grid deltas', () => {
    const race = mapRawRace(
      {
        season: '2026',
        round: '1',
        raceName: 'Australian Grand Prix',
        Circuit: {
          circuitId: 'albert_park',
          circuitName: 'Albert Park Grand Prix Circuit',
          Location: { lat: '-37.8497', long: '144.968', locality: 'Melbourne', country: 'Australia' },
        },
        date: '2026-03-08',
        time: '04:00:00Z',
        Qualifying: { date: '2026-03-07', time: '05:00:00Z' },
        Sprint: { date: '2026-03-07', time: '01:00:00Z' },
        Results: [
          {
            number: '16',
            position: '1',
            positionText: '1',
            points: '25',
            Driver: {
              driverId: 'leclerc',
              permanentNumber: '16',
              code: 'LEC',
              givenName: 'Charles',
              familyName: 'Leclerc',
              nationality: 'Monegasque',
            },
            Constructor: { constructorId: 'ferrari', name: 'Ferrari', nationality: 'Italian' },
            grid: '3',
            laps: '58',
            status: 'Finished',
            Time: { time: '1:32:11.000' },
          },
        ],
      },
      new Date('2026-06-01T00:00:00Z').getTime()
    );

    expect(race.isCompleted).toBe(true);
    expect(race.hasSprint).toBe(true);
    expect(race.sessions.map((session) => session.name)).toEqual(['Sprint', 'Qualifying', 'Race']);
    expect(race.results?.[0]?.positionsGained).toBe(2);
    expect(race.results?.[0]?.constructor.color).toBe('#E8002D');
    expect(race.results?.[0]?.driver.teamColor).toBe('#E8002D');
  });
});

describe('mock prediction provider', () => {
  const request = PredictionRequestSchema.parse({
    schemaVersion: '1.0',
    target: 'race',
    season: 2026,
    round: 1,
    raceName: 'Australian Grand Prix',
    circuitId: 'albert_park',
    circuitName: 'Albert Park',
    circuitCountry: 'Australia',
    requestedAt: new Date().toISOString(),
    drivers: [
      {
        driverId: 'verstappen',
        driverNumber: 1,
        code: 'VER',
        constructorId: 'red_bull',
        constructorName: 'Red Bull',
        gridPosition: 1,
        points: 400,
        wins: 12,
        recentForm: [1, 1, 2, 1, 3],
      },
      {
        driverId: 'norris',
        driverNumber: 4,
        code: 'NOR',
        constructorId: 'mclaren',
        constructorName: 'McLaren',
        gridPosition: 2,
        points: 350,
        wins: 6,
        recentForm: [2, 3, 1, 2, 2],
      },
      {
        driverId: 'bearman',
        driverNumber: 87,
        code: 'BEA',
        constructorId: 'haas',
        constructorName: 'Haas',
        gridPosition: 15,
        points: 40,
        wins: 0,
        recentForm: [14, 12, 16, 11, 13],
      },
    ],
  });

  it('produces a contract-valid, deterministic ranking', async () => {
    const provider = createMockProvider();
    const first = await provider.predict(request);
    const second = await provider.predict(request);

    expect(() => PredictionResultSchema.parse(first)).not.toThrow();
    expect(first.isMock).toBe(true);
    expect(first.entries[0]?.driverId).toBe('verstappen');
    expect(first.entries[0]?.winProbability).toBeGreaterThan(0.3);
    expect(first.entries[0]?.podiumProbability).toBeGreaterThanOrEqual(first.entries[0]?.winProbability ?? 1);
    expect(first.entries.map((entry) => entry.expectedPosition)).toEqual([1, 2, 3]);
    expect(first.entries[0]?.expectedPoints).toBeGreaterThan(15);
    expect(second.entries).toEqual(first.entries);
  });
});
