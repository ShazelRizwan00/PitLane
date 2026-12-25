import { motion, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import type { DriverStanding } from '@shared/schemas';
import { formatPoints } from '@/lib/format';
import { SharedSparkline } from './SharedSparkline';

function TiltDriverCard({
  standing,
  maxPoints,
  onSelect,
}: {
  standing: DriverStanding;
  maxPoints: number;
  onSelect: () => void;
}) {
  const reduce = useReducedMotion();
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });
  const color = standing.constructor.color || '#29b6ff';

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (reduce || e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const py = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    setTilt({ rx: -py * 8, ry: px * 8 });
  };

  return (
    <motion.button
      layoutId={reduce ? undefined : `driver-card-${standing.driver.id}`}
      type="button"
      onClick={onSelect}
      onPointerMove={handleMove}
      onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
      style={{
        borderTopColor: color,
        transform: reduce
          ? undefined
          : `perspective(850px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
      }}
      className="group flex h-full w-full flex-col justify-between border border-white/10 border-t-2 bg-white/[0.025] p-5 text-left transition-[transform,border-color,background-color] duration-150 hover:border-white/25 hover:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-gold"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="num text-[12px] font-semibold text-ash-dim">
          P{String(standing.position).padStart(2, '0')}
        </span>
        <span
          className="num font-display text-[1.9rem] font-extrabold leading-none"
          style={{ color, fontStretch: '74%' }}
        >
          #{standing.driver.number ?? standing.position}
        </span>
      </div>

      <div className="mt-5 space-y-1">
        <p className="font-display text-[1.35rem] font-bold leading-tight text-chalk">
          {standing.driver.fullName}
        </p>
        <p className="text-[12px] text-ash">{standing.constructor.shortName}</p>
      </div>

      <div className="mt-5 flex items-end justify-between border-t border-white/[0.08] pt-3">
        <div className="num flex items-center gap-3 text-[11px] text-ash">
          <span>
            <strong className="text-chalk">{formatPoints(standing.points)}</strong> pts
          </span>
          <span>
            <strong className="text-chalk">{standing.wins}</strong>W
          </span>
          <span>
            <strong className="text-chalk">{standing.podiums}</strong>P
          </span>
        </div>
        <SharedSparkline
          values={standing.pointsHistory}
          maxPoints={maxPoints}
          color={color}
          width={68}
          height={22}
        />
      </div>
    </motion.button>
  );
}

/**
 * Scene 5 — Driver Grid.
 * 22+ interactive cards with subtle cursor tilt and fluid shared-element
 * expansion into the full Driver Profile overlay.
 */
export function DriverGridScene({
  standings,
  maxPoints,
  onSelectDriver,
}: {
  standings: DriverStanding[];
  maxPoints: number;
  onSelectDriver: (standing: DriverStanding) => void;
}) {
  return (
    <section
      id="scene-driver-grid"
      aria-labelledby="scene-driver-grid-heading"
      className="border-b border-white/10 bg-[#04060E] py-16 sm:py-24"
    >
      <div className="shell space-y-6">
        <div>
          <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
            The grid · Click any driver to expand profile
          </p>
          <h2
            id="scene-driver-grid-heading"
            className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
            style={{ fontStretch: '72%' }}
          >
            All {standings.length} drivers
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {standings.map((standing) => (
            <TiltDriverCard
              key={standing.driver.id}
              standing={standing}
              maxPoints={maxPoints}
              onSelect={() => onSelectDriver(standing)}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
