import { motion, useReducedMotion } from 'motion/react';
import { useId, useState } from 'react';

export interface Series {
  id: string;
  label: string;
  color: string;
  values: number[];
}

/**
 * Multi-series cumulative points chart with interactive round crosshair.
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
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const visible = series.filter((entry) => entry.values.length > 1);

  if (visible.length === 0) {
    return (
      <div className="flex h-40 items-center justify-center">
        <span className="eyebrow">Not enough rounds completed</span>
      </div>
    );
  }

  const width = 720;
  const padding = { top: 14, right: 12, bottom: 24, left: 36 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const maxValue = Math.max(...visible.flatMap((entry) => entry.values)) || 1;
  const maxLength = Math.max(...visible.map((entry) => entry.values.length));

  const xAt = (index: number): number =>
    padding.left + (maxLength <= 1 ? 0 : (index / (maxLength - 1)) * plotWidth);
  const yAt = (value: number): number => padding.top + plotHeight - (value / maxValue) * plotHeight;

  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  const handleMove = (clientX: number, rect: DOMRect) => {
    const relX = ((clientX - rect.left) / Math.max(1, rect.width)) * width;
    const ratio = Math.min(1, Math.max(0, (relX - padding.left) / plotWidth));
    setHoverIndex(Math.round(ratio * (maxLength - 1)));
  };

  const activeItems =
    hoverIndex !== null
      ? visible
          .map((entry) => ({
            id: entry.id,
            label: entry.label,
            color: entry.color,
            value: entry.values[hoverIndex] ?? null,
          }))
          .filter((item) => item.value !== null)
          .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
      : [];

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full touch-none select-none"
        role="img"
        aria-label={`Championship points by round for ${visible.map((entry) => entry.label).join(', ')}`}
        onPointerMove={(event) => handleMove(event.clientX, event.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHoverIndex(null)}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ff1e32" stopOpacity={0.14} />
            <stop offset="100%" stopColor="#ff1e32" stopOpacity={0} />
          </linearGradient>
          <filter id={`${gradientId}-glow`} x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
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
                stroke="#1c212d"
                strokeWidth={1}
                strokeDasharray={ratio === 0 ? undefined : '2 4'}
              />
              <text x={4} y={y + 3} fill="#646b7b" fontSize={9} fontFamily="var(--font-mono)">
                {Math.round(maxValue * ratio)}
              </text>
            </g>
          );
        })}

        {visible.map((entry, seriesIndex) => {
          const points = entry.values.map((value, index) => `${xAt(index)},${yAt(value)}`).join(' ');
          const areaPoints = `${xAt(0)},${padding.top + plotHeight} ${points} ${xAt(entry.values.length - 1)},${padding.top + plotHeight}`;
          const activeVal = hoverIndex !== null ? entry.values[hoverIndex] : undefined;
          return (
            <g key={entry.id}>
              {seriesIndex === 0 ? <polygon points={areaPoints} fill={`url(#${gradientId})`} /> : null}
              <motion.polyline
                points={points}
                fill="none"
                stroke={entry.color}
                strokeWidth={seriesIndex === 0 ? 2.2 : 1.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                filter={seriesIndex === 0 ? `url(#${gradientId}-glow)` : undefined}
                opacity={seriesIndex === 0 ? 1 : 0.85}
                initial={reduce ? undefined : { pathLength: 0 }}
                whileInView={reduce ? undefined : { pathLength: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 1.35, ease: [0.16, 1, 0.3, 1], delay: seriesIndex * 0.06 }}
              />
              <circle
                cx={xAt(entry.values.length - 1)}
                cy={yAt(entry.values[entry.values.length - 1] ?? 0)}
                r={2.5}
                fill={entry.color}
              />
              {hoverIndex !== null && activeVal !== undefined ? (
                <circle
                  cx={xAt(hoverIndex)}
                  cy={yAt(activeVal)}
                  r={4}
                  fill={entry.color}
                  stroke="#050608"
                  strokeWidth={1.5}
                />
              ) : null}
            </g>
          );
        })}

        {hoverIndex !== null ? (
          <line
            x1={xAt(hoverIndex)}
            x2={xAt(hoverIndex)}
            y1={padding.top}
            y2={padding.top + plotHeight}
            stroke="#e6c37a"
            strokeOpacity={0.55}
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        ) : null}

        <text x={padding.left} y={height - 6} fill="#646b7b" fontSize={9} fontFamily="var(--font-mono)">
          R01
        </text>
        <text x={width - padding.right - 24} y={height - 6} fill="#646b7b" fontSize={9} fontFamily="var(--font-mono)">
          R{String(maxLength).padStart(2, '0')}
        </text>
      </svg>

      {/* Interactive round tooltip */}
      {hoverIndex !== null && activeItems.length > 0 ? (
        <div className="panel-atelier pointer-events-none mt-3 flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
          <span className="num text-[10px] uppercase tracking-[0.2em] text-gold">
            Round {String(hoverIndex + 1).padStart(2, '0')}
          </span>
          <div className="flex flex-wrap items-center gap-4">
            {activeItems.map((item) => (
              <span key={item.id} className="num inline-flex items-center gap-1.5 text-[11px] text-chalk">
                <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                <span className="text-ash">{item.label}</span>
                <span>{item.value}</span>
              </span>
            ))}
          </div>
        </div>
      ) : null}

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
