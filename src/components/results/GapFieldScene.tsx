import { useMemo, useState } from 'react';
import type { RaceResult } from '@shared/schemas';
import { formatClassificationTime } from './resultsUtils';

/**
 * Scene 5 — Gap Field.
 * Spaces lead-lap finishers along a horizontal straight by their REAL time gaps.
 * Lapped and retired cars are listed separately (never compressed onto seconds scale).
 */
export function GapFieldScene({
  rows,
  leaderLaps,
}: {
  rows: RaceResult[];
  leaderLaps: number;
}) {
  const [hovered, setHovered] = useState<RaceResult | null>(null);

  const { leadLap, lapped, retired, maxGap } = useMemo(() => {
    const ll: { row: RaceResult; gap: number }[] = [];
    const lap: { row: RaceResult; label: string }[] = [];
    const ret: RaceResult[] = [];
    for (const row of rows) {
      const t = formatClassificationTime(row, leaderLaps);
      if (t.kind === 'winner') ll.push({ row, gap: 0 });
      else if (t.kind === 'gap' && t.gapSeconds !== null) ll.push({ row, gap: t.gapSeconds });
      else if (t.kind === 'lapped') lap.push({ row, label: t.label });
      else ret.push(row);
    }
    const maxG = Math.max(10, ...ll.map((e) => e.gap));
    return { leadLap: ll, lapped: lap, retired: ret, maxGap: maxG };
  }, [rows, leaderLaps]);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
    pct: r * 100,
    label: r === 0 ? '0.0s' : `+${(maxGap * r).toFixed(1)}s`,
  }));

  return (
    <section
      id="scene-gap-field"
      aria-labelledby="scene-gap-heading"
      className="border-b border-white/10 bg-[#04060E] py-16 sm:py-24"
    >
      <div className="shell space-y-8">
        <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              Gap field · Lead-lap finishers spaced by real time
            </p>
            <h2
              id="scene-gap-heading"
              className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              Battles and lone drives
            </h2>
          </div>

          <p className="num text-[11px] text-ash">
            {hovered
              ? `P${hovered.position} ${hovered.driver.fullName} · ${formatClassificationTime(hovered, leaderLaps).label}`
              : 'Hover or focus a car marker to inspect'}
          </p>
        </div>

        {/* Horizontal Proportional Time-Gap Straight */}
        <div className="overflow-x-auto pb-2">
          <div className="min-w-[600px] space-y-2 pt-2">
            <div className="relative h-[168px] border-y border-white/10 bg-white/[0.015]">
              {/* Center track line */}
              <div className="absolute inset-x-4 top-1/2 h-[2px] -translate-y-1/2 bg-white/12" aria-hidden />
              {/* Chequered finish gate on left */}
              <div className="absolute inset-y-0 left-4 w-[3px] bg-chalk/60" aria-hidden />

              {leadLap.map(({ row, gap }, idx) => {
                const pct = 2 + (gap / maxGap) * 94;
                // Stagger vertical callout lanes to keep close fights readable
                const above = idx % 2 === 0;
                const laneOffset = (idx % 4) < 2 ? 16 : 44;
                const color = row.constructor.color || '#29b6ff';
                return (
                  <button
                    key={row.driver.id}
                    type="button"
                    onMouseEnter={() => setHovered(row)}
                    onFocus={() => setHovered(row)}
                    onMouseLeave={() => setHovered(null)}
                    aria-label={`P${row.position} ${row.driver.fullName}, ${gap === 0 ? 'Winner' : `+${gap.toFixed(3)}s`}`}
                    className="group absolute top-1/2 -translate-x-1/2 -translate-y-1/2 focus:outline-none"
                    style={{ left: `${pct}%` }}
                  >
                    <span
                      className="block h-5 w-2 rounded-[1px] ring-1 ring-[#04060E] transition-transform group-hover:scale-125 group-focus:scale-125"
                      style={{ backgroundColor: color }}
                    />
                    <span
                      className="num absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[9.5px] font-semibold text-chalk"
                      style={above ? { bottom: `${laneOffset}px` } : { top: `${laneOffset}px` }}
                    >
                      {row.driver.code}
                    </span>
                    <span
                      className="absolute left-1/2 w-px -translate-x-1/2 bg-white/18"
                      style={
                        above
                          ? { bottom: '12px', height: `${Math.max(4, laneOffset - 12)}px` }
                          : { top: '12px', height: `${Math.max(4, laneOffset - 12)}px` }
                      }
                      aria-hidden
                    />
                  </button>
                );
              })}
            </div>

            <div className="num flex items-center justify-between px-4 text-[10px] text-ash-dim">
              {ticks.map((t) => (
                <span key={t.label}>{t.label}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Separate Lapped & Retired Lists */}
        <div className="grid grid-cols-1 gap-6 pt-2 md:grid-cols-2">
          <div className="border-t border-white/12 pt-4">
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">
              Lapped finishers ({lapped.length})
            </p>
            {lapped.length === 0 ? (
              <p className="mt-2 text-[13px] text-ash-dim">All classified finishers ended on the lead lap.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {lapped.map(({ row, label }) => (
                  <li
                    key={row.driver.id}
                    className="num inline-flex items-center gap-2 rounded-[3px] border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11.5px]"
                  >
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: row.constructor.color }}
                      aria-hidden
                    />
                    <span className="text-ash-dim">P{row.position}</span>
                    <span className="font-semibold text-chalk">{row.driver.code}</span>
                    <span className="text-ash">{label}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="border-t border-white/12 pt-4">
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">
              Retired / non-starters ({retired.length})
            </p>
            {retired.length === 0 ? (
              <p className="mt-2 text-[13px] text-ash-dim">Zero retirements — 100% finish rate.</p>
            ) : (
              <ul className="mt-3 flex flex-wrap gap-2">
                {retired.map((row) => (
                  <li
                    key={row.driver.id}
                    className="num inline-flex items-center gap-2 rounded-[3px] border border-accent/25 bg-accent/8 px-2.5 py-1.5 text-[11.5px]"
                  >
                    <span className="text-accent">P{row.position}</span>
                    <span className="font-semibold text-chalk">{row.driver.code}</span>
                    <span className="text-ash">
                      {row.status} (L{row.laps})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
