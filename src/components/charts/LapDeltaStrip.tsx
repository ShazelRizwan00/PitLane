import { motion, useReducedMotion } from 'motion/react';
import type { Lap } from '@shared/schemas';
import { formatLapTime } from '@/lib/format';

/**
 * Lap-delta strip.
 *
 * Every lap the selected driver ran, drawn as a bar whose height is the gap to
 * their own best lap. Purple/accent marks the reference lap, shorter bars are
 * close, tall bars were traffic, an outlap or a mistake — the shape of a stint
 * in one glance. Deltas come from published lap times, never estimated.
 */
export function LapDeltaStrip({
  laps,
  color = '#ff2d1c',
  maxLaps = 44,
}: {
  laps: Lap[];
  color?: string;
  maxLaps?: number;
}) {
  const reduce = useReducedMotion();

  const timed = laps
    .filter((lap) => lap.duration !== null && !lap.isPitOutLap)
    .sort((a, b) => a.lapNumber - b.lapNumber)
    .slice(-maxLaps);

  if (timed.length < 2) {
    return (
      <div className="flex h-24 items-center justify-center">
        <span className="eyebrow">No completed laps for this driver</span>
      </div>
    );
  }

  const best = Math.min(...timed.map((lap) => lap.duration as number));
  const worst = Math.max(...timed.map((lap) => lap.duration as number));
  const span = Math.max(0.001, worst - best);

  return (
    <div>
      <div className="flex h-[86px] items-end gap-[2px]" role="img" aria-label={`Lap deltas over ${timed.length} laps, best ${formatLapTime(best)}`}>
        {timed.map((lap, index) => {
          const delta = (lap.duration as number) - best;
          const height = 10 + (delta / span) * 74;
          const isBest = delta <= 0.0005;
          return (
            <motion.span
              key={lap.lapNumber}
              className="flex-1 rounded-[1px]"
              style={{
                backgroundColor: isBest ? color : 'rgba(255,255,255,0.22)',
                height: `${Math.min(100, height)}%`,
                transformOrigin: 'bottom',
              }}
              initial={reduce ? false : { scaleY: 0, opacity: 0 }}
              whileInView={reduce ? undefined : { scaleY: 1, opacity: 1 }}
              viewport={{ once: true }}
              transition={{
                duration: 0.42,
                delay: Math.min(0.6, index * 0.012),
                ease: [0.16, 1, 0.3, 1],
              }}
              title={`Lap ${lap.lapNumber} · ${formatLapTime(lap.duration)}${isBest ? ' · best' : ` (+${delta.toFixed(3)})`}`}
            />
          );
        })}
      </div>

      <div className="num mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-[10px] uppercase tracking-[0.16em] text-ash-dim">
        <span>L{timed[0]?.lapNumber}</span>
        <span className="flex items-center gap-4">
          <span className="flex items-center gap-2">
            <span className="inline-block h-[2px] w-3" style={{ backgroundColor: color }} aria-hidden />
            Best {formatLapTime(best)}
          </span>
          <span className="flex items-center gap-2">
            <span className="inline-block h-[2px] w-3 bg-white/25" aria-hidden />
            Worst +{(worst - best).toFixed(3)}
          </span>
        </span>
        <span>L{timed[timed.length - 1]?.lapNumber}</span>
      </div>
    </div>
  );
}
