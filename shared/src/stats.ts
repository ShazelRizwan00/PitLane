import type { Race, RaceResult, SeasonRoundResults, SeasonStats } from './schemas';

/**
 * Season derivations.
 *
 * Everything here is computed from already-fetched calendar/results data so the
 * numbers on screen can always be traced back to a specific classification.
 */

/**
 * Jolpica classifies finishers as "Finished" or "Lapped". Everything else
 * (Retired, Did not start, Disqualified, ...) is a non-finish.
 */
export function isDnf(status: string): boolean {
  const normalised = status.trim().toLowerCase();
  if (normalised === 'finished' || normalised === 'lapped') return false;
  if (normalised.startsWith('+')) return false;
  return true;
}

export interface StandingsHistoryInput {
  results: SeasonRoundResults[];
  totalRounds: number;
}

/**
 * Cumulative points per key, one entry per completed GP round,
 * merging any matching sprint round points on the same round number.
 */
export function cumulativePoints(
  results: SeasonRoundResults[],
  keyOf: (result: RaceResult) => string | null,
  sprints: SeasonRoundResults[] = []
): Map<string, number[]> {
  const history = new Map<string, number[]>();
  const sorted = [...results].sort((a, b) => a.round - b.round);
  if (sorted.length === 0) return history;

  const gpByRoundKey = new Map<string, number>();
  const sprintByRoundKey = new Map<string, number>();
  const keys = new Set<string>();

  for (const round of sorted) {
    for (const result of round.results) {
      const key = keyOf(result);
      if (!key) continue;
      keys.add(key);
      const rk = `${round.round}:${key}`;
      gpByRoundKey.set(rk, (gpByRoundKey.get(rk) ?? 0) + result.points);
    }
  }

  for (const sprint of sprints) {
    for (const result of sprint.results) {
      const key = keyOf(result);
      if (!key) continue;
      keys.add(key);
      const rk = `${sprint.round}:${key}`;
      sprintByRoundKey.set(rk, (sprintByRoundKey.get(rk) ?? 0) + result.points);
    }
  }

  for (const key of keys) {
    let running = 0;
    const series: number[] = [];
    for (const round of sorted) {
      const rk = `${round.round}:${key}`;
      running += (gpByRoundKey.get(rk) ?? 0) + (sprintByRoundKey.get(rk) ?? 0);
      series.push(Math.round(running * 100) / 100);
    }
    history.set(key, series);
  }

  return history;
}

export interface ComputeSeasonStatsInput {
  season: number;
  round: number;
  calendar: Race[];
  results: SeasonRoundResults[];
  drivers: { id: string; name: string; points: number }[];
  constructors: { id: string; name: string; points: number }[];
}

export function computeSeasonStats(input: ComputeSeasonStatsInput): SeasonStats {
  const { calendar, results } = input;
  const completedRounds = results.filter((round) => round.results.length > 0);
  const winners = new Map<string, { id: string; name: string; wins: number }>();
  const podiumFinishers = new Set<string>();
  let totalPodiums = 0;
  let dnfs = 0;
  let fastestLaps = 0;
  let gridGainSum = 0;
  let gridGainCount = 0;

  for (const round of completedRounds) {
    for (const result of round.results) {
      if (result.position === 1) {
        const existing = winners.get(result.driver.id);
        winners.set(result.driver.id, {
          id: result.driver.id,
          name: result.driver.fullName,
          wins: (existing?.wins ?? 0) + 1,
        });
      }
      if (result.position >= 1 && result.position <= 3) {
        podiumFinishers.add(result.driver.id);
        totalPodiums += 1;
      }
      if (isDnf(result.status)) dnfs += 1;
      if (result.fastestLapRank === 1) fastestLaps += 1;
      if (result.positionsGained > 0) {
        gridGainSum += result.positionsGained;
        gridGainCount += 1;
      }
    }
  }

  const mostWins = [...winners.values()].sort((a, b) => b.wins - a.wins)[0] ?? null;
  const racesScheduled = calendar.length;
  const seasonProgress = racesScheduled > 0 ? completedRounds.length / racesScheduled : 0;
  const driverMargin =
    input.drivers.length > 1
      ? (input.drivers[0]?.points ?? 0) - (input.drivers[1]?.points ?? 0)
      : (input.drivers[0]?.points ?? 0);
  const constructorMargin =
    input.constructors.length > 1
      ? (input.constructors[0]?.points ?? 0) - (input.constructors[1]?.points ?? 0)
      : (input.constructors[0]?.points ?? 0);

  return {
    season: input.season,
    round: input.round,
    racesScheduled,
    racesCompleted: completedRounds.length,
    sprintsScheduled: calendar.filter((race) => race.hasSprint).length,
    differentWinners: winners.size,
    differentPodiumFinishers: podiumFinishers.size,
    totalPodiums,
    dnfs,
    fastestLaps,
    mostWins,
    driverTitleMargin: Math.round(driverMargin * 100) / 100,
    constructorTitleMargin: Math.round(constructorMargin * 100) / 100,
    /** Mean places gained per driver who actually moved forward. */
    averageGridGain: gridGainCount > 0 ? Math.round((gridGainSum / gridGainCount) * 100) / 100 : 0,
    seasonProgress: Math.round(seasonProgress * 1000) / 1000,
  };
}

export function countPodiums(results: SeasonRoundResults[], driverId: string): number {
  let podiums = 0;
  for (const round of results) {
    for (const result of round.results) {
      if (result.driver.id === driverId && result.position >= 1 && result.position <= 3) podiums += 1;
    }
  }
  return podiums;
}

export function countConstructorPodiums(results: SeasonRoundResults[], constructorId: string): number {
  let podiums = 0;
  for (const round of results) {
    for (const result of round.results) {
      if (result.constructor.id === constructorId && result.position >= 1 && result.position <= 3) podiums += 1;
    }
  }
  return podiums;
}
