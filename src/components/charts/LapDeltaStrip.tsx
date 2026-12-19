import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import type { Lap } from '@shared/schemas';
import { formatLapTime } from '@/lib/format';

/**
 * Interactive lap-delta strip with hover lap readout.
 */
export function LapDeltaStrip({
  laps,
  color = '#00e0be',
  maxLaps = 44,
}: {
  laps: Lap[];
  color?: string;
  maxLaps?: number;
}) {
  const reduce = useReducedMotion();
  const [hoveredLap, setHoveredLap] = useState<Lap | null>(null);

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
      <div
        className="flex h-[88px] items-end gap-[2px]"
        role="img"
        aria-label={`Lap deltas over ${timed.length} laps, best ${formatLapTime(best)}`}
        onMouseLeave={() => setHoveredLap(null)}
      >
        {timed.map((lap, index) => {
          const delta = (lap.duration as number) - best;
          const height = 10 + (delta / span) * 74;
          const isBest = delta <= 0.0005;
          const isHovered = hoveredLap?.lapNumber === lap.lapNumber;
          return (
            <motion.span
              key={lap.lapNumber}
              onMouseEnter={() => setHoveredLap(lap)}
              className="flex-1 cursor-pointer rounded-[1px] transition-opacity"
              style={{
                backgroundColor: isHovered ? '#e6c37a' : isBest ? color : 'rgba(242,240,235,0.22)',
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
        {hoveredLap ? (
          <span className="text-gold">
            Lap {hoveredLap.lapNumber} · {formatLapTime(hoveredLap.duration)} (+
            {((hoveredLap.duration as number) - best).toFixed(3)}s)
          </span>
        ) : (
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
        )}
        <span>L{timed[timed.length - 1]?.lapNumber}</span>
      </div>
    </div>
  );
}
