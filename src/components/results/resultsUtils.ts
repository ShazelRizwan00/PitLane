import type { Race, RaceResult } from '@shared/schemas';
import { isDnf } from '@shared/stats';

export function isRetiredRow(row: RaceResult): boolean {
  if (/lapped/i.test(row.status)) return false;
  return isDnf(row.status) || /did not start|disqualified|excluded|withdrawn/i.test(row.status);
}

export function getLeaderLaps(rows: RaceResult[]): number {
  if (rows.length === 0) return 0;
  return Math.max(0, ...rows.map((r) => r.laps));
}

export function parseGapSeconds(text: string | null | undefined): number | null {
  if (!text) return null;
  const cleaned = text.trim().replace(/^\+/, '');
  if (!cleaned) return null;
  const colonMatch = /^(\d+):(\d+(?:\.\d+)?)$/.exec(cleaned);
  if (colonMatch?.[1] && colonMatch[2]) {
    const mins = Number.parseInt(colonMatch[1], 10);
    const secs = Number.parseFloat(colonMatch[2]);
    return Number.isFinite(mins) && Number.isFinite(secs) ? mins * 60 + secs : null;
  }
  if (/^\d+(?:\.\d+)?$/.test(cleaned)) {
    const secs = Number.parseFloat(cleaned);
    return Number.isFinite(secs) ? secs : null;
  }
  return null;
}

export function parseLapDurationMs(lap: string | null | undefined): number | null {
  const secs = parseGapSeconds(lap);
  return secs !== null ? Math.round(secs * 1000) : null;
}

export interface FormattedClassificationTime {
  label: string;
  kind: 'winner' | 'gap' | 'lapped' | 'retired';
  gapSeconds: number | null;
  lapsDown: number;
}

/**
 * Honestly formats race finishing time/gap:
 * - Winner: total race time
 * - Retired / DNS / DSQ: status text
 * - Lapped finishers (laps < leaderLaps): "+1 lap" / "+N laps" (NEVER small time deltas!)
 * - Lead-lap finishers: real time gap to winner
 */
export function formatClassificationTime(
  row: RaceResult,
  leaderLaps: number
): FormattedClassificationTime {
  if (row.position === 1) {
    return {
      label: row.timeFormatted ?? row.status,
      kind: 'winner',
      gapSeconds: 0,
      lapsDown: 0,
    };
  }

  if (isRetiredRow(row)) {
    return {
      label: row.status || 'Retired',
      kind: 'retired',
      gapSeconds: null,
      lapsDown: Math.max(0, leaderLaps - row.laps),
    };
  }

  if (leaderLaps > 0 && row.laps < leaderLaps) {
    const down = leaderLaps - row.laps;
    return {
      label: down === 1 ? '+1 lap' : `+${down} laps`,
      kind: 'lapped',
      gapSeconds: null,
      lapsDown: down,
    };
  }

  return {
    label: row.timeFormatted ?? row.status ?? 'Finished',
    kind: 'gap',
    gapSeconds: parseGapSeconds(row.timeFormatted),
    lapsDown: 0,
  };
}

export function formatStartedLabel(grid: number): string {
  if (grid === 1) return 'Pole (P1)';
  if (grid > 1) return `P${grid}`;
  return 'Pit lane';
}

export interface RaceMoments {
  fastestLap: RaceResult | null;
  biggestGain: RaceResult | null;
  biggestDrop: RaceResult | null;
  retirements: RaceResult[];
}

export function computeRaceMoments(rows: RaceResult[]): RaceMoments {
  const retirements = rows.filter(isRetiredRow);
  const classified = rows.filter((r) => !isRetiredRow(r));

  let fastestLap: RaceResult | null = rows.find((r) => r.fastestLapRank === 1) ?? null;
  if (!fastestLap) {
    let bestMs = Infinity;
    for (const r of rows) {
      const ms = parseLapDurationMs(r.fastestLapTime);
      if (ms !== null && ms < bestMs) {
        bestMs = ms;
        fastestLap = r;
      }
    }
  }

  const withGridClassified = classified.filter((r) => r.grid > 0);
  const gainPool = withGridClassified.filter((r) => r.positionsGained > 0);
  const biggestGain =
    gainPool.length > 0
      ? [...gainPool].sort((a, b) => b.positionsGained - a.positionsGained)[0] ?? null
      : withGridClassified[0] ?? null;

  const dropPool = withGridClassified.filter((r) => r.positionsGained < 0);
  const biggestDrop =
    dropPool.length > 0
      ? [...dropPool].sort((a, b) => a.positionsGained - b.positionsGained)[0] ?? null
      : rows.filter((r) => r.grid > 0 && r.positionsGained < 0).sort((a, b) => a.positionsGained - b.positionsGained)[0] ??
        null;

  return { fastestLap, biggestGain, biggestDrop, retirements };
}

export function roundCodeForRace(race: Race): string {
  const byCircuit: Record<string, string> = {
    albert_park: 'AUS',
    shanghai: 'CHN',
    suzuka: 'JPN',
    bahrain: 'BHR',
    jeddah: 'KSA',
    miami: 'MIA',
    imola: 'EMI',
    monaco: 'MON',
    catalunya: 'BCN',
    villeneuve: 'CAN',
    red_bull_ring: 'AUT',
    silverstone: 'GBR',
    spa: 'BEL',
    hungaroring: 'HUN',
    zandvoort: 'NED',
    monza: 'ITA',
    madring: 'ESP',
    baku: 'AZE',
    sepang: 'MAL',
    marina_bay: 'SIN',
    americas: 'USA',
    rodriguez: 'MEX',
    interlagos: 'BRA',
    vegas: 'LVG',
    losail: 'QAT',
    yas_marina: 'UAE',
  };
  return byCircuit[race.circuit.id] ?? race.circuit.country.slice(0, 3).toUpperCase();
}
