import { motion, useReducedMotion } from 'motion/react';
import { useId } from 'react';

export interface Series {
  id: string;
  label: string;
  color: string;
  values: number[];
}

/**
 * Multi-series cumulative points chart.
 * Hand-drawn SVG so the grid, tick marks and stroke weights match the
 * showroom type system instead of a charting library's defaults.
 */
export function PointsChart({
  series,
  height = 260,
  showLegend = true,
}: {
  series: Series[];
  height?: number;
  showLegend?: boolean;
}) {
  const reduce = useReducedMotion();
  const gradientId = useId();
  const visible = series.filter((entry) => entry.values.length > 1);

  if (visible.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center">
        <span className="eyebrow">Not enough rounds completed</span>
      </div>
    );
  }

  const width = 720;
  const padding = { top: 12, right: 10, bottom: 22, left: 34 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(...visible.flatMap((entry) => entry.values)) || 1;
  const maxLength = Math.max(...visible.map((entry) => entry.values.length));

  const xAt = (index: number): number =>
    padding.left + (maxLength <= 1 ? 0 : (index / (maxLength - 1)) * plotWidth);
  const yAt = (value: number): number => padding.top + plotHeight - (value / maxValue) * plotHeight;

  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label={`Championship points by round for ${visible.map((entry) => entry.label).join(', ')}`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffffff" stopOpacity={0.06} />
            <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
          </linearGradient>
        </defs>

        {gridLines.map((ratio) => {
          const y = padding.top + plotHeight - ratio * plotHeight;
          return (
            <g key={ratio}>
              <line
                x1={padding.left}
                x2={width - padding.right}
                y1={y}
                y2={y}
                stroke="#1e1e25"
                strokeWidth={1}
                strokeDasharray={ratio === 0 ? undefined : '2 4'}
              />
              <text x={4} y={y + 3} fill="#5d5d66" fontSize={9} fontFamily="var(--font-mono)">
                {Math.round(maxValue * ratio)}
              </text>
            </g>
          );
        })}

        {visible.map((entry, seriesIndex) => {
          const points = entry.values.map((value, index) => `${xAt(index)},${yAt(value)}`).join(' ');
          const areaPoints = `${xAt(0)},${padding.top + plotHeight} ${points} ${xAt(entry.values.length - 1)},${padding.top + plotHeight}`;
          return (
            <g key={entry.id}>
              {seriesIndex === 0 ? <polygon points={areaPoints} fill={`url(#${gradientId})`} /> : null}
              <motion.polyline
                points={points}
                fill="none"
                stroke={entry.color}
                strokeWidth={seriesIndex === 0 ? 2 : 1.4}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={seriesIndex === 0 ? 1 : 0.85}
                initial={reduce ? undefined : { pathLength: 0 }}
                whileInView={reduce ? undefined : { pathLength: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1], delay: seriesIndex * 0.06 }}
              >
                <title>{`${entry.label}: ${entry.values[entry.values.length - 1] ?? 0} points`}</title>
              </motion.polyline>
              <circle cx={xAt(entry.values.length - 1)} cy={yAt(entry.values[entry.values.length - 1] ?? 0)} r={2.4} fill={entry.color} />
            </g>
          );
        })}

        <text x={padding.left} y={height - 6} fill="#5d5d66" fontSize={9} fontFamily="var(--font-mono)">
          R01
        </text>
        <text x={width - padding.right - 24} y={height - 6} fill="#5d5d66" fontSize={9} fontFamily="var(--font-mono)">
          R{String(maxLength).padStart(2, '0')}
        </text>
      </svg>

      {showLegend ? (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          {visible.map((entry) => (
            <span key={entry.id} className="inline-flex items-center gap-2 text-[11px] text-ash">
              <span className="inline-block h-[2px] w-4" style={{ backgroundColor: entry.color }} aria-hidden />
              {entry.label}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
