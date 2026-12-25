import { Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import { useId, useMemo, useRef } from 'react';
import type { Lap, TelemetryPoint } from '@shared/schemas';
import { ActionButton, LoadingBlock, StateBlock } from '@/components/ui/kit';
import { formatLapTime } from '@/lib/format';

const SPEED_OPTIONS = [0.25, 0.5, 1] as const;

/**
 * Scene 3 — The Lap.
 * Shared-playhead playback controls with four aligned telemetry lanes
 * (Speed, Throttle, Brake, Gear) and exact S1/S2/S3 sector boundaries.
 */
export function LapTelemetryScene({
  activeLap,
  driverCode,
  teamColor,
  points,
  downsampledFrom,
  maxSpeed,
  averageSpeed,
  fullThrottlePercent,
  isLoading,
  isError,
  errorMessage,
  progress,
  playing,
  speedMultiplier,
  onTogglePlay,
  onReset,
  onStep,
  onSetSpeedMultiplier,
  onScrub,
  onRetry,
}: {
  activeLap: Lap | null;
  driverCode: string;
  teamColor: string;
  points: TelemetryPoint[];
  downsampledFrom: number;
  maxSpeed: number;
  averageSpeed: number;
  fullThrottlePercent: number;
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  progress: number;
  playing: boolean;
  speedMultiplier: number;
  onTogglePlay: () => void;
  onReset: () => void;
  onStep: (delta: number) => void;
  onSetSpeedMultiplier: (mult: number) => void;
  onScrub: (nextProgress: number) => void;
  onRetry: () => void;
}) {
  const gradId = useId();
  const isDraggingRef = useRef(false);

  const duration = useMemo(() => {
    if (points.length >= 2) {
      const last = points[points.length - 1]?.t ?? 0;
      if (last > 0) return last;
    }
    return activeLap?.duration ?? 0;
  }, [points, activeLap]);

  const sectorMarkers = useMemo(() => {
    if (!activeLap || duration <= 0) return [];
    const markers: { label: string; t: number; ratio: number }[] = [];
    if (activeLap.sector1 !== null && activeLap.sector1 > 0 && activeLap.sector1 < duration) {
      markers.push({
        label: `S1 ${activeLap.sector1.toFixed(3)}s`,
        t: activeLap.sector1,
        ratio: activeLap.sector1 / duration,
      });
    }
    if (
      activeLap.sector1 !== null &&
      activeLap.sector2 !== null &&
      activeLap.sector1 + activeLap.sector2 < duration
    ) {
      const t2 = activeLap.sector1 + activeLap.sector2;
      markers.push({
        label: `S2 ${activeLap.sector2.toFixed(3)}s`,
        t: t2,
        ratio: t2 / duration,
      });
    }
    return markers;
  }, [activeLap, duration]);

  const viewWidth = 1000;
  const padL = 44;
  const padR = 12;
  const plotW = viewWidth - padL - padR;

  const speedH = 170;
  const throttleH = 68;
  const brakeH = 56;
  const gearH = 68;

  const speedRange = useMemo(() => {
    if (points.length === 0) return { min: 0, max: 340 };
    const maxS = Math.max(...points.map((p) => p.speed), 100);
    const minS = Math.max(0, Math.min(...points.map((p) => p.speed)) - 10);
    return { min: Math.floor(minS / 20) * 20, max: Math.ceil((maxS + 10) / 20) * 20 };
  }, [points]);

  const speedTopPad = 26;
  const speedBottomPad = 10;
  const speedPlotH = speedH - speedTopPad - speedBottomPad;

  const xForTime = (t: number): number =>
    duration > 0 ? padL + Math.min(1, Math.max(0, t / duration)) * plotW : padL;

  const playheadTime = progress * duration;
  const playheadX = padL + progress * plotW;

  const activeIndex = useMemo(() => {
    if (points.length === 0) return 0;
    let best = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < points.length; i += 1) {
      const d = Math.abs((points[i]?.t ?? 0) - playheadTime);
      if (d < bestDiff) {
        bestDiff = d;
        best = i;
      }
    }
    return best;
  }, [points, playheadTime]);

  const activeSample = points[activeIndex] ?? null;

  const speedPointsAll = useMemo(() => {
    const span = Math.max(1, speedRange.max - speedRange.min);
    return points
      .map((p) => {
        const y = speedTopPad + speedPlotH - ((p.speed - speedRange.min) / span) * speedPlotH;
        return `${xForTime(p.t).toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [points, speedRange, duration]);

  const speedPointsActive = useMemo(() => {
    if (points.length < 2) return '';
    const span = Math.max(1, speedRange.max - speedRange.min);
    const slice = points.slice(0, Math.max(1, activeIndex + 1));
    return slice
      .map((p) => {
        const y = speedTopPad + speedPlotH - ((p.speed - speedRange.min) / span) * speedPlotH;
        return `${xForTime(p.t).toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [points, activeIndex, speedRange, duration]);

  const throttlePath = useMemo(() => {
    if (points.length < 2) return '';
    const baseY = throttleH - 8;
    const h = throttleH - 18;
    const coords = points.map((p) => {
      const pct = Math.min(100, Math.max(0, p.throttle)) / 100;
      return `${xForTime(p.t).toFixed(1)},${(baseY - pct * h).toFixed(1)}`;
    });
    return `M ${padL},${baseY} L ${coords.join(' L ')} L ${xForTime(points[points.length - 1]!.t).toFixed(1)},${baseY} Z`;
  }, [points, duration]);

  const brakeRects = useMemo(() => {
    const rects: { x: number; w: number; intensity: number }[] = [];
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i]!;
      const val = p.brake > 1 ? Math.min(100, p.brake) : p.brake > 0 ? 100 : 0;
      if (val <= 0) continue;
      const x1 = xForTime(p.t);
      const nextT = points[i + 1]?.t ?? duration;
      const x2 = xForTime(nextT);
      rects.push({ x: x1, w: Math.max(2, x2 - x1), intensity: val / 100 });
    }
    return rects;
  }, [points, duration]);

  const gearPath = useMemo(() => {
    if (points.length < 2) return '';
    const parts: string[] = [];
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i]!;
      const x = xForTime(p.t);
      const y = gearH - 10 - (Math.min(8, Math.max(0, p.gear)) / 8) * (gearH - 22);
      if (i === 0) {
        parts.push(`M ${x.toFixed(1)},${y.toFixed(1)}`);
      } else {
        const prevY =
          gearH - 10 - (Math.min(8, Math.max(0, points[i - 1]!.gear)) / 8) * (gearH - 22);
        parts.push(`L ${x.toFixed(1)},${prevY.toFixed(1)} L ${x.toFixed(1)},${y.toFixed(1)}`);
      }
    }
    return parts.join(' ');
  }, [points, duration]);

  const handlePointerScrub = (clientX: number, rect: DOMRect) => {
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * viewWidth;
    const next = Math.min(1, Math.max(0, (relX - padL) / plotW));
    onScrub(next);
  };

  const activeYSpeed = useMemo(() => {
    if (!activeSample) return 0;
    const span = Math.max(1, speedRange.max - speedRange.min);
    return speedTopPad + speedPlotH - ((activeSample.speed - speedRange.min) / span) * speedPlotH;
  }, [activeSample, speedRange]);

  return (
    <section id="scene-lap" aria-labelledby="scene-lap-heading" className="border-b border-white/[0.08] py-14 sm:py-20">
      <div className="shell space-y-6">
        {/* Heading + Stats strip */}
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              The lap · Per-lap raw samples
            </p>
            <h2
              id="scene-lap-heading"
              className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              {driverCode} · Lap {activeLap?.lapNumber ?? '—'}
              {activeLap?.duration ? (
                <span className="num ml-3 text-[0.52em] font-medium text-ash">
                  {formatLapTime(activeLap.duration)}
                </span>
              ) : null}
            </h2>
          </div>

          <div className="num flex flex-wrap items-center gap-x-6 gap-y-2 text-[11px] uppercase tracking-[0.12em] text-ash">
            <span>
              Samples <strong className="text-chalk">{points.length}</strong>
              {downsampledFrom > points.length ? ` (of ${downsampledFrom})` : ' raw'}
            </span>
            <span>
              Peak <strong className="text-chalk">{Math.round(maxSpeed)} km/h</strong>
            </span>
            <span>
              Avg <strong className="text-chalk">{Math.round(averageSpeed)} km/h</strong>
            </span>
            <span>
              Full thr <strong className="text-chalk">{fullThrottlePercent}%</strong>
            </span>
          </div>
        </div>

        {/* Transport & Scrubber Bar */}
        <div className="flex flex-col gap-3 border-y border-white/10 py-3.5 md:flex-row md:items-center md:gap-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={points.length < 2}
              aria-label={playing ? 'Pause lap replay' : 'Play lap replay'}
              className="inline-flex h-9 items-center gap-2 rounded-[3px] border border-white/15 bg-white/[0.06] px-3.5 text-[12px] font-medium text-chalk transition-colors hover:border-chalk disabled:opacity-40"
            >
              {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>

            <button
              type="button"
              onClick={() => onStep(-0.02)}
              disabled={points.length < 2}
              aria-label="Step back 2%"
              className="flex size-9 items-center justify-center rounded-[3px] border border-white/10 text-ash transition-colors hover:border-white/30 hover:text-chalk disabled:opacity-40"
            >
              <SkipBack className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onStep(0.02)}
              disabled={points.length < 2}
              aria-label="Step forward 2%"
              className="flex size-9 items-center justify-center rounded-[3px] border border-white/10 text-ash transition-colors hover:border-white/30 hover:text-chalk disabled:opacity-40"
            >
              <SkipForward className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={onReset}
              disabled={points.length < 2}
              aria-label="Reset playhead to start of lap"
              className="flex size-9 items-center justify-center rounded-[3px] border border-white/10 text-ash transition-colors hover:border-white/30 hover:text-chalk disabled:opacity-40"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>

          <div className="flex flex-1 items-center gap-3">
            <span className="num w-12 shrink-0 text-[11px] text-chalk">{playheadTime.toFixed(1)}s</span>
            <input
              type="range"
              min={0}
              max={1000}
              step={1}
              value={Math.round(progress * 1000)}
              onChange={(e) => onScrub(Number(e.target.value) / 1000)}
              disabled={points.length < 2}
              aria-label="Lap telemetry playhead scrubber"
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/12 accent-[#f3efe6]"
            />
            <span className="num w-12 shrink-0 text-right text-[11px] text-ash-dim">
              {duration.toFixed(1)}s
            </span>
          </div>

          <div className="flex items-center gap-1" role="group" aria-label="Playback speed">
            {SPEED_OPTIONS.map((mult) => (
              <button
                key={mult}
                type="button"
                onClick={() => onSetSpeedMultiplier(mult)}
                className={`num rounded-[3px] border px-2.5 py-1.5 text-[10.5px] transition-colors ${
                  speedMultiplier === mult
                    ? 'border-chalk bg-chalk text-[#04060E] font-semibold'
                    : 'border-white/10 text-ash hover:border-white/30 hover:text-chalk'
                }`}
              >
                {mult}×
              </button>
            ))}
          </div>
        </div>

        {/* Aligned Multi-Lane Charts */}
        {isLoading ? (
          <LoadingBlock rows={6} />
        ) : isError ? (
          <StateBlock
            tone="error"
            title="Unable to load per-lap telemetry"
            message={errorMessage ?? 'OpenF1 did not return car data for this lap.'}
            action={<ActionButton onClick={onRetry}>Retry</ActionButton>}
          />
        ) : points.length < 2 ? (
          <StateBlock
            title="No telemetry samples published for this lap"
            message="OpenF1 may be missing a start timestamp or car data for this lap. Pick another lap from Race Pace below."
          />
        ) : (
          <div className="space-y-1.5 select-none">
            <div className="flex items-center justify-between text-[10px] text-ash-dim">
              <span className="num uppercase tracking-[0.14em]">
                Drag across any lane to scrub · Space play/pause · ←/→ step
              </span>
              {activeLap?.sector1 !== null && activeLap?.sector2 !== null && activeLap?.sector3 !== null ? (
                <div className="num hidden items-center gap-4 sm:flex">
                  <span>S1 {activeLap?.sector1.toFixed(3)}s</span>
                  <span>S2 {activeLap?.sector2.toFixed(3)}s</span>
                  <span>S3 {activeLap?.sector3.toFixed(3)}s</span>
                </div>
              ) : null}
            </div>

            <div
              className="touch-none cursor-crosshair"
              onPointerDown={(e) => {
                isDraggingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                handlePointerScrub(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onPointerMove={(e) => {
                if (!isDraggingRef.current && e.buttons === 0) return;
                handlePointerScrub(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onPointerUp={() => {
                isDraggingRef.current = false;
              }}
              onPointerCancel={() => {
                isDraggingRef.current = false;
              }}
            >
              {/* Lane 1: Speed */}
              <svg viewBox={`0 0 ${viewWidth} ${speedH}`} className="block h-auto w-full" aria-label="Speed trace">
                <defs>
                  <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={teamColor} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={teamColor} stopOpacity={0} />
                  </linearGradient>
                  <clipPath id={`${gradId}-clip`}>
                    <rect x={padL} y={0} width={Math.max(0, playheadX - padL)} height={speedH} />
                  </clipPath>
                </defs>

                <text x={0} y={10} fill="#5d677e" fontSize={9.5} fontFamily="var(--font-mono)">
                  KM/H
                </text>

                {[0, 0.5, 1].map((r) => {
                  const y = speedTopPad + speedPlotH - r * speedPlotH;
                  return (
                    <g key={r}>
                      <line x1={padL} x2={viewWidth - padR} y1={y} y2={y} stroke="rgba(243,239,230,0.06)" />
                      <text x={0} y={y + 3} fill="#5d677e" fontSize={9} fontFamily="var(--font-mono)">
                        {Math.round(speedRange.min + r * (speedRange.max - speedRange.min))}
                      </text>
                    </g>
                  );
                })}

                {sectorMarkers.map((m) => (
                  <g key={m.label}>
                    <line
                      x1={xForTime(m.t)}
                      x2={xForTime(m.t)}
                      y1={0}
                      y2={speedH}
                      stroke="rgba(243,239,230,0.22)"
                      strokeDasharray="3 4"
                    />
                    <text
                      x={xForTime(m.t) + 4}
                      y={11}
                      fill="#949db0"
                      fontSize={9}
                      fontFamily="var(--font-mono)"
                    >
                      {m.label}
                    </text>
                  </g>
                ))}

                {/* Full ghost guide */}
                <polyline
                  points={speedPointsAll}
                  fill="none"
                  stroke="rgba(243,239,230,0.18)"
                  strokeWidth={1.35}
                />

                {/* Filled + drawn active trace up to playhead */}
                <polygon
                  points={`${padL},${speedH - 10} ${speedPointsAll} ${xForTime(points[points.length - 1]!.t).toFixed(1)},${speedH - 10}`}
                  fill={`url(#${gradId})`}
                  clipPath={`url(#${gradId}-clip)`}
                />
                {speedPointsActive ? (
                  <polyline
                    points={speedPointsActive}
                    fill="none"
                    stroke={teamColor}
                    strokeWidth={2.4}
                    strokeLinejoin="round"
                  />
                ) : null}

                {/* Playhead */}
                <line x1={playheadX} x2={playheadX} y1={0} y2={speedH} stroke="#f3efe6" strokeWidth={1.2} />
                {activeSample ? (
                  <circle
                    cx={playheadX}
                    cy={activeYSpeed}
                    r={4.5}
                    fill={activeSample.brake > 0 ? '#ff1e32' : teamColor}
                    stroke="#04060e"
                    strokeWidth={1.8}
                  />
                ) : null}
              </svg>

              {/* Lane 2: Throttle */}
              <svg viewBox={`0 0 ${viewWidth} ${throttleH}`} className="block h-auto w-full border-t border-white/[0.06]" aria-label="Throttle trace">
                <text x={0} y={18} fill="#5d677e" fontSize={9.5} fontFamily="var(--font-mono)">
                  THR
                </text>
                <text x={0} y={throttleH - 8} fill="#5d677e" fontSize={8.5} fontFamily="var(--font-mono)">
                  0
                </text>
                <text x={0} y={30} fill="#5d677e" fontSize={8.5} fontFamily="var(--font-mono)">
                  100
                </text>
                {sectorMarkers.map((m) => (
                  <line
                    key={m.label}
                    x1={xForTime(m.t)}
                    x2={xForTime(m.t)}
                    y1={0}
                    y2={throttleH}
                    stroke="rgba(243,239,230,0.16)"
                    strokeDasharray="3 4"
                  />
                ))}
                <path d={throttlePath} fill={teamColor} fillOpacity={0.28} stroke={teamColor} strokeWidth={1} />
                <line x1={playheadX} x2={playheadX} y1={0} y2={throttleH} stroke="#f3efe6" strokeWidth={1.2} />
              </svg>

              {/* Lane 3: Brake */}
              <svg viewBox={`0 0 ${viewWidth} ${brakeH}`} className="block h-auto w-full border-t border-white/[0.06]" aria-label="Brake trace">
                <text x={0} y={18} fill="#5d677e" fontSize={9.5} fontFamily="var(--font-mono)">
                  BRK
                </text>
                {sectorMarkers.map((m) => (
                  <line
                    key={m.label}
                    x1={xForTime(m.t)}
                    x2={xForTime(m.t)}
                    y1={0}
                    y2={brakeH}
                    stroke="rgba(243,239,230,0.16)"
                    strokeDasharray="3 4"
                  />
                ))}
                {brakeRects.map((rect, idx) => (
                  <rect
                    key={idx}
                    x={rect.x}
                    y={brakeH - 8 - rect.intensity * (brakeH - 18)}
                    width={rect.w}
                    height={rect.intensity * (brakeH - 18)}
                    fill="#ff1e32"
                    fillOpacity={0.78}
                  />
                ))}
                <line x1={playheadX} x2={playheadX} y1={0} y2={brakeH} stroke="#f3efe6" strokeWidth={1.2} />
              </svg>

              {/* Lane 4: Gear */}
              <svg viewBox={`0 0 ${viewWidth} ${gearH}`} className="block h-auto w-full border-t border-white/[0.06]" aria-label="Gear trace">
                <text x={0} y={18} fill="#5d677e" fontSize={9.5} fontFamily="var(--font-mono)">
                  GEAR
                </text>
                <text x={0} y={gearH - 9} fill="#5d677e" fontSize={8.5} fontFamily="var(--font-mono)">
                  1
                </text>
                <text x={0} y={30} fill="#5d677e" fontSize={8.5} fontFamily="var(--font-mono)">
                  8
                </text>
                {sectorMarkers.map((m) => (
                  <line
                    key={m.label}
                    x1={xForTime(m.t)}
                    x2={xForTime(m.t)}
                    y1={0}
                    y2={gearH}
                    stroke="rgba(243,239,230,0.16)"
                    strokeDasharray="3 4"
                  />
                ))}
                <path d={gearPath} fill="none" stroke="#ffd000" strokeWidth={1.7} strokeOpacity={0.9} />
                <line x1={playheadX} x2={playheadX} y1={0} y2={gearH} stroke="#f3efe6" strokeWidth={1.2} />
              </svg>

              {/* Shared X-Axis */}
              <div className="num flex items-center justify-between border-t border-white/10 pt-2 text-[10px] text-ash-dim">
                <span className="pl-[44px]">0.0s · Start</span>
                <span>{sectorMarkers[0] ? `S1 · ${sectorMarkers[0].t.toFixed(1)}s` : ''}</span>
                <span>{sectorMarkers[1] ? `S2 · ${sectorMarkers[1].t.toFixed(1)}s` : ''}</span>
                <span>{duration.toFixed(1)}s · Finish</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
