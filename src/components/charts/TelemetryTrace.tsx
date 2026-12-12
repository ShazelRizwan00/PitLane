import { motion, useReducedMotion } from 'motion/react';
import { useId } from 'react';
import type { TelemetryPoint } from '@shared/schemas';

/**
 * Speed trace with throttle and brake overlays.
 * Values are the raw downsampled samples; only the presentation is smoothed.
 */
export function TelemetryTrace({
  points,
  height = 220,
  color = '#ff2d1c',
}: {
  points: TelemetryPoint[];
  height?: number;
  color?: string;
}) {
  const gradientId = useId();
  const reduce = useReducedMotion();

  if (points.length < 2) {
    return (
      <div className="flex h-40 items-center justify-center">
        <span className="eyebrow">No telemetry samples for this session</span>
      </div>
    );
  }

  const width = 760;
  const padding = { top: 14, right: 8, bottom: 20, left: 30 };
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
    .map((point, index) => `${xAt(index).toFixed(1)},${(padding.top + plotHeight - (point.throttle / 100) * plotHeight * 0.42).toFixed(1)}`)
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

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full"
      role="img"
      aria-label={`Speed trace with throttle and brake, peak ${maxSpeed} km/h`}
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
            <line x1={padding.left} x2={width - padding.right} y1={y} y2={y} stroke="#1e1e25" strokeWidth={1} />
            <text x={2} y={y + 3} fill="#5d5d66" fontSize={8.5} fontFamily="var(--font-mono)">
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
          fill="#26e0c8"
          initial={reduce ? false : { opacity: 0 }}
          whileInView={reduce ? undefined : { opacity: 0.09 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.5 + index * 0.04 }}
          opacity={reduce ? 0.09 : undefined}
        />
      ))}

      <polyline points={throttle} fill="none" stroke="#ffffff" strokeOpacity={0.14} strokeWidth={1} />
      <polygon
        points={`${padding.left},${padding.top + plotHeight} ${line} ${width - padding.right},${padding.top + plotHeight}`}
        fill={`url(#${gradientId})`}
        opacity={reduce ? 1 : 0}
      />
      <motion.polyline
        points={line}
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
        strokeLinecap="round"
        initial={reduce ? false : { pathLength: 0, opacity: 0.4 }}
        whileInView={reduce ? undefined : { pathLength: 1, opacity: 1 }}
        viewport={{ once: true, margin: '-10% 0px' }}
        transition={{ duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
      />

      <text x={padding.left} y={height - 5} fill="#5d5d66" fontSize={8.5} fontFamily="var(--font-mono)">
        0.0s
      </text>
      <text x={width - padding.right - 30} y={height - 5} fill="#5d5d66" fontSize={8.5} fontFamily="var(--font-mono)">
        {duration.toFixed(1)}s
      </text>
    </svg>
  );
}
