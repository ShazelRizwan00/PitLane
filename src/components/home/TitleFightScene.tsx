import { useMotionValueEvent, useReducedMotion, useScroll } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DriverStanding, Race, SeasonRoundResults } from '@shared/schemas';
import { deriveTurningPoints } from './titleFight';

interface TitleFightSceneProps {
  standings: DriverStanding[];
  rounds: SeasonRoundResults[];
  calendar: Race[];
  loading: boolean;
}

interface LineSpec {
  id: string;
  code: string;
  name: string;
  color: string;
  strokeWidth: number;
  dash?: string;
  hollowEnd?: boolean;
  values: number[];
}

function separateLabels(items: { id: string; rawY: number }[], minGap: number, minY: number, maxY: number) {
  const sorted = [...items].sort((a, b) => a.rawY - b.rawY);
  const adjusted = new Map<string, number>();
  let prevY = minY - minGap;
  for (const item of sorted) {
    const y = Math.max(item.rawY, prevY + minGap);
    adjusted.set(item.id, y);
    prevY = y;
  }
  // Push back up if bottom overflows
  const last = sorted[sorted.length - 1];
  if (last && (adjusted.get(last.id) ?? 0) > maxY) {
    let nextMax = maxY;
    for (let i = sorted.length - 1; i >= 0; i -= 1) {
      const cur = sorted[i]!;
      const curY = Math.min(adjusted.get(cur.id) ?? 0, nextMax);
      adjusted.set(cur.id, curY);
      nextMax = curY - minGap;
    }
  }
  return adjusted;
}

