import { useId, useMemo } from 'react';
import type { Lap, SessionDriver, SessionResultRow, TelemetryPoint } from '@shared/schemas';
import { SelectMenu, type SelectOption } from '@/components/ui/SelectMenu';
import { LoadingBlock, StateBlock } from '@/components/ui/kit';
import { formatLapTime } from '@/lib/format';
import { alignGhostLaps, formatSignedDelta } from './liveUtils';

/**
 * Scene 4 — Ghost Battle.
 * Overlays a second driver's per-lap telemetry on a common cumulative-distance axis
 * (integrated from real speed × dt) and shows where time is gained or lost.
 */
export function GhostBattleScene({
  primaryDriver,
  primaryLap,
  primaryPoints,
  ghostDriver,
  ghostLap,
  ghostPoints,
  ghostDrivers,
  results,
  ghostLapOptions,
  selectedGhostDriver,
  selectedGhostLapNumber,
  onSelectGhostDriver,
  onSelectGhostLap,
  isLoading,
  isError,
  progress,
  onScrub,
}: {
  primaryDriver: SessionDriver | undefined;
  primaryLap: Lap | null;
  primaryPoints: TelemetryPoint[];
  ghostDriver: SessionDriver | undefined;
  ghostLap: Lap | null;
  ghostPoints: TelemetryPoint[];
  ghostDrivers: SessionDriver[];
  results: SessionResultRow[];
  ghostLapOptions: SelectOption[];
  selectedGhostDriver: number | null;
  selectedGhostLapNumber: number | null;
  onSelectGhostDriver: (driverNumber: number) => void;
  onSelectGhostLap: (lapNumber: number) => void;
  isLoading: boolean;
  isError: boolean;
  progress: number;
  onScrub: (next: number) => void;
}) {
  const gradPos = useId();
  const gradNeg = useId();

  const aligned = useMemo(
    () => alignGhostLaps(primaryPoints, ghostPoints, 200),
    [primaryPoints, ghostPoints]
  );

  const driverOptions = useMemo<SelectOption[]>(
    () =>
      ghostDrivers
        .filter((d) => d.number !== primaryDriver?.number)
        .map((d) => ({
          value: String(d.number),
          label: `${d.code} · ${d.fullName}`,
          sublabel: d.teamName,
          color: d.teamColor,
          badge: `#${d.number}`,
        })),
    [ghostDrivers, primaryDriver]
  );

  const quickRivals = useMemo(() => {
    const posMap = new Map<number, number>();
    for (const r of results) {
      if (r.position !== null) posMap.set(r.driverNumber, r.position);
    }
    return ghostDrivers
      .filter((d) => d.number !== primaryDriver?.number)
      .sort((a, b) => (posMap.get(a.number) ?? 999) - (posMap.get(b.number) ?? 999) || a.number - b.number)
      .slice(0, 3);
  }, [ghostDrivers, primaryDriver, results]);

  const viewW = 1000;
  const padL = 44;
  const padR = 12;
  const plotW = viewW - padL - padR;
  const deltaH = 110;
  const speedH = 130;

  const maxAbsDelta = useMemo(() => {
    if (aligned.length === 0) return 0.5;
    return Math.max(0.25, ...aligned.map((s) => Math.abs(s.delta)));
  }, [aligned]);

  const speedRange = useMemo(() => {
    if (aligned.length === 0) return { min: 0, max: 340 };
    const vals = aligned.flatMap((s) => [s.primarySpeed, s.ghostSpeed]);
    return {
      min: Math.max(0, Math.floor((Math.min(...vals) - 10) / 20) * 20),
      max: Math.ceil((Math.max(...vals) + 10) / 20) * 20,
    };
  }, [aligned]);

  const xAt = (ratio: number): number => padL + ratio * plotW;
  const yDelta = (d: number): number =>
    deltaH / 2 + (d / maxAbsDelta) * (deltaH / 2 - 14); // positive (behind) goes down, negative (ahead) goes up
  const ySpeed = (spd: number): number => {
    const span = Math.max(1, speedRange.max - speedRange.min);
    return 10 + (speedH - 20) - ((spd - speedRange.min) / span) * (speedH - 20);
  };

  const activeIdx = Math.min(
    Math.max(0, Math.round(progress * Math.max(0, aligned.length - 1))),
    Math.max(0, aligned.length - 1)
  );
  const current = aligned[activeIdx] ?? null;

  const deltaLine = aligned
    .map((s) => `${xAt(s.distRatio).toFixed(1)},${yDelta(s.delta).toFixed(1)}`)
    .join(' ');
  const deltaArea =
    aligned.length >= 2
      ? `M ${padL},${deltaH / 2} L ${deltaLine.replaceAll(' ', ' L ')} L ${xAt(1).toFixed(1)},${deltaH / 2} Z`
      : '';

  const primaryColor = primaryDriver?.teamColor ?? '#29b6ff';
  const ghostColor =
    ghostDriver?.teamColor && ghostDriver.teamColor !== primaryColor
      ? ghostDriver.teamColor
      : '#f3efe6';

  const primarySpeedLine = aligned
    .map((s) => `${xAt(s.distRatio).toFixed(1)},${ySpeed(s.primarySpeed).toFixed(1)}`)
    .join(' ');
  const ghostSpeedLine = aligned
    .map((s) => `${xAt(s.distRatio).toFixed(1)},${ySpeed(s.ghostSpeed).toFixed(1)}`)
    .join(' ');

  const sectorDeltas = [
    {
      label: 'S1',
      delta:
        primaryLap?.sector1 != null && ghostLap?.sector1 != null
          ? primaryLap.sector1 - ghostLap.sector1
          : null,
    },
    {
      label: 'S2',
      delta:
        primaryLap?.sector2 != null && ghostLap?.sector2 != null
          ? primaryLap.sector2 - ghostLap.sector2
          : null,
    },
    {
      label: 'S3',
      delta:
        primaryLap?.sector3 != null && ghostLap?.sector3 != null
          ? primaryLap.sector3 - ghostLap.sector3
          : null,
    },
    {
      label: 'LAP',
      delta:
        primaryLap?.duration != null && ghostLap?.duration != null
          ? primaryLap.duration - ghostLap.duration
          : null,
    },
  ];

  const handleScrub = (clientX: number, rect: DOMRect) => {
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * viewW;
    onScrub(Math.min(1, Math.max(0, (relX - padL) / plotW)));
  };

  return (
    <section id="scene-ghost" aria-labelledby="scene-ghost-heading" className="border-b border-white/[0.08] py-14 sm:py-20">
      <div className="shell space-y-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              Ghost battle · Distance-aligned delta
            </p>
            <h2
              id="scene-ghost-heading"
              className="font-display mt-1 text-[clamp(1.85rem,3.6vw,2.9rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              {primaryDriver?.code ?? '—'} <span className="text-ash-dim">vs</span> {ghostDriver?.code ?? '—'}
            </h2>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            {quickRivals.length > 0 ? (
              <div className="flex items-center gap-1.5">
                {quickRivals.map((rival) => (
                  <button
                    key={rival.number}
                    type="button"
                    onClick={() => onSelectGhostDriver(rival.number)}
                    className={`num inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-2 text-[10.5px] transition-colors ${
                      selectedGhostDriver === rival.number
                        ? 'border-chalk bg-white/10 text-chalk'
                        : 'border-white/10 text-ash hover:border-white/30 hover:text-chalk'
                    }`}
                  >
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: rival.teamColor }}
                      aria-hidden
                    />
                    {rival.code}
                  </button>
                ))}
              </div>
            ) : null}

            <SelectMenu
              value={selectedGhostDriver ? String(selectedGhostDriver) : ''}
              options={driverOptions}
              onChange={(val) => onSelectGhostDriver(Number(val))}
              placeholder="Compare driver"
              searchable
              ariaLabel="Select comparison driver"
              className="w-full sm:w-[205px]"
            />

            <SelectMenu
              value={selectedGhostLapNumber ? String(selectedGhostLapNumber) : ''}
              options={ghostLapOptions}
              onChange={(val) => onSelectGhostLap(Number(val))}
              placeholder="Ghost lap"
              searchable
              ariaLabel="Select comparison lap"
              className="w-full sm:w-[165px]"
            />
          </div>
        </div>

        {/* Sector Delta Summary */}
        <div className="grid grid-cols-2 gap-px bg-white/10 sm:grid-cols-4">
          {sectorDeltas.map((entry) => {
            const ahead = entry.delta !== null && entry.delta < 0;
            const behind = entry.delta !== null && entry.delta > 0;
            return (
              <div key={entry.label} className="bg-[#04060E] px-4 py-3">
                <p className="num text-[9.5px] uppercase tracking-[0.18em] text-ash-dim">{entry.label} delta</p>
                <p
                  className="num mt-1 text-[1.25rem] font-semibold"
                  style={{ color: ahead ? primaryColor : behind ? ghostColor : '#949db0' }}
                >
                  {formatSignedDelta(entry.delta)}
                </p>
              </div>
            );
          })}
        </div>

        {isLoading ? (
          <LoadingBlock rows={4} />
        ) : isError ? (
          <StateBlock
            tone="error"
            title="Unable to load ghost telemetry"
            message="Pick another comparison driver or lap."
          />
        ) : aligned.length < 2 ? (
          <StateBlock
            title="Select two laps with telemetry samples"
            message="Both drivers need per-lap car data from OpenF1 to compute the distance-aligned delta."
          />
        ) : (
          <div className="space-y-3">
            {/* Live Readout */}
            <div className="num flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-2.5 text-[11px]">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-2 text-chalk">
                  <span className="inline-block h-[2px] w-4" style={{ backgroundColor: primaryColor }} />
                  {primaryDriver?.code} L{primaryLap?.lapNumber} ({formatLapTime(primaryLap?.duration)}) ·{' '}
                  {current ? `${Math.round(current.primarySpeed)} km/h` : '—'}
                </span>
                <span className="inline-flex items-center gap-2 text-ash">
                  <span
                    className="inline-block h-[2px] w-4 border-t border-dashed"
                    style={{ borderColor: ghostColor }}
                  />
                  {ghostDriver?.code} L{ghostLap?.lapNumber} ({formatLapTime(ghostLap?.duration)}) ·{' '}
                  {current ? `${Math.round(current.ghostSpeed)} km/h` : '—'}
                </span>
              </div>

              {current ? (
                <span
                  className="font-semibold"
                  style={{ color: current.delta <= 0 ? primaryColor : ghostColor }}
                >
                  {formatSignedDelta(current.delta)}{' '}
                  <span className="text-ash-dim font-normal">
                    ({current.delta <= 0 ? `${primaryDriver?.code} ahead` : `${ghostDriver?.code} ahead`})
                  </span>
                </span>
              ) : null}
            </div>

            <div
              className="touch-none cursor-crosshair select-none"
              onPointerMove={(e) => {
                if (e.buttons === 0 && e.pointerType === 'mouse') return;
                handleScrub(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onClick={(e) => handleScrub(e.clientX, e.currentTarget.getBoundingClientRect())}
            >
              {/* Delta Time Trace */}
              <svg viewBox={`0 0 ${viewW} ${deltaH}`} className="block h-auto w-full" aria-label="Time delta trace">
                <defs>
                  <linearGradient id={gradPos} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={primaryColor} stopOpacity={0.3} />
                    <stop offset="100%" stopColor={primaryColor} stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id={gradNeg} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={ghostColor} stopOpacity={0} />
                    <stop offset="100%" stopColor={ghostColor} stopOpacity={0.28} />
                  </linearGradient>
                </defs>
                <text x={0} y={16} fill="#5d677e" fontSize={9} fontFamily="var(--font-mono)">
                  −{maxAbsDelta.toFixed(1)}s
                </text>
                <text x={0} y={deltaH / 2 + 3} fill="#949db0" fontSize={9} fontFamily="var(--font-mono)">
                  0.0s
                </text>
                <text x={0} y={deltaH - 6} fill="#5d677e" fontSize={9} fontFamily="var(--font-mono)">
                  +{maxAbsDelta.toFixed(1)}s
                </text>

                <line
                  x1={padL}
                  x2={viewW - padR}
                  y1={deltaH / 2}
                  y2={deltaH / 2}
                  stroke="rgba(243,239,230,0.22)"
                  strokeDasharray="4 4"
                />

                {deltaArea ? (
                  <path d={deltaArea} fill={`url(#${gradPos})`} />
                ) : null}
                <polyline points={deltaLine} fill="none" stroke={primaryColor} strokeWidth={2} />

                <line
                  x1={xAt(progress)}
                  x2={xAt(progress)}
                  y1={0}
                  y2={deltaH}
                  stroke="#f3efe6"
                  strokeWidth={1.2}
                />
                {current ? (
                  <circle
                    cx={xAt(progress)}
                    cy={yDelta(current.delta)}
                    r={4}
                    fill={current.delta <= 0 ? primaryColor : ghostColor}
                    stroke="#04060e"
                    strokeWidth={1.5}
                  />
                ) : null}
              </svg>

              {/* Dual Speed Overlay */}
              <svg
                viewBox={`0 0 ${viewW} ${speedH}`}
                className="block h-auto w-full border-t border-white/[0.06]"
                aria-label="Ghost speed overlay"
              >
                <text x={0} y={16} fill="#5d677e" fontSize={9} fontFamily="var(--font-mono)">
                  {speedRange.max}
                </text>
                <text x={0} y={speedH - 8} fill="#5d677e" fontSize={9} fontFamily="var(--font-mono)">
                  {speedRange.min}
                </text>
                <polyline
                  points={ghostSpeedLine}
                  fill="none"
                  stroke={ghostColor}
                  strokeWidth={1.6}
                  strokeDasharray="5 4"
                  strokeOpacity={0.85}
                />
                <polyline
                  points={primarySpeedLine}
                  fill="none"
                  stroke={primaryColor}
                  strokeWidth={2}
                />
                <line
                  x1={xAt(progress)}
                  x2={xAt(progress)}
                  y1={0}
                  y2={speedH}
                  stroke="#f3efe6"
                  strokeWidth={1.2}
                />
              </svg>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
