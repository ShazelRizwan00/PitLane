import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeftRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DriverStanding } from '@shared/schemas';
import { SelectMenu, type SelectOption } from '@/components/ui/SelectMenu';
import { formatPoints } from '@/lib/format';

/**
 * Scene 4 — Head to Head.
 * Fight-poster split entrance, morphing swap, opposing stat bars pushing
 * against a center spine, and dual trajectory chart (teammates auto-dashed).
 */
export function HeadToHeadScene({
  standings,
  initialDriverId,
}: {
  standings: DriverStanding[];
  initialDriverId: string | null;
}) {
  const reduce = useReducedMotion();
  const [driverAId, setDriverAId] = useState<string>(
    () =>
      (initialDriverId && standings.some((s) => s.driver.id === initialDriverId)
        ? initialDriverId
        : standings[0]?.driver.id) ?? ''
  );
  const [driverBId, setDriverBId] = useState<string>(
    () =>
      standings.find((s) => s.driver.id !== driverAId)?.driver.id ??
      standings[1]?.driver.id ??
      ''
  );

  const driverA = standings.find((s) => s.driver.id === driverAId) ?? standings[0];
  const driverB = standings.find((s) => s.driver.id === driverBId) ?? standings[1] ?? standings[0];

  const options = useMemo<SelectOption[]>(
    () =>
      standings.map((s) => ({
        value: s.driver.id,
        label: s.driver.fullName,
        sublabel: s.constructor.shortName,
        color: s.constructor.color,
        badge: `#${s.driver.number ?? s.position}`,
      })),
    [standings]
  );

  if (!driverA || !driverB) return null;

  const sameTeam = driverA.constructor.id === driverB.constructor.id;
  const colorA = driverA.constructor.color || '#27F4D2';
  const colorB = driverB.constructor.color || '#3671C6';

  const stats = [
    {
      label: 'Points',
      a: driverA.points,
      b: driverB.points,
      aText: formatPoints(driverA.points),
      bText: formatPoints(driverB.points),
    },
    {
      label: 'Wins',
      a: driverA.wins,
      b: driverB.wins,
      aText: String(driverA.wins),
      bText: String(driverB.wins),
    },
    {
      label: 'Podiums',
      a: driverA.podiums,
      b: driverB.podiums,
      aText: String(driverA.podiums),
      bText: String(driverB.podiums),
    },
  ];

  // Shared trajectory SVG
  const totalRounds = Math.max(driverA.pointsHistory.length, driverB.pointsHistory.length, 2);
  const maxPts = Math.max(1, driverA.points, driverB.points);
  const w = 880;
  const h = 150;
  const padL = 36;
  const padR = 72;
  const padT = 16;
  const padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const xAt = (i: number) => padL + (i / Math.max(1, totalRounds - 1)) * plotW;
  const yAt = (v: number) => padT + plotH - (Math.max(0, v) / maxPts) * plotH;

  const lineA = driverA.pointsHistory
    .map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)
    .join(' ');
  const lineB = driverB.pointsHistory
    .map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`)
    .join(' ');

  const handleSwap = () => {
    setDriverAId(driverB.driver.id);
    setDriverBId(driverA.driver.id);
  };

  return (
    <section
      id="scene-h2h"
      aria-labelledby="scene-h2h-heading"
      className="relative overflow-hidden border-b border-white/10 bg-[#04060E] py-16 sm:py-24"
    >
      {/* Opposing Team-Colour Corner Floods */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 50% 60% at 0% 30%, ${colorA}24, transparent 60%), radial-gradient(ellipse 50% 60% at 100% 30%, ${colorB}24, transparent 60%)`,
        }}
        aria-hidden
      />

      <div className="shell relative z-10 space-y-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              Season comparison
            </p>
            <h2
              id="scene-h2h-heading"
              className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              Head to head
            </h2>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SelectMenu
              value={driverA.driver.id}
              options={options}
              onChange={setDriverAId}
              placeholder="Driver A"
              searchable
              ariaLabel="Select first driver"
              className="w-full sm:w-[205px]"
            />
            <button
              type="button"
              onClick={handleSwap}
              aria-label="Swap drivers"
              className="inline-flex h-10 items-center justify-center rounded-[4px] border border-white/15 bg-white/[0.04] px-3 text-ash transition-colors hover:border-chalk hover:text-chalk"
            >
              <ArrowLeftRight className="size-4" />
            </button>
            <SelectMenu
              value={driverB.driver.id}
              options={options}
              onChange={setDriverBId}
              placeholder="Driver B"
              searchable
              ariaLabel="Select second driver"
              className="w-full sm:w-[205px]"
            />
          </div>
        </div>

        {/* Fight-Poster Split Headers */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-4 border-b border-white/12 pb-6">
          <motion.div
            key={`a-${driverA.driver.id}`}
            initial={reduce ? false : { opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            className="space-y-1"
          >
            <span className="num font-display text-[clamp(2rem,5vw,3.8rem)] font-extrabold leading-none" style={{ color: colorA, fontStretch: '72%' }}>
              #{driverA.driver.number ?? driverA.position}
            </span>
            <p className="font-display text-[clamp(1.2rem,3vw,2.4rem)] font-extrabold uppercase leading-none text-chalk" style={{ fontStretch: '74%' }}>
              {driverA.driver.familyName}
            </p>
            <p className="num text-[11px] text-ash">{driverA.constructor.shortName} · P{driverA.position}</p>
          </motion.div>

          <span className="num pb-2 text-[11px] uppercase tracking-[0.26em] text-ash-dim">VS</span>

          <motion.div
            key={`b-${driverB.driver.id}`}
            initial={reduce ? false : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            className="space-y-1 text-right"
          >
            <span className="num font-display text-[clamp(2rem,5vw,3.8rem)] font-extrabold leading-none" style={{ color: colorB, fontStretch: '72%' }}>
              #{driverB.driver.number ?? driverB.position}
            </span>
            <p className="font-display text-[clamp(1.2rem,3vw,2.4rem)] font-extrabold uppercase leading-none text-chalk" style={{ fontStretch: '74%' }}>
              {driverB.driver.familyName}
            </p>
            <p className="num text-[11px] text-ash">{driverB.constructor.shortName} · P{driverB.position}</p>
          </motion.div>
        </div>

        {/* Opposing Stat Tug-of-War Bars */}
        <div className="space-y-5">
          {stats.map((row) => {
            const sum = Math.max(1, row.a + row.b);
            const pctA = (row.a / sum) * 100;
            const pctB = (row.b / sum) * 100;
            return (
              <div key={row.label} className="space-y-1.5">
                <div className="num flex items-baseline justify-between text-[13px]">
                  <span className="font-bold text-chalk">{row.aText}</span>
                  <span className="text-[10px] uppercase tracking-[0.18em] text-ash-dim">{row.label}</span>
                  <span className="font-bold text-chalk">{row.bText}</span>
                </div>
                <div className="grid h-2.5 grid-cols-2 gap-1">
                  <div className="flex justify-end overflow-hidden rounded-l-[2px] bg-white/[0.06]">
                    <motion.div
                      animate={{ width: `${pctA}%` }}
                      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 220, damping: 26 }}
                      className="h-full"
                      style={{ backgroundColor: colorA }}
                    />
                  </div>
                  <div className="flex justify-start overflow-hidden rounded-r-[2px] bg-white/[0.06]">
                    <motion.div
                      animate={{ width: `${pctB}%` }}
                      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 220, damping: 26 }}
                      className="h-full"
                      style={{ backgroundColor: colorB, opacity: sameTeam ? 0.65 : 1 }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dual Trajectory SVG */}
        <div className="overflow-x-auto border-t border-white/10 pt-5">
          <div className="num mb-2 flex items-center justify-between text-[10px] uppercase tracking-[0.16em] text-ash-dim">
            <span>Points trajectory (sprint points included)</span>
            {sameTeam ? <span>Dashed line = {driverB.driver.code} (teammate)</span> : null}
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} className="block h-auto w-full min-w-[540px]">
            {[0, 0.5, 1].map((r) => {
              const y = padT + plotH - r * plotH;
              return (
                <g key={r}>
                  <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="rgba(243,239,230,0.06)" />
                  <text x={2} y={y + 3} fill="#5d677e" fontSize={9} fontFamily="var(--font-mono)">
                    {Math.round(maxPts * r)}
                  </text>
                </g>
              );
            })}
            <polyline points={lineA} fill="none" stroke={colorA} strokeWidth={2.2} strokeLinejoin="round" />
            <polyline
              points={lineB}
              fill="none"
              stroke={colorB}
              strokeWidth={2.2}
              strokeDasharray={sameTeam ? '6 4' : undefined}
              strokeLinejoin="round"
            />
            <text x={xAt(driverA.pointsHistory.length - 1) + 6} y={yAt(driverA.points) + 3} fill={colorA} fontSize={10} fontWeight={600} fontFamily="var(--font-mono)">
              {driverA.driver.code} {formatPoints(driverA.points)}
            </text>
            <text x={xAt(driverB.pointsHistory.length - 1) + 6} y={yAt(driverB.points) + 3} fill={colorB} fontSize={10} fontWeight={600} fontFamily="var(--font-mono)">
              {driverB.driver.code} {formatPoints(driverB.points)}
            </text>
            <text x={padL} y={h - 5} fill="#5d677e" fontSize={9} fontFamily="var(--font-mono)">R01</text>
            <text x={w - padR - 20} y={h - 5} fill="#5d677e" fontSize={9} fontFamily="var(--font-mono)">R{String(totalRounds).padStart(2, '0')}</text>
          </svg>
        </div>
      </div>
    </section>
  );
}
