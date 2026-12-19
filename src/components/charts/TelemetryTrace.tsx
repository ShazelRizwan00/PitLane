import { motion, useReducedMotion } from 'motion/react';
import { useId, useState } from 'react';
import type { TelemetryPoint } from '@shared/schemas';

/**
 * Interactive speed trace with throttle, brake, gear, and DRS overlays.
 * Scrubbing streams the active sample to `onSampleHover` so the 3D car rig
 * reacts in real time.
 */
export function TelemetryTrace({
  points,
  height = 220,
  color = '#00e0be',
  onSampleHover,
}: {
  points: TelemetryPoint[];
  height?: number;
  color?: string;
  onSampleHover?: (point: TelemetryPoint | null) => void;
}) {
  const gradientId = useId();
  const reduce = useReducedMotion();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (points.length < 2) {
    return (
      <div className="flex h-40 items-center justify-center">
        <span className="eyebrow">No telemetry samples for this session</span>
      </div>
    );
  }

  const width = 760;
  const padding = { top: 14, right: 8, bottom: 20, left: 32 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxSpeed = Math.max(...points.map((point) => point.speed), 1);
  const minSpeed = Math.min(...points.map((point) => point.speed));
  const span = maxSpeed - minSpeed || 1;
  const duration = points[points.length - 1]?.t ?? 1;

  const xAt = (index: number): number => padding.left + (index / (points.length - 1)) * plotWidth;
  const yAt = (speed: number): number =>
    padding.top + plotHeight - ((speed - minSpeed) / span) * plotHeight;

  const line = points.map((point, index) => `${xAt(index).toFixed(1)},${yAt(point.speed).toFixed(1)}`).join(' ');
  const throttle = points
    .map(
      (point, index) =>
        `${xAt(index).toFixed(1)},${(padding.top + plotHeight - (point.throttle / 100) * plotHeight * 0.42).toFixed(1)}`
    )
    .join(' ');

  const brakeSegments: { x: number; width: number }[] = [];
  let segmentStart: number | null = null;
  points.forEach((point, index) => {
    if (point.brake > 0 && segmentStart === null) segmentStart = index;
    if (point.brake === 0 && segmentStart !== null) {
      brakeSegments.push({ x: xAt(segmentStart), width: Math.max(1, xAt(index) - xAt(segmentStart)) });
      segmentStart = null;
    }
  });
  if (segmentStart !== null) {
    brakeSegments.push({ x: xAt(segmentStart), width: Math.max(1, xAt(points.length - 1) - xAt(segmentStart)) });
  }

  const handleMove = (clientX: number, rect: DOMRect) => {
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    const ratio = Math.min(1, Math.max(0, (relX - padding.left) / plotWidth));
    const idx = Math.round(ratio * (points.length - 1));
    setHoverIndex(idx);
    onSampleHover?.(points[idx] ?? null);
  };

  const handleLeave = () => {
    setHoverIndex(null);
    onSampleHover?.(null);
  };

  const activePoint = hoverIndex !== null ? points[hoverIndex] ?? null : null;

  return (
    <div className="space-y-3">
      {/* Live telemetry scrubber readout */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/70 pb-2.5">
        <span className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">
          {activePoint ? `Sample @ ${activePoint.t.toFixed(2)}s` : 'Hover or drag trace to inspect'}
        </span>
        {activePoint ? (
          <div className="num flex flex-wrap items-center gap-4 text-[11px]">
            <span className="text-chalk">{activePoint.speed} km/h</span>
            <span className="text-cyan">THR {activePoint.throttle}%</span>
            <span className={activePoint.brake > 0 ? 'text-accent' : 'text-ash-dim'}>
              {activePoint.brake > 0 ? 'BRK ON' : 'BRK OFF'}
            </span>
            <span className="text-gold">G{activePoint.gear}</span>
            <span className="text-ash">{activePoint.rpm.toLocaleString()} rpm</span>
            <span className={activePoint.drs >= 10 ? 'text-cyan' : 'text-ash-dim'}>
              {activePoint.drs >= 10 ? 'DRS OPEN' : 'DRS'}
            </span>
          </div>
        ) : (
          <div className="num flex items-center gap-4 text-[10px] uppercase tracking-[0.16em] text-ash-dim">
            <span>Peak {maxSpeed} km/h</span>
            <span>Span {duration.toFixed(1)}s</span>
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full cursor-crosshair touch-none select-none"
        role="img"
        aria-label={`Speed trace with throttle and brake, peak ${maxSpeed} km/h`}
        onPointerMove={(event) => handleMove(event.clientX, event.currentTarget.getBoundingClientRect())}
        onPointerLeave={handleLeave}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((ratio) => {
          const y = padding.top + plotHeight - ratio * plotHeight;
          return (
            <g key={ratio}>
              <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} stroke="#1c212d" strokeWidth={1} />
              <text x={2} y={y + 3} fill="#646b7b" fontSize={8.5} fontFamily="var(--font-mono)">
                {Math.round(minSpeed + span * ratio)}
              </text>
            </g>
          );
        })}

        {brakeSegments.map((segment, index) => (
          <motion.rect
            key={index}
            x={segment.x}
            y={padding.top}
            width={segment.width}
            height={plotHeight}
            fill="#ff2e24"
            initial={reduce ? false : { opacity: 0 }}
            whileInView={reduce ? undefined : { opacity: 0.1 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.35 + index * 0.03 }}
            opacity={reduce ? 0.1 : undefined}
          />
        ))}

        <polyline points={throttle} fill="none" stroke="#e6c37a" strokeOpacity={0.24} strokeWidth={1} />
        <polygon
          points={`${padding.left},${padding.top + plotHeight} ${line} ${width - padding.right},${padding.top + plotHeight}`}
          fill={`url(#${gradientId})`}
          opacity={reduce ? 1 : 0.8}
        />
        <motion.polyline
          points={line}
          fill="none"
          stroke={color}
          strokeWidth={1.9}
          strokeLinejoin="round"
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0, opacity: 0.4 }}
          whileInView={reduce ? undefined : { pathLength: 1, opacity: 1 }}
          viewport={{ once: true, margin: '-10% 0px' }}
          transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
        />

        {hoverIndex !== null && activePoint ? (
          <g>
            <line
              x1={xAt(hoverIndex)}
              x2={xAt(hoverIndex)}
              y1={padding.top}
              y2={padding.top + plotHeight}
              stroke="#e6c37a"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <circle
              cx={xAt(hoverIndex)}
              cy={yAt(activePoint.speed)}
              r={4.2}
              fill={activePoint.brake > 0 ? '#ff2e24' : '#00e0be'}
              stroke="#050608"
              strokeWidth={1.5}
            />
          </g>
        ) : null}

        <text x={padding.left} y={height - 5} fill="#646b7b" fontSize={8.5} fontFamily="var(--font-mono)">
          0.0s
        </text>
        <text x={width - padding.right - 30} y={height - 5} fill="#646b7b" fontSize={8.5} fontFamily="var(--font-mono)">
          {duration.toFixed(1)}s
        </text>
      </svg>
    </div>
  );
}
