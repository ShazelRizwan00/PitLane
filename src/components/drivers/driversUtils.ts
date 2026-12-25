import type { DriverStanding, SeasonRoundResults } from '@shared/schemas';

export interface TeammateLineStyle {
  dashed: boolean;
  color: string;
}

/**
 * Separates teammates sharing the same constructor colour:
 * highest-ranked teammate gets solid line, 2nd (and any stand-in) gets dashed line.
 */
export function buildTeammateStyleMap(
  standings: DriverStanding[]
): Map<string, TeammateLineStyle> {
  const seenByTeam = new Map<string, number>();
  const map = new Map<string, TeammateLineStyle>();
  for (const s of standings) {
    const teamId = s.constructor.id;
    const count = seenByTeam.get(teamId) ?? 0;
    seenByTeam.set(teamId, count + 1);
    map.set(s.driver.id, {
      dashed: count > 0,
      color: s.constructor.color || '#29b6ff',
    });
  }
  return map;
}

export interface RoundStandingsEntry {
  standing: DriverStanding;
  points: number;
  rank: number;
}

/** Exact standings snapshot after roundIndex (0-based, sprint points included). */
export function standingsAtRound(
  standings: DriverStanding[],
  roundIndex: number
): RoundStandingsEntry[] {
  const rows = standings.map((standing) => {
    const hist = standing.pointsHistory;
    const idx = Math.max(0, Math.min(hist.length - 1, roundIndex));
    const points = hist.length > 0 ? (hist[idx] ?? 0) : standing.points;
    return { standing, points };
  });
  rows.sort(
    (a, b) => b.points - a.points || a.standing.position - b.standing.position
  );
  return rows.map((entry, idx) => ({
    standing: entry.standing,
    points: entry.points,
    rank: idx + 1,
  }));
}

export function computeChampionMargin(standings: DriverStanding[]): number {
  if (standings.length < 2) return 0;
  return Math.max(0, (standings[0]?.points ?? 0) - (standings[1]?.points ?? 0));
}

export interface DriverRaceLogEntry {
  round: number;
  raceName: string;
  grid: number;
  position: number;
  points: number;
  status: string;
  fastestLapTime: string | null;
}

export function getDriverRaceLog(
  driverId: string,
  seasonResults: SeasonRoundResults[] | undefined
): DriverRaceLogEntry[] {
  if (!seasonResults) return [];
  const log: DriverRaceLogEntry[] = [];
  for (const round of seasonResults) {
    const res = round.results.find((r) => r.driver.id === driverId);
    if (!res) continue;
    log.push({
      round: round.round,
      raceName: round.raceName,
      grid: res.grid,
      position: res.position,
      points: res.points,
      status: res.status,
      fastestLapTime: res.fastestLapTime,
    });
  }
  return log.sort((a, b) => a.round - b.round);
}
