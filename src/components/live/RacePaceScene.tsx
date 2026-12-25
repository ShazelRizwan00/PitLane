import { useMemo, useState } from 'react';
import type { Lap, Stint } from '@shared/schemas';
import { StateBlock } from '@/components/ui/kit';
import { formatLapTime } from '@/lib/format';
import { classifyDriverLaps } from './liveUtils';

/**
 * Scene 5 — Race Pace.
 * Displays EVERY lap from L1 to the final session lap (no silent truncation).
 * Marks fastest, active, pit-out/pit-in, and unusually slow laps (> median + 4s).
 * Clicking any lap loads it into the Cockpit and The Lap above.
 */
export function RacePaceScene({
  laps,
  stints,
  sessionMaxLap,
  driverCode,
  teamColor,
  selectedLapNumber,
  onSelectLap,
}: {
  laps: Lap[];
  stints: Stint[];
  sessionMaxLap: number;
  driverCode: string;
  teamColor: string;
  selectedLapNumber: number | null;
  onSelectLap: (lapNumber: number) => void;
}) {
  const [hoveredLap, setHoveredLap] = useState<number | null>(null);

  const classified = useMemo(() => classifyDriverLaps(laps, stints), [laps, stints]);
  const totalLaps = Math.max(sessionMaxLap, classified.maxLap, 0);

  const missingDurations = useMemo(() => {
    let count = 0;
    for (let i = 1; i <= totalLaps; i += 1) {
      const entry = classified.byLapNumber.get(i);
      if (!entry || entry.lap.duration === null || entry.lap.duration <= 0) count += 1;
    }
    return count;
  }, [totalLaps, classified]);

  if (totalLaps === 0) {
    return (
      <section id="scene-pace" className="border-b border-white/[0.08] py-14 sm:py-20">
        <div className="shell">
          <StateBlock
            title="No lap times recorded for this driver"
            message="Select another driver from the timing tower below."
          />
        </div>
      </section>
    );
  }

  const best = classified.bestDuration ?? 90;
  const medianClean = classified.medianCleanDuration ?? best + 2;
  // Cap normal scale near median + 6s so one Safety Car / pit lap never flattens race pace variation.
  const visualCeiling = Math.max(best + 5, medianClean + 6);
  const span = Math.max(1, visualCeiling - best);

  const lapNumbers = Array.from({ length: totalLaps }, (_, i) => i + 1);
  const inspectedLapNum = hoveredLap ?? selectedLapNumber;
  const inspected = inspectedLapNum ? classified.byLapNumber.get(inspectedLapNum) : undefined;

  return (
    <section id="scene-pace" aria-labelledby="scene-pace-heading" className="border-b border-white/[0.08] py-14 sm:py-20">
      <div className="shell space-y-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              Race pace · All {totalLaps} laps (L1–L{totalLaps})
            </p>
            <h2
              id="scene-pace-heading"
              className="font-display mt-1 text-[clamp(1.85rem,3.6vw,2.9rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              {driverCode} lap progression
            </h2>
          </div>

          <div className="num flex flex-wrap items-center gap-4 text-[10px] uppercase tracking-[0.14em] text-ash-dim">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ backgroundColor: teamColor }} />
              Fastest ({formatLapTime(classified.bestDuration)})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-[1px] bg-amber" />
              Pit lap
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rotate-45 bg-accent" />
              Slow (&gt; +4s)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-[1px] bg-chalk" />
              Selected
            </span>
          </div>
        </div>

        {/* Live Hover / Active Readout */}
        <div className="num flex flex-wrap items-center justify-between gap-2 border-y border-white/[0.08] py-2.5 text-[11px]">
          {inspected ? (
            <div className="flex flex-wrap items-center gap-4">
              <span className="font-semibold text-chalk">Lap {inspected.lap.lapNumber}</span>
              <span className="text-chalk">{formatLapTime(inspected.lap.duration)}</span>
              {inspected.lap.duration !== null && classified.bestDuration !== null ? (
                <span className="text-ash">
                  {inspected.isBest
                    ? 'Personal best'
                    : `+${(inspected.lap.duration - classified.bestDuration).toFixed(3)}s`}
                </span>
              ) : null}
              {inspected.isPitOut ? (
                <span className="rounded-[2px] border border-amber/50 bg-amber/15 px-1.5 py-0.5 text-[9.5px] text-amber">
                  PIT OUT
                </span>
              ) : null}
              {inspected.isPitIn ? (
                <span className="rounded-[2px] border border-amber/50 bg-amber/15 px-1.5 py-0.5 text-[9.5px] text-amber">
                  PIT IN
                </span>
              ) : null}
              {inspected.isSlow ? (
                <span className="rounded-[2px] border border-accent/50 bg-accent/15 px-1.5 py-0.5 text-[9.5px] text-accent">
                  SLOW LAP
                </span>
              ) : null}
            </div>
          ) : (
            <span className="text-ash-dim">Click any lap bar to load it into Cockpit</span>
          )}
          <span className="text-[10px] text-ash-dim">
            {missingDurations > 0
              ? `${missingDurations} lap${missingDurations === 1 ? '' : 's'} without published duration`
              : `Complete L1–L${totalLaps} dataset`}
          </span>
        </div>

        {/* Full-Width L1..LN Interactive Bar Chart */}
        <div className="overflow-x-auto pb-2">
          <div
            className="flex h-[180px] min-w-[520px] items-end gap-[2px] pt-6 sm:min-w-0 sm:gap-[3px]"
            onMouseLeave={() => setHoveredLap(null)}
            role="list"
            aria-label={`${driverCode} laps 1 to ${totalLaps}`}
          >
            {lapNumbers.map((lapNum) => {
              const entry = classified.byLapNumber.get(lapNum);
              const isSelected = selectedLapNumber === lapNum;
              const isHovered = hoveredLap === lapNum;
              const hasDuration = entry?.lap.duration !== null && entry?.lap.duration !== undefined && entry.lap.duration > 0;
              const isPit = Boolean(entry?.isPitOut || entry?.isPitIn);
              const isSlow = Boolean(entry?.isSlow);
              const isBest = Boolean(entry?.isBest);
              const clamped = hasDuration
                ? Math.min(visualCeiling, Math.max(best, entry!.lap.duration!))
                : best;
              const pct = hasDuration ? 18 + ((clamped - best) / span) * 78 : 8;
              const barColor = isSelected
                ? '#f3efe6'
                : isHovered
                  ? '#ffd000'
                  : isBest
                    ? teamColor
                    : isPit
                      ? '#ffaa33'
                      : isSlow
                        ? '#ff1e32'
                        : 'rgba(243,239,230,0.24)';

              return (
                <button
                  key={lapNum}
                  type="button"
                  role="listitem"
                  disabled={!entry}
                  onMouseEnter={() => setHoveredLap(lapNum)}
                  onFocus={() => setHoveredLap(lapNum)}
                  onClick={() => onSelectLap(lapNum)}
                  aria-label={
                    hasDuration
                      ? `Lap ${lapNum}, ${formatLapTime(entry?.lap.duration)}${isBest ? ', fastest' : ''}${isPit ? ', pit lap' : ''}${isSlow ? ', slow lap' : ''}`
                      : `Lap ${lapNum}, no duration published`
                  }
                  aria-pressed={isSelected}
                  className="group relative flex h-full flex-1 flex-col items-center justify-end focus:outline-none disabled:cursor-default"
                  title={
                    hasDuration
                      ? `L${lapNum} · ${formatLapTime(entry?.lap.duration)}${isPit ? ' · PIT' : ''}${isSlow ? ' · SLOW' : ''}`
                      : `L${lapNum} · no duration`
                  }
                >
                  {isPit || isSlow ? (
                    <span
                      className={`mb-1 size-1.5 shrink-0 ${isSlow ? 'rotate-45 bg-accent' : 'rounded-full bg-amber'}`}
                      aria-hidden
                    />
                  ) : null}
                  <span
                    className={`w-full rounded-t-[1px] transition-opacity ${
                      isSelected ? 'ring-1 ring-chalk/80' : ''
                    } ${!hasDuration ? 'opacity-25' : ''}`}
                    style={{
                      height: `${Math.min(100, pct)}%`,
                      backgroundColor: barColor,
                    }}
                  />
                </button>
              );
            })}
          </div>

          <div className="num mt-2 flex min-w-[520px] items-center justify-between text-[10px] text-ash-dim sm:min-w-0">
            <span>L1</span>
            <span>L{Math.round(totalLaps * 0.25)}</span>
            <span>L{Math.round(totalLaps * 0.5)}</span>
            <span>L{Math.round(totalLaps * 0.75)}</span>
            <span>L{totalLaps}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
