import { motion, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';

/* -------------------------------------------------------------------------- */
/* Surfaces                                                                   */
/* -------------------------------------------------------------------------- */

export function Panel({
  children,
  className = '',
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={`panel ${className}`}>
      {children}
    </section>
  );
}

export function PanelHead({
  index,
  title,
  meta,
  action,
}: {
  index?: string;
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
      <div className="flex items-baseline gap-3">
        {index ? <span className="eyebrow text-ash-dim">{index}</span> : null}
        <h2 className="display-sm text-chalk">{title}</h2>
      </div>
      <div className="flex items-center gap-4">
        {meta ? <span className="num text-[11px] tracking-wide text-ash">{meta}</span> : null}
        {action}
      </div>
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/* Data display                                                               */
/* -------------------------------------------------------------------------- */

export function Metric({
  label,
  value,
  unit,
  hint,
  accent,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  hint?: ReactNode;
  accent?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="eyebrow">{label}</span>
      <div className="flex items-baseline gap-1.5">
        <span className="num text-[clamp(1.55rem,2.6vw,2.4rem)] font-medium leading-none text-chalk" style={accent ? { color: accent } : undefined}>
          {value}
        </span>
        {unit ? <span className="num text-[11px] uppercase tracking-widest text-ash-dim">{unit}</span> : null}
      </div>
      {hint ? <span className="text-[12px] leading-snug text-ash">{hint}</span> : null}
    </div>
  );
}

export function Tag({
  children,
  color,
  tone = 'default',
}: {
  children: ReactNode;
  color?: string;
  tone?: 'default' | 'live' | 'muted';
}) {
  const base = 'num inline-flex items-center gap-1.5 border px-2 py-[3px] text-[10px] uppercase tracking-[0.18em]';
  if (tone === 'live') {
    return (
      <span className={`${base} border-accent/40 bg-accent/10 text-accent`}>
        <span className="inline-block size-1.5 rounded-full bg-accent" />
        {children}
      </span>
    );
  }
  if (tone === 'muted') {
    return <span className={`${base} border-line text-ash-dim`}>{children}</span>;
  }
  return (
    <span
      className={`${base} border-line text-ash`}
      style={color ? { color, borderColor: `${color}55` } : undefined}
    >
      {children}
    </span>
  );
}

export function TeamChip({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-[12px] text-ash">
      <span className="inline-block h-[10px] w-[3px]" style={{ backgroundColor: color }} aria-hidden />
      {label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Sparkline                                                                  */
/* -------------------------------------------------------------------------- */

export function Sparkline({
  values,
  color = '#ff2d1c',
  width = 120,
  height = 32,
  fill = true,
}: {
  values: number[];
  color?: string;
  width?: number;
  height?: number;
  fill?: boolean;
}) {
  const gradientId = `spark-${color.replace('#', '')}-${values.length}`;
  if (values.length < 2) {
    return (
      <svg width={width} height={height} aria-hidden>
        <line x1={0} y1={height - 1} x2={width} y2={height - 1} stroke="#2c2c36" strokeWidth={1} />
      </svg>
    );
  }

  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const points = values.map((value, index) => {
    const x = index * step;
    const y = height - 2 - ((value - min) / span) * (height - 5);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.35} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      {fill ? (
        <polygon points={`0,${height} ${points.join(' ')} ${width},${height}`} fill={`url(#${gradientId})`} />
      ) : null}
      <polyline
        points={points.join(' ')}
        fill="none"
        stroke={color}
        strokeWidth={1.4}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle
        cx={width}
        cy={height - 2 - ((values[values.length - 1]! - min) / span) * (height - 5)}
        r={2}
        fill={color}
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/* Bars                                                                       */
/* -------------------------------------------------------------------------- */

export function BarMeter({
  value,
  max,
  color,
  height = 4,
  delay = 0,
}: {
  value: number;
  max: number;
  color: string;
  height?: number;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className="w-full bg-line/60" style={{ height }}>
      <motion.div
        style={{ backgroundColor: color, height }}
        initial={reduce ? false : { width: 0 }}
        whileInView={reduce ? undefined : { width: `${ratio * 100}%` }}
        animate={reduce ? { width: `${ratio * 100}%` } : undefined}
        viewport={{ once: true }}
        transition={{ duration: 0.9, delay, ease: [0.16, 1, 0.3, 1] }}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Controls                                                                   */
/* -------------------------------------------------------------------------- */

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="flex items-center gap-1 border border-line p-1">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            role="tab"
            aria-selected={selected}
            type="button"
            onClick={() => onChange(option.value)}
            className={`relative px-3 py-1.5 text-[11px] uppercase tracking-[0.16em] transition-colors ${
              selected ? 'text-ink' : 'text-ash hover:text-chalk'
            }`}
          >
            {selected ? (
              <motion.span
                layoutId={`segmented-${ariaLabel}`}
                className="absolute inset-0 bg-chalk"
                transition={{ type: 'spring', stiffness: 480, damping: 36 }}
              />
            ) : null}
            <span className="relative z-10">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* States                                                                     */
/* -------------------------------------------------------------------------- */

export function LoadingBlock({ rows = 4, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div className="space-y-3 p-5" role="status" aria-live="polite">
      <span className="eyebrow animate-pulse">{label}</span>
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="h-9 animate-pulse border border-line/60 bg-white/[0.02]"
          style={{ animationDelay: `${index * 90}ms` }}
        />
      ))}
    </div>
  );
}

export function StateBlock({
  title,
  message,
  action,
  tone = 'neutral',
}: {
  title: string;
  message: string;
  action?: ReactNode;
  tone?: 'neutral' | 'error';
}) {
  return (
    <div className="flex flex-col items-start gap-3 p-6">
      <span className={`eyebrow ${tone === 'error' ? 'text-accent' : ''}`}>{title}</span>
      <p className="max-w-xl text-[13px] leading-relaxed text-ash">{message}</p>
      {action}
    </div>
  );
}

export function ActionButton({
  children,
  onClick,
  variant = 'ghost',
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'solid' | 'ghost';
  type?: 'button' | 'submit';
}) {
  const styles =
    variant === 'solid'
      ? 'bg-accent text-white hover:bg-accent-deep'
      : 'border border-line text-ash hover:border-line-bright hover:text-chalk';
  return (
    <button
      type={type}
      onClick={onClick}
      className={`num inline-flex items-center gap-2 px-4 py-2 text-[11px] uppercase tracking-[0.2em] transition-colors ${styles}`}
    >
      {children}
    </button>
  );
}
