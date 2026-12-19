import { motion, useReducedMotion } from 'motion/react';
import { AnimatedNumber } from '@/motion/Reveal';

/**
 * Hand-crafted 240° Motorsport Tachometer Arc Gauge.
 */
export function RadialGauge({
  value,
  max = 100,
  label,
  unit = '%',
  color = '#e6c37a',
  size = 128,
}: {
  value: number;
  max?: number;
  label: string;
  unit?: string;
  color?: string;
  size?: number;
}) {
  const reduce = useReducedMotion();
  const stroke = 6;
  const radius = (size - stroke * 2) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * (240 / 360);
  const ratio = Math.min(1, Math.max(0, value / Math.max(1, max)));
  const activeLength = arcLength * ratio;

  return (
    <div className="inline-flex flex-col items-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`${label}: ${value}${unit}`}>
          <g transform={`rotate(150 ${center} ${center})`}>
            <circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
              strokeWidth={stroke}
              strokeDasharray={`${arcLength} ${circumference}`}
              strokeLinecap="round"
            />
            <motion.circle
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={color}
              strokeWidth={stroke}
              strokeLinecap="round"
              initial={reduce ? { strokeDasharray: `${activeLength} ${circumference}` } : { strokeDasharray: `0 ${circumference}` }}
              animate={{ strokeDasharray: `${activeLength} ${circumference}` }}
              transition={{ duration: reduce ? 0 : 0.95, ease: [0.16, 1, 0.3, 1] }}
            />
          </g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-1">
          <span className="num text-[clamp(1.25rem,2vw,1.7rem)] font-medium leading-none text-chalk">
            <AnimatedNumber value={value} decimals={0} />
            <span className="ml-0.5 text-[0.58em] text-ash-dim">{unit}</span>
          </span>
          <span className="num mt-1.5 text-[9px] uppercase tracking-[0.18em] text-ash-dim">{label}</span>
        </div>
      </div>
    </div>
  );
}

/** Pirelli-style circular tyre compound badge. */
export function TyreBadge({ compound }: { compound: string }) {
  const upper = compound.trim().toUpperCase();
  const letter = upper[0] ?? 'U';
  const color =
    letter === 'S'
      ? '#ff2e24'
      : letter === 'M'
        ? '#f5c842'
        : letter === 'H'
          ? '#f2f0eb'
          : letter === 'I'
            ? '#00e0be'
            : '#3b82f6';

  return (
    <span
      className="num inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-semibold text-chalk"
      style={{ borderColor: color }}
      title={compound}
    >
      {letter}
    </span>
  );
}

/** Position change telemetry badge. */
export function DeltaChip({ delta }: { delta: number }) {
  if (delta === 0) {
    return <span className="num text-[11px] text-ash-dim">—</span>;
  }
  if (delta > 0) {
    return <span className="num text-[11px] text-cyan">▲ +{delta}</span>;
  }
  return <span className="num text-[11px] text-accent">▼ {delta}</span>;
}

/** Horizontal scrollable Grand Prix / item pill ribbon with shared-element layoutId transition. */
export function CircuitRibbon({
  items,
  selectedKey,
  onSelect,
  ariaLabel = 'Round selector',
}: {
  items: { key: string | number; code: string; label: string; badge?: string }[];
  selectedKey: string | number | null;
  onSelect: (key: string | number) => void;
  ariaLabel?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="scrollbar-hide flex items-center gap-1.5 overflow-x-auto pb-1"
    >
      {items.map((item) => {
        const active = item.key === selectedKey;
        return (
          <button
            key={item.key}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onSelect(item.key)}
            className={`relative shrink-0 rounded-[4px] border px-3.5 py-2 text-left transition-colors ${
              active
                ? 'border-chalk/80 text-ink'
                : 'border-line bg-ink-raised/90 text-ash hover:border-line-bright hover:text-chalk'
            }`}
          >
            {active ? (
              <motion.span
                layoutId={`ribbon-${ariaLabel}`}
                className="absolute inset-0 rounded-[3px] bg-chalk"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
              />
            ) : null}
            <div className="relative z-10 flex items-center gap-2">
              <span className={`num text-[10px] font-semibold tracking-[0.12em] ${active ? 'text-accent' : 'text-gold'}`}>
                {item.code}
              </span>
              {item.badge ? (
                <span className={`num text-[9px] uppercase ${active ? 'text-ink/70' : 'text-ash-dim'}`}>
                  {item.badge}
                </span>
              ) : null}
            </div>
            <p className="relative z-10 mt-0.5 max-w-[140px] truncate text-[12px] font-medium">{item.label}</p>
          </button>
        );
      })}
    </div>
  );
}
