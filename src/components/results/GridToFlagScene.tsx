import { useReducedMotion } from 'motion/react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { RaceResult } from '@shared/schemas';
import { isRetiredRow } from './resultsUtils';

/**
 * Scene 4 — Grid to Flag.
 * Signature animation showing starting grid order sliding smoothly to final classification
 * leaving team-colour trails. Retirements peel off and dim.
 * Honest disclosure: Start & Finish only (NOT lap-by-lap positions).
 */
export function GridToFlagScene({
  rows,
  replayKey,
}: {
  rows: RaceResult[];
  replayKey: number;
}) {
  const reduce = useReducedMotion();
  const [progress, setProgress] = useState<number>(reduce ? 1 : 0);
  const [playing, setPlaying] = useState<boolean>(!reduce);
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  useEffect(() => {
    if (reduce) {
      setProgress(1);
      setPlaying(false);
      return;
    }
    setProgress(0);
    setPlaying(true);
  }, [replayKey, reduce]);

  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let lastTs = performance.now();
    const durationSec = 2.4;

    const tick = (now: number) => {
      const dt = Math.min(0.08, (now - lastTs) / 1000);
      lastTs = now;
      setProgress((prev) => {
        const next = prev + dt / durationSec;
        if (next >= 1) {
          setPlaying(false);
          return 1;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing]);

  const entries = useMemo(() => {
    if (rows.length === 0) return [];
    const byGrid = [...rows].sort((a, b) => {
      const ga = a.grid > 0 ? a.grid : 99;
      const gb = b.grid > 0 ? b.grid : 99;
      return ga - gb || a.position - b.position;
    });
    const gridIndexMap = new Map<string, number>();
    byGrid.forEach((r, idx) => gridIndexMap.set(r.driver.id, idx));

    return rows.map((row, finishIdx) => {
      const startIdx = gridIndexMap.get(row.driver.id) ?? finishIdx;
      const retired = isRetiredRow(row);
      return { row, startIdx, finishIdx, retired };
    });
  }, [rows]);

  const rowH = 26;
  const topPad = 34;
  const svgH = topPad + Math.max(1, entries.length) * rowH + 28;
  const svgW = 940;
  const leftX = 148;
  const rightX = 780;

  const eased = 1 - Math.pow(1 - progress, 3);

  return (
    <section
      id="scene-grid-to-flag"
      aria-labelledby="scene-g2f-heading"
      className="border-b border-white/10 bg-[#04060E] py-16 sm:py-24"
    >
      <div className="shell space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              Grid to flag · Start vs finish only (not lap-by-lap positions)
            </p>
            <h2
              id="scene-g2f-heading"
              className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              How the order moved
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (progress >= 1) setProgress(0);
                setPlaying((p) => (progress >= 1 ? true : !p));
              }}
              className="num inline-flex items-center gap-1.5 rounded-[3px] border border-white/15 bg-white/[0.06] px-3 py-1.5 text-[10.5px] uppercase tracking-[0.12em] text-chalk transition-colors hover:border-chalk"
            >
              {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              {playing ? 'Pause' : progress >= 1 ? 'Replay' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => {
                setProgress(0);
                setPlaying(true);
              }}
              aria-label="Replay grid to flag animation"
              className="flex size-8 items-center justify-center rounded-[3px] border border-white/12 text-ash transition-colors hover:border-white/40 hover:text-chalk"
            >
              <RotateCcw className="size-3.5" />
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(progress * 100)}
              onChange={(e) => {
                setPlaying(false);
                setProgress(Number(e.target.value) / 100);
              }}
              aria-label="Grid to flag animation progress"
              className="w-28 cursor-pointer accent-[#f3efe6] sm:w-36"
            />
          </div>
        </div>

        <div className="overflow-x-auto pb-2">
          <svg
            viewBox={`0 0 ${svgW} ${svgH}`}
            className="block h-auto w-full min-w-[660px] select-none"
            role="img"
            aria-label="Starting grid positions sliding to final finishing order"
            onMouseLeave={() => setHoveredId(null)}
          >
            <text x={12} y={18} fill="#5d677e" fontSize={10} fontFamily="var(--font-mono)">
              STARTING GRID
            </text>
            <text x={rightX + 16} y={18} fill="#5d677e" fontSize={10} fontFamily="var(--font-mono)">
              FINISH ORDER
            </text>

            {entries.map(({ row, startIdx, finishIdx, retired }) => {
              const y1 = topPad + startIdx * rowH + rowH / 2;
              const y2 = retired
                ? topPad + finishIdx * rowH + rowH / 2 + 12
                : topPad + finishIdx * rowH + rowH / 2;
              const endX = retired ? leftX + (rightX - leftX) * 0.62 : rightX;
              const midX1 = leftX + (endX - leftX) * 0.42;
              const midX2 = leftX + (endX - leftX) * 0.62;
              const color = row.constructor.color || '#29b6ff';
              const isHighlighted = hoveredId === null ? true : hoveredId === row.driver.id;
              const isFocused = hoveredId === row.driver.id;

              // Cubic Bézier path
              const d = `M ${leftX} ${y1} C ${midX1} ${y1}, ${midX2} ${y2}, ${endX} ${y2}`;

              // Interpolate dot position along cubic Bézier
              const t = eased;
              const u = 1 - t;
              const cx = u ** 3 * leftX + 3 * u ** 2 * t * midX1 + 3 * u * t ** 2 * midX2 + t ** 3 * endX;
              const cy = u ** 3 * y1 + 3 * u ** 2 * t * y1 + 3 * u * t ** 2 * y2 + t ** 3 * y2;

              const deltaStr =
                retired
                  ? `DNF L${row.laps}`
                  : row.positionsGained > 0
                    ? `+${row.positionsGained}`
                    : row.positionsGained < 0
                      ? `${row.positionsGained}`
                      : '0';

              return (
                <g
                  key={row.driver.id}
                  onMouseEnter={() => setHoveredId(row.driver.id)}
                  onFocus={() => setHoveredId(row.driver.id)}
                  tabIndex={0}
                  className="cursor-pointer focus:outline-none"
                  opacity={isHighlighted ? (retired && !isFocused ? 0.42 : 1) : 0.14}
                >
                  {/* Start Label */}
                  <text x={12} y={y1 + 4} fill="#5d677e" fontSize={10.5} fontFamily="var(--font-mono)">
                    {row.grid > 0 ? `G${String(row.grid).padStart(2, '0')}` : 'PL '}
                  </text>
                  <text x={50} y={y1 + 4} fill="#f3efe6" fontSize={11} fontWeight={600} fontFamily="var(--font-mono)">
                    {row.driver.code}
                  </text>
                  <rect x={88} y={y1 - 6} width={3} height={12} rx={1.5} fill={color} />

                  {/* Trail curve */}
                  <path
                    d={d}
                    fill="none"
                    stroke={color}
                    strokeWidth={isFocused ? 3.2 : 1.7}
                    strokeOpacity={retired ? 0.55 : 0.78}
                    strokeDasharray={retired ? '4 5' : undefined}
                    pathLength={1}
                    style={{
                      strokeDashoffset: retired ? 0 : 1 - eased,
                      opacity: Math.max(0.18, eased),
                    }}
                  />

                  {/* Moving driver marker */}
                  <circle cx={cx} cy={cy} r={isFocused ? 6 : 4} fill={color} stroke="#04060e" strokeWidth={1.5} />

                  {/* Retired marker mid-track */}
                  {retired ? (
                    <text
                      x={endX + 10}
                      y={y2 + 4}
                      fill="#ff1e32"
                      fontSize={10}
                      fontFamily="var(--font-mono)"
                      opacity={eased > 0.65 ? 1 : 0}
                    >
                      ✕ {row.driver.code} · {deltaStr}
                    </text>
                  ) : (
                    <g opacity={eased > 0.35 ? 1 : 0.3}>
                      <text x={rightX + 16} y={y2 + 4} fill="#949db0" fontSize={10.5} fontFamily="var(--font-mono)">
                        P{String(row.position).padStart(2, '0')}
                      </text>
                      <text x={rightX + 48} y={y2 + 4} fill="#f3efe6" fontSize={11} fontWeight={600} fontFamily="var(--font-mono)">
                        {row.driver.code}
                      </text>
                      <text
                        x={rightX + 86}
                        y={y2 + 4}
                        fill={
                          row.positionsGained > 0
                            ? '#29b6ff'
                            : row.positionsGained < 0
                              ? '#ffaa33'
                              : '#5d677e'
                        }
                        fontSize={10.5}
                        fontFamily="var(--font-mono)"
                      >
                        ({deltaStr})
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </section>
  );
}
