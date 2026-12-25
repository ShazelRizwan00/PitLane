import type { Lap, SessionDriver, Stint, TelemetryPoint } from '@shared/schemas';

export interface LapClassification {
  lap: Lap;
  isPitOut: boolean;
  isPitIn: boolean;
  isSlow: boolean;
  isBest: boolean;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
  }
  return sorted[mid] ?? 0;
}

/**
 * Mark pit-out, pit-in (from stint boundaries), unusually slow laps
 * (> median clean lap + 4.0s), and the driver's personal best timed lap.
 */
export function classifyDriverLaps(laps: Lap[], stints: Stint[]): {
  maxLap: number;
  byLapNumber: Map<number, LapClassification>;
  bestLapNumber: number | null;
  bestDuration: number | null;
  medianCleanDuration: number | null;
  pitInSet: Set<number>;
} {
  const maxLap = Math.max(
    ...laps.map((l) => l.lapNumber),
    ...stints.map((s) => s.lapEnd),
    0
  );

  const sortedStints = [...stints].sort((a, b) => a.stintNumber - b.stintNumber);
  const pitInSet = new Set<number>();
  for (let i = 0; i < sortedStints.length - 1; i += 1) {
    const stint = sortedStints[i];
    if (stint && stint.lapEnd > 0) pitInSet.add(stint.lapEnd);
  }

  const cleanDurations = laps
    .filter(
      (lap) =>
        lap.duration !== null &&
        lap.duration > 0 &&
        !lap.isPitOutLap &&
        !pitInSet.has(lap.lapNumber)
    )
    .map((lap) => lap.duration as number);

  const medianCleanDuration = cleanDurations.length > 0 ? median(cleanDurations) : null;
  const slowThreshold = medianCleanDuration !== null ? medianCleanDuration + 4.0 : null;

  let bestLapNumber: number | null = null;
  let bestDuration: number | null = null;
  for (const lap of laps) {
    if (lap.duration === null || lap.duration <= 0) continue;
    if (bestDuration === null || lap.duration < bestDuration) {
      bestDuration = lap.duration;
      bestLapNumber = lap.lapNumber;
    }
  }

  const byLapNumber = new Map<number, LapClassification>();
  for (const lap of laps) {
    const isPitOut = lap.isPitOutLap;
    const isPitIn = pitInSet.has(lap.lapNumber);
    const isSlow =
      lap.duration !== null &&
      slowThreshold !== null &&
      lap.duration > slowThreshold &&
      !isPitOut &&
      !isPitIn;
    byLapNumber.set(lap.lapNumber, {
      lap,
      isPitOut,
      isPitIn,
      isSlow,
      isBest: lap.lapNumber === bestLapNumber,
    });
  }

  return {
    maxLap,
    byLapNumber,
    bestLapNumber,
    bestDuration,
    medianCleanDuration,
    pitInSet,
  };
}

/** Pick the fastest clean lap that has a valid dateStart so per-lap telemetry loads immediately. */
export function pickDefaultLap(laps: Lap[]): Lap | null {
  const withStart = laps.filter((lap) => Boolean(lap.dateStart) && lap.duration !== null && lap.duration > 0);
  if (withStart.length > 0) {
    const clean = withStart.filter((lap) => !lap.isPitOutLap);
    const pool = clean.length > 0 ? clean : withStart;
    return pool.reduce((best, curr) => ((curr.duration ?? Infinity) < (best.duration ?? Infinity) ? curr : best));
  }
  const anyStart = laps.find((lap) => Boolean(lap.dateStart));
  return anyStart ?? laps[0] ?? null;
}

export function isRedBullDriver(driver: SessionDriver | undefined): boolean {
  if (!driver) return true;
  return /red bull/i.test(driver.teamName) && !/racing bulls|rb\b|vcarb/i.test(driver.teamName);
}

export function formatSignedDelta(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '—';
  const sign = seconds > 0 ? '+' : seconds < 0 ? '−' : '';
  return `${sign}${Math.abs(seconds).toFixed(3)}s`;
}

/**
 * Shift-aware 60fps telemetry interpolation between ~3.7 Hz OpenF1 samples.
 * Linearly interpolates speed, throttle, brake, and RPM within the same gear,
 * while holding pre-/post-shift RPM cleanly across gear changes so the audio
 * synthesizer triggers crisp upshift ignition cuts and downshift blips.
 */
