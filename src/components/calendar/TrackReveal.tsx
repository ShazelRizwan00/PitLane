import { motion, useReducedMotion } from 'motion/react';
import { useId, useMemo } from 'react';
import { SEASON, useTrackOutline } from '@/api/hooks';

/**
 * Scene 3 — Track Reveal.
 * Draws the REAL OpenF1 /location GPS outline like a lap of light.
 * If OpenF1 has no published location data for this round, omits cleanly (returns null).
 */
export function TrackReveal({
  date,
  country,
  teamColor,
  roundKey,
}: {
  date: string | null;
  country?: string;
  teamColor: string;
  roundKey: number;
}) {
  const reduce = useReducedMotion();
  const glowId = useId();
  const outline = useTrackOutline(SEASON, date, country, Boolean(date));
  const points = outline.data?.points ?? [];

  const pathD = useMemo(() => {
    if (points.length < 20) return '';
    const first = points[0]!;
    const cmds = [`M ${first.x} ${first.y}`];
    for (let i = 1; i < points.length; i += 1) {
      const p = points[i]!;
      cmds.push(`L ${p.x} ${p.y}`);
    }
    cmds.push('Z');
    return cmds.join(' ');
  }, [points]);

  // Never invent or show fake placeholder track outlines.
  if (!pathD || points.length < 20) return null;

  const startPt = points[0]!;

  return (
    <div className="pointer-events-none select-none">
      <div className="relative h-[170px] w-[230px] sm:h-[210px] sm:w-[290px]">
        <svg viewBox="0 0 1000 1000" className="h-full w-full overflow-visible" role="img" aria-label={`Circuit outline from OpenF1 GPS trace`}>
          <defs>
            <filter id={glowId} x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="16" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Subtle base ghost trace */}
          <path
            d={pathD}
            fill="none"
            stroke="rgba(243,239,230,0.14)"
            strokeWidth={18}
            strokeLinejoin="round"
            strokeLinecap="round"
          />

          {/* Lap-of-light glowing draw */}
          <motion.path
            key={`glow-${roundKey}`}
            d={pathD}
            fill="none"
            stroke={teamColor}
            strokeWidth={22}
            strokeLinejoin="round"
            strokeLinecap="round"
            filter={`url(#${glowId})`}
            initial={reduce ? false : { pathLength: 0, opacity: 0.3 }}
            animate={{ pathLength: 1, opacity: 0.95 }}
            transition={{ duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
          />
          <motion.path
            key={`core-${roundKey}`}
            d={pathD}
            fill="none"
            stroke="#f3efe6"
            strokeWidth={8}
            strokeLinejoin="round"
            strokeLinecap="round"
            initial={reduce ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 0.9 }}
            transition={{ duration: 1.5, ease: [0.16, 1, 0.3, 1] }}
          />

          {/* Start/Finish marker */}
          <circle cx={startPt.x} cy={startPt.y} r={22} fill="#f3efe6" stroke="#04060E" strokeWidth={10} />
        </svg>
      </div>
      <p className="num mt-1 text-right text-[9.5px] uppercase tracking-[0.16em] text-ash-dim">
        OpenF1 GPS trace
        {outline.data?.lapNumber ? ` · Lap ${outline.data.lapNumber}` : ''}
      </p>
    </div>
  );
}