export function TitleFightScene({ standings, rounds, calendar, loading }: TitleFightSceneProps) {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const [scrollRound, setScrollRound] = useState<number | null>(null);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  );

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end end'],
  });

  const series = useMemo<LineSpec[]>(() => {
    const topFour = standings.slice(0, 4);
    const seenTeams = new Set<string>();
    return topFour
      .filter((s) => s.pointsHistory.length > 1)
      .map((s, idx) => {
        const isSecondCar = seenTeams.has(s.constructor.id);
        seenTeams.add(s.constructor.id);
        // Make teammate lines unmistakably distinct (e.g. Russell vs Antonelli in Mercedes)
        const color = isSecondCar && s.constructor.id === 'mercedes' ? '#a6d8d0' : s.constructor.color;
        return {
          id: s.driver.id,
          code: s.driver.code,
          name: s.driver.familyName,
          color,
          strokeWidth: idx === 0 ? 2.8 : isSecondCar ? 1.9 : idx === 1 ? 2.2 : 1.75,
          dash: isSecondCar ? '7 4' : undefined,
          hollowEnd: isSecondCar,
          values: s.pointsHistory,
        };
      });
  }, [standings]);

  const maxLength = useMemo(
    () => Math.max(0, ...series.map((entry) => entry.values.length)),
    [series]
  );

  const maxValue = useMemo(() => {
    const raw = Math.max(0, ...series.flatMap((entry) => entry.values));
    return raw > 0 ? Math.ceil(raw / 100) * 100 : 500;
  }, [series]);

  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    if (reduce || !isDesktop || maxLength <= 1) return;
    const progress = Math.min(1, Math.max(0, (v - 0.08) / 0.78));
    const roundIdx = Math.max(0, Math.min(maxLength - 1, Math.round(progress * (maxLength - 1))));
    setScrollRound(roundIdx);
  });

  const turningPoints = useMemo(
    () => deriveTurningPoints(rounds, standings, calendar),
    [rounds, standings, calendar]
  );

  const roundMetaByNum = useMemo(() => {
    const sorted = [...rounds].sort((a, b) => a.round - b.round);
    return sorted;
  }, [rounds]);

  // Active drawn round: full chart on mobile, reduced motion, or hover; scrubbed on desktop scroll
  const drawnIndex =
    reduce || !isDesktop || hoverIndex !== null || scrollRound === null
      ? Math.max(0, maxLength - 1)
      : scrollRound;

  const inspectIndex = hoverIndex !== null ? hoverIndex : drawnIndex;
  const activeRoundNumber = inspectIndex + 1;
  const activeRoundMeta = roundMetaByNum[inspectIndex];

  const activeTurningPoint = useMemo(() => {
    let latest = turningPoints[0] ?? null;
    for (const tp of turningPoints) {
      if (tp.round <= activeRoundNumber) latest = tp;
    }
    return latest;
  }, [turningPoints, activeRoundNumber]);

  // Chart geometry
  const width = 960;
  const height = 345;
  const padding = { top: 24, right: 112, bottom: 34, left: 48 };
  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  const xAt = (idx: number) =>
    padding.left + (maxLength <= 1 ? 0 : (idx / (maxLength - 1)) * plotW);
  const yAt = (val: number) => padding.top + plotH - (val / maxValue) * plotH;

  const gridTicks = useMemo(() => {
    const step = maxValue <= 300 ? 50 : 100;
    const out: number[] = [];
    for (let t = 0; t <= maxValue; t += step) out.push(t);
    return out;
  }, [maxValue]);

  const endLabels = useMemo(() => {
    const raw = series.map((entry) => {
      const idx = Math.min(entry.values.length - 1, drawnIndex);
      const val = entry.values[idx] ?? 0;
      return { id: entry.id, rawY: yAt(val), val, entry, idx };
    });
    const adjusted = separateLabels(raw, 20, padding.top + 8, padding.top + plotH - 4);
    return raw.map((item) => ({ ...item, y: adjusted.get(item.id) ?? item.rawY }));
  }, [series, drawnIndex, maxLength, maxValue]);

  const handlePointer = (clientX: number, rect: DOMRect) => {
    if (maxLength <= 1) return;
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    const ratio = Math.min(1, Math.max(0, (relX - padding.left) / plotW));
    setHoverIndex(Math.round(ratio * (maxLength - 1)));
  };

  const leaderSeries = series[0];

  return (
    <section
      id="title-fight"
      ref={sectionRef}
      aria-label="2026 Championship Title Fight"
      className={`relative border-t border-line/70 bg-ink ${reduce ? 'py-24' : 'md:h-[210vh]'}`}
    >
      <div className={`${reduce ? '' : 'md:sticky md:top-0 md:flex md:min-h-screen md:flex-col md:justify-center md:pt-20 md:pb-6'} py-20 md:py-0`}>
        <div className="shell">
          <div className="flex flex-wrap items-end justify-between gap-6 border-b border-line pb-6">
            <div>
              <p className="text-[13px] text-ash">Round-by-round points trajectory (Grand Prix + Sprint)</p>
              <h2 className="display-cut mt-2.5 text-[clamp(2.2rem,5vw,4.4rem)] text-chalk">
                The title fight
              </h2>
            </div>

            <div className="text-right">
              <p className="num text-[clamp(1.6rem,3vw,2.5rem)] font-medium leading-none text-chalk">
                R{String(activeRoundNumber).padStart(2, '0')}
                <span className="text-ash-dim"> / {String(maxLength || 23).padStart(2, '0')}</span>
              </p>
              <p className="mt-1.5 text-[12px] text-ash">
                {activeRoundMeta?.raceName ?? 'Cumulative points'}
              </p>
            </div>
          </div>

          {loading && series.length === 0 ? (
            <div className="mt-10 h-[360px] animate-pulse border border-line/50 bg-white/[0.015]" />
          ) : series.length > 0 ? (
            <div className="mt-8">
              <svg
                viewBox={`0 0 ${width} ${height}`}
                className="h-auto w-full touch-none select-none overflow-visible"
                role="img"
                aria-label={`Cumulative championship points through round ${maxLength} for ${series.map((s) => s.name).join(', ')}`}
                onPointerMove={(e) => handlePointer(e.clientX, e.currentTarget.getBoundingClientRect())}
                onPointerLeave={() => setHoverIndex(null)}
              >
                {/* Horizontal hairlines */}
                {gridTicks.map((tick) => {
                  const y = yAt(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={padding.left}
                        x2={width - padding.right}
                        y1={y}
                        y2={y}
                        stroke="#192136"
                        strokeWidth={1}
                        strokeDasharray={tick === 0 ? undefined : '2 5'}
                      />
                      <text
                        x={padding.left - 10}
                        y={y + 4}
                        textAnchor="end"
                        fill="#5d677e"
                        fontSize={11}
                        fontFamily="var(--font-mono)"
                      >
                        {tick}
                      </text>
                    </g>
                  );
                })}

                {/* X-axis round ticks */}
                {[0, 3, 6, 9, 12, 15, 18, 21, maxLength - 1]
                  .filter((idx, pos, arr) => idx >= 0 && idx < maxLength && arr.indexOf(idx) === pos)
                  .map((idx) => (
                    <text
                      key={idx}
                      x={xAt(idx)}
                      y={height - 10}
                      textAnchor="middle"
                      fill="#5d677e"
                      fontSize={10.5}
                      fontFamily="var(--font-mono)"
                    >
                      R{String(idx + 1).padStart(2, '0')}
                    </text>
                  ))}

                {/* Turning-point marker ticks along leader trajectory */}
                {leaderSeries
                  ? turningPoints
                      .filter((tp) => tp.round - 1 <= drawnIndex)
                      .map((tp) => {
                        const idx = Math.min(maxLength - 1, tp.round - 1);
                        const val = leaderSeries.values[idx] ?? 0;
                        return (
                          <g key={`${tp.label}-${tp.round}`}>
                            <line
                              x1={xAt(idx)}
                              x2={xAt(idx)}
                              y1={yAt(val)}
                              y2={padding.top + plotH}
                              stroke={tp.color}
                              strokeOpacity={0.22}
                              strokeWidth={1}
                              strokeDasharray="2 4"
                            />
                            <circle
                              cx={xAt(idx)}
                              cy={yAt(val)}
                              r={3}
                              fill="#04060e"
                              stroke={tp.color}
                              strokeWidth={1.6}
                            />
                          </g>
                        );
                      })
                  : null}

                {/* Contender lines */}
                {series.map((entry) => {
                  const fullPts = entry.values.map((v, i) => `${xAt(i)},${yAt(v)}`).join(' ');
                  const drawnPts = entry.values
                    .slice(0, drawnIndex + 1)
                    .map((v, i) => `${xAt(i)},${yAt(v)}`)
                    .join(' ');
                  const tipIdx = Math.min(entry.values.length - 1, drawnIndex);
                  const tipVal = entry.values[tipIdx] ?? 0;

                  return (
                    <g key={entry.id}>
                      {/* Faint ghost track showing full season horizon so frame never feels blank */}
                      <polyline
                        points={fullPts}
                        fill="none"
                        stroke={entry.color}
                        strokeWidth={1}
                        strokeDasharray={entry.dash}
                        opacity={0.14}
                      />
                      {/* Active drawn trajectory */}
                      <polyline
                        points={drawnPts}
                        fill="none"
                        stroke={entry.color}
                        strokeWidth={entry.strokeWidth}
                        strokeDasharray={entry.dash}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <circle
                        cx={xAt(tipIdx)}
                        cy={yAt(tipVal)}
                        r={entry.hollowEnd ? 4 : 3.8}
                        fill={entry.hollowEnd ? '#04060e' : entry.color}
                        stroke={entry.hollowEnd ? entry.color : '#f3efe6'}
                        strokeWidth={entry.hollowEnd ? 2 : 1.2}
                      />
                    </g>
                  );
                })}

                {/* Crosshair when inspecting via hover or keyboard */}
                <line
                  x1={xAt(inspectIndex)}
                  x2={xAt(inspectIndex)}
                  y1={padding.top}
                  y2={padding.top + plotH}
                  stroke="#f3efe6"
                  strokeOpacity={hoverIndex !== null ? 0.38 : 0.16}
                  strokeWidth={1}
                  strokeDasharray="3 4"
                />

                {/* Direct end-of-line labels */}
                {endLabels.map(({ id, entry, val, y }) => (
                  <text
                    key={id}
                    x={width - padding.right + 12}
                    y={y + 4}
                    fill={entry.color}
                    fontSize={11.5}
                    fontFamily="var(--font-mono)"
                    fontWeight={entry.dash ? 400 : 600}
                  >
                    {entry.code} {val}
                  </text>
                ))}
              </svg>

              {/* Accessible keyboard scrubber for round-by-round inspection */}
              <div className="mt-2 flex items-center gap-4">
                <label htmlFor="title-fight-scrubber" className="text-[11.5px] text-ash-dim">
                  Inspect round
                </label>
                <input
                  id="title-fight-scrubber"
                  type="range"
                  min={1}
                  max={Math.max(1, maxLength)}
                  value={activeRoundNumber}
                  onChange={(e) => setHoverIndex(Number(e.target.value) - 1)}
                  className="h-[2px] flex-1 cursor-pointer appearance-none bg-line accent-[#f3efe6]"
                />
                {hoverIndex !== null ? (
                  <button
                    type="button"
                    onClick={() => setHoverIndex(null)}
                    className="text-[11.5px] text-ash hover:text-chalk"
                  >
                    Follow scroll
                  </button>
                ) : null}
              </div>

              {/* Active turning-point caption + live round standings strip */}
              <div className="mt-6 flex flex-col justify-between gap-5 border-t border-line pt-5 lg:flex-row lg:items-baseline">
                <div className="max-w-xl">
                  {activeTurningPoint ? (
                    <>
                      <span
                        className="num text-[11.5px] font-medium"
                        style={{ color: activeTurningPoint.color }}
                      >
                        {activeTurningPoint.label}
                      </span>
                      <p className="mt-1 text-[15px] font-medium text-chalk">
                        {activeTurningPoint.headline}
                      </p>
                      <p className="mt-0.5 text-[13px] text-ash">{activeTurningPoint.detail}</p>
                    </>
                  ) : null}
                </div>

                {/* Distinct line legend + current round points */}
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  {series.map((entry) => {
                    const val = entry.values[Math.min(entry.values.length - 1, inspectIndex)] ?? 0;
                    return (
                      <div key={entry.id} className="inline-flex items-center gap-2">
                        <svg width="22" height="6" aria-hidden>
                          <line
                            x1="0"
                            x2="22"
                            y1="3"
                            y2="3"
                            stroke={entry.color}
                            strokeWidth={entry.strokeWidth}
                            strokeDasharray={entry.dash}
                          />
                        </svg>
                        <span className="text-[12px] text-ash">{entry.name}</span>
                        <span className="num text-[12.5px] font-medium text-chalk">{val}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