export function sampleTelemetryAtTime(
  points: TelemetryPoint[],
  timeSec: number
): TelemetryPoint | null {
  if (points.length === 0) return null;
  if (points.length === 1) return points[0]!;

  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (timeSec <= first.t) return first;
  if (timeSec >= last.t) return last;

  let lo = 0;
  let hi = points.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if ((points[mid]?.t ?? 0) <= timeSec) lo = mid;
    else hi = mid;
  }

  const a = points[lo]!;
  const b = points[hi]!;
  const span = Math.max(1e-6, b.t - a.t);
  const f = Math.min(1, Math.max(0, (timeSec - a.t) / span));
  const lerp = (x: number, y: number): number => x + (y - x) * f;
  const isShift = a.gear !== b.gear;

  return {
    t: timeSec,
    date: f < 0.5 ? a.date : b.date,
    speed: lerp(a.speed, b.speed),
    throttle: lerp(a.throttle, b.throttle),
    brake: lerp(a.brake, b.brake),
    gear: isShift ? (f < 0.5 ? a.gear : b.gear) : a.gear,
    drs: a.drs,
    rpm: isShift ? (f < 0.5 ? a.rpm : b.rpm) : lerp(a.rpm, b.rpm),
  };
}

/** Distance-aligned ghost comparison series built from raw telemetry samples. */
export interface AlignedGhostSample {
  distRatio: number; // 0..1
  primarySpeed: number;
  ghostSpeed: number;
  primaryTime: number;
  ghostTime: number;
  delta: number; // primaryTime - ghostTime (negative = primary ahead)
}

function buildDistanceTable(points: { t: number; speed: number }[]): {
  totalDist: number;
  samples: { distRatio: number; t: number; speed: number }[];
} {
  if (points.length < 2) return { totalDist: 0, samples: [] };
  const cumulative: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    const dt = Math.max(0, curr.t - prev.t);
    const avgMps = ((Math.max(0, prev.speed) + Math.max(0, curr.speed)) / 2) / 3.6;
    total += avgMps * dt;
    cumulative.push(total);
  }
  if (total <= 0) return { totalDist: 0, samples: [] };
  return {
    totalDist: total,
    samples: points.map((p, idx) => ({
      distRatio: (cumulative[idx] ?? 0) / total,
      t: p.t,
      speed: p.speed,
    })),
  };
}

function interpolateAtDistance(
  table: { distRatio: number; t: number; speed: number }[],
  ratio: number
): { t: number; speed: number } {
  if (table.length === 0) return { t: 0, speed: 0 };
  if (ratio <= 0) return { t: table[0]!.t, speed: table[0]!.speed };
  if (ratio >= 1) {
    const last = table[table.length - 1]!;
    return { t: last.t, speed: last.speed };
  }
  let lo = 0;
  let hi = table.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if ((table[mid]?.distRatio ?? 0) <= ratio) lo = mid;
    else hi = mid;
  }
  const a = table[lo]!;
  const b = table[hi]!;
  const span = Math.max(1e-6, b.distRatio - a.distRatio);
  const f = Math.min(1, Math.max(0, (ratio - a.distRatio) / span));
  return {
    t: a.t + (b.t - a.t) * f,
    speed: a.speed + (b.speed - a.speed) * f,
  };
}

export function alignGhostLaps(
  primaryPoints: { t: number; speed: number }[],
  ghostPoints: { t: number; speed: number }[],
  bins = 220
): AlignedGhostSample[] {
  const primaryTable = buildDistanceTable(primaryPoints);
  const ghostTable = buildDistanceTable(ghostPoints);
  if (primaryTable.samples.length < 2 || ghostTable.samples.length < 2) return [];

  const result: AlignedGhostSample[] = [];
  for (let i = 0; i <= bins; i += 1) {
    const distRatio = i / bins;
    const p = interpolateAtDistance(primaryTable.samples, distRatio);
    const g = interpolateAtDistance(ghostTable.samples, distRatio);
    result.push({
      distRatio,
      primarySpeed: p.speed,
      ghostSpeed: g.speed,
      primaryTime: p.t,
      ghostTime: g.t,
      delta: p.t - g.t,
    });
  }
  return result;
}
