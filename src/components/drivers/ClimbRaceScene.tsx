import { motion, useReducedMotion } from 'motion/react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { DriverStanding, Race } from '@shared/schemas';
import { Segmented } from '@/components/ui/kit';
import { formatPoints } from '@/lib/format';
import { buildTeammateStyleMap, standingsAtRound } from './driversUtils';

type ClimbMode = 'bar' | 'line';
const SPEEDS = [0.5, 1, 2] as const;

/**
 * Scene 3 — The Climb.
 * Bar Race: all drivers grow and overtake round by round with spring layout physics.
 * Line Chart: selectable drivers with solid vs dashed teammate disambiguation & direct labels.
 */
export function ClimbRaceScene({
  standings,
  rounds,
  onSelectDriver,
}: {
  standings: DriverStanding[];
  rounds: Race[];
  onSelectDriver: (standing: DriverStanding) => void;
}) {
  const reduce = useReducedMotion();
  const totalRounds = Math.max(
    1,
    standings[0]?.pointsHistory.length ?? 0,
    rounds.filter((r) => r.isCompleted).length
  );

  const [mode, setMode] = useState<ClimbMode>('bar');
  const [roundIdx, setRoundIdx] = useState<number>(totalRounds - 1);
  const [playing, setPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(1);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    standings.slice(0, 6).map((s) => s.driver.id)
  );
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  useEffect(() => {
    setSelectedIds((prev) => (prev.length > 0 ? prev : standings.slice(0, 6).map((s) => s.driver.id)));
  }, [standings]);

  useEffect(() => {
    if (!playing || mode !== 'bar') return;
    const msPerRound = Math.round(680 / speed);
    const id = window.setInterval(() => {
      setRoundIdx((prev) => {
        if (prev >= totalRounds - 1) {
          setPlaying(false);
          return totalRounds - 1;
        }
        return prev + 1;
      });
    }, msPerRound);
    return () => window.clearInterval(id);
  }, [playing, mode, speed, totalRounds]);

  const rankedAtRound = useMemo(
    () => standingsAtRound(standings, roundIdx),
    [standings, roundIdx]
  );
  const maxAtRound = Math.max(1, rankedAtRound[0]?.points ?? 1);
  const currentRace = rounds[roundIdx];

  const styleMap = useMemo(() => buildTeammateStyleMap(standings), [standings]);

  const lineSeries = useMemo(
    () =>
      standings
        .filter((s) => selectedIds.includes(s.driver.id))
        .map((s) => ({
          standing: s,
          style: styleMap.get(s.driver.id) ?? { dashed: false, color: s.constructor.color },
        })),
    [standings, selectedIds, styleMap]
  );

  const toggleDriverChip = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((x) => x !== id)
          : prev
        : [...prev, id]
    );
  };

  const leaderMaxAll = Math.max(1, standings[0]?.points ?? 1);
  const svgW = 920;
  const svgH = 300;
  const padL = 42;
  const padR = 96;
  const padT = 18;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const xAt = (idx: number) =>
    totalRounds > 1 ? padL + (idx / (totalRounds - 1)) * plotW : padL;
  const yAt = (pts: number) =>
    padT + plotH - (Math.max(0, pts) / leaderMaxAll) * plotH;

  return (
    <section
      id="scene-climb"
      aria-labelledby="scene-climb-heading"
      className="border-b border-white/10 bg-[#04060E] py-16 sm:py-24"
    >
      <div className="shell space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              The climb · Sprint points included · Round {roundIdx + 1} of {totalRounds}
              {currentRace ? ` · ${currentRace.name}` : ''}
            </p>
            <h2
              id="scene-climb-heading"
              className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              Season race
            </h2>
          </div>

          <Segmented
            ariaLabel="Climb visualization mode"
            value={mode}
            onChange={(m) => {
              setMode(m);
              if (m !== 'bar') setPlaying(false);
            }}
            options={[
              { value: 'bar', label: 'Bar race' },
              { value: 'line', label: 'Line chart' },
            ]}
          />
        </div>

        {mode === 'bar' ? (
          <div className="space-y-5">
            {/* Transport controls */}
            <div className="flex flex-col gap-3 border-y border-white/10 py-3.5 md:flex-row md:items-center md:gap-5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (roundIdx >= totalRounds - 1) setRoundIdx(0);
                    setPlaying((p) => (roundIdx >= totalRounds - 1 ? true : !p));
                  }}
                  className="num inline-flex h-9 items-center gap-2 rounded-[3px] border border-white/15 bg-white/[0.06] px-3.5 text-[11px] uppercase tracking-[0.12em] text-chalk transition-colors hover:border-chalk"
                >
                  {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                  {playing ? 'Pause' : roundIdx >= totalRounds - 1 ? 'Replay' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRoundIdx(0);
                    setPlaying(true);
                  }}
                  aria-label="Replay bar race from round 1"
                  className="flex size-9 items-center justify-center rounded-[3px] border border-white/12 text-ash transition-colors hover:border-white/40 hover:text-chalk"
                >
                  <RotateCcw className="size-3.5" />
                </button>
              </div>

              <div className="flex flex-1 items-center gap-3">
                <span className="num w-9 text-[11px] text-chalk">R01</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, totalRounds - 1)}
                  value={roundIdx}
                  onChange={(e) => {
                    setPlaying(false);
                    setRoundIdx(Number(e.target.value));
                  }}
                  aria-label="Season round scrubber"
                  className="h-1.5 flex-1 cursor-pointer accent-[#f3efe6]"
                />
                <span className="num w-9 text-right text-[11px] text-ash-dim">
                  R{String(totalRounds).padStart(2, '0')}
                </span>
              </div>

              <div className="flex items-center gap-1" role="group" aria-label="Playback speed">
                {SPEEDS.map((mult) => (
                  <button
                    key={mult}
                    type="button"
                    onClick={() => setSpeed(mult)}
                    className={`num rounded-[3px] border px-2.5 py-1.5 text-[10.5px] transition-colors ${
                      speed === mult
                        ? 'border-chalk bg-chalk text-[#04060E] font-semibold'
                        : 'border-white/10 text-ash hover:border-white/30 hover:text-chalk'
                    }`}
                  >
                    {mult}×
                  </button>
                ))}
              </div>
            </div>

            {/* Spring-gliding horizontal bars */}
            <div className="space-y-1.5">
              {rankedAtRound.map(({ standing, points, rank }) => {
                const widthPct = Math.max(0.8, (points / maxAtRound) * 100);
                const isTeammateDashed = styleMap.get(standing.driver.id)?.dashed ?? false;
                return (
                  <motion.button
                    key={standing.driver.id}
                    layout={!reduce}
                    transition={
                      reduce ? { duration: 0 } : { type: 'spring', stiffness: 260, damping: 28 }
                    }
                    type="button"
                    onClick={() => onSelectDriver(standing)}
                    className="group flex w-full items-center gap-3 rounded-[3px] px-1 py-1 text-left transition-colors hover:bg-white/[0.04]"
                  >
                    <span className="num w-6 shrink-0 text-right text-[11px] text-ash-dim">
                      {String(rank).padStart(2, '0')}
                    </span>
                    <span className="num w-10 shrink-0 text-[11.5px] font-semibold text-chalk">
                      {standing.driver.code}
                    </span>
                    <div className="relative flex h-5 flex-1 items-center bg-white/[0.035]">
                      <div
                        className="h-full transition-[width] duration-300"
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: standing.constructor.color,
                          opacity: isTeammateDashed ? 0.68 : 0.94,
                        }}
                      />
                    </div>
                    <span className="num w-11 shrink-0 text-right text-[12px] font-medium text-chalk">
                      {formatPoints(points)}
                    </span>
                  </motion.button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Driver Toggle Chips */}
            <div className="flex flex-wrap gap-1.5">
              {standings.slice(0, 14).map((s) => {
                const active = selectedIds.includes(s.driver.id);
                const dashed = styleMap.get(s.driver.id)?.dashed ?? false;
                return (
                  <button
                    key={s.driver.id}
                    type="button"
                    onClick={() => toggleDriverChip(s.driver.id)}
                    className={`num inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-[10.5px] transition-colors ${
                      active
                        ? 'border-chalk/70 bg-white/10 text-chalk font-medium'
                        : 'border-white/10 text-ash-dim hover:border-white/30 hover:text-ash'
                    }`}
                  >
                    <span
                      className={`inline-block h-[2px] w-3 ${dashed ? 'border-t-2 border-dashed' : ''}`}
                      style={
                        dashed
                          ? { borderColor: s.constructor.color }
                          : { backgroundColor: s.constructor.color }
                      }
                      aria-hidden
                    />
                    {s.driver.code}
                  </button>
                );
              })}
              <span className="num ml-auto self-center text-[10px] text-ash-dim">
                Solid vs dashed separates teammates
              </span>
            </div>

            <div className="overflow-x-auto">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="block h-auto w-full min-w-[600px] select-none"
                role="img"
                aria-label="Multi-driver cumulative points trajectory"
                onMouseLeave={() => setHoverIdx(null)}
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const rel = ((e.clientX - rect.left) / Math.max(1, rect.width)) * svgW;
                  const ratio = Math.min(1, Math.max(0, (rel - padL) / plotW));
                  setHoverIdx(Math.round(ratio * Math.max(0, totalRounds - 1)));
                }}
              >
                {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                  const y = padT + plotH - r * plotH;
                  return (
                    <g key={r}>
                      <line
                        x1={padL}
                        x2={svgW - padR}
                        y1={y}
                        y2={y}
                        stroke="rgba(243,239,230,0.06)"
                      />
                      <text x={4} y={y + 3} fill="#5d677e" fontSize={9.5} fontFamily="var(--font-mono)">
                        {Math.round(leaderMaxAll * r)}
                      </text>
                    </g>
                  );
                })}

                {lineSeries.map(({ standing, style }) => {
                  const pts = standing.pointsHistory
                    .map((v, idx) => `${xAt(idx).toFixed(1)},${yAt(v).toFixed(1)}`)
                    .join(' ');
                  const lastPts = standing.pointsHistory[standing.pointsHistory.length - 1] ?? standing.points;
                  return (
                    <g key={standing.driver.id}>
                      <polyline
                        points={pts}
                        fill="none"
                        stroke={style.color}
                        strokeWidth={2}
                        strokeDasharray={style.dashed ? '6 4' : undefined}
                        strokeLinejoin="round"
                      />
                      <circle
                        cx={xAt(standing.pointsHistory.length - 1)}
                        cy={yAt(lastPts)}
                        r={3.2}
                        fill={style.color}
                      />
                      <text
                        x={xAt(standing.pointsHistory.length - 1) + 8}
                        y={yAt(lastPts) + 3.5}
                        fill={style.color}
                        fontSize={10}
                        fontWeight={600}
                        fontFamily="var(--font-mono)"
                      >
                        {standing.driver.code} {formatPoints(lastPts)}
                      </text>
                    </g>
                  );
                })}

                {hoverIdx !== null ? (
                  <g>
                    <line
                      x1={xAt(hoverIdx)}
                      x2={xAt(hoverIdx)}
                      y1={padT}
                      y2={padT + plotH}
                      stroke="rgba(243,239,230,0.4)"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={xAt(hoverIdx)}
                      y={padT - 5}
                      textAnchor="middle"
                      fill="#f3efe6"
                      fontSize={9.5}
                      fontFamily="var(--font-mono)"
                    >
                      R{hoverIdx + 1}
                    </text>
                  </g>
                ) : null}

                <text x={padL} y={svgH - 8} fill="#5d677e" fontSize={9.5} fontFamily="var(--font-mono)">
                  R01
                </text>
                <text
                  x={svgW - padR - 22}
                  y={svgH - 8}
                  fill="#5d677e"
                  fontSize={9.5}
                  fontFamily="var(--font-mono)"
                >
                  R{String(totalRounds).padStart(2, '0')}
                </text>
              </svg>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
