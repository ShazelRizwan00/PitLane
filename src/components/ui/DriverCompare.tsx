import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeftRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { DriverStanding } from '@shared/schemas';
import { PointsChart } from '@/components/charts/PointsChart';
import { SelectMenu, type SelectOption } from '@/components/ui/SelectMenu';
import { AnimatedNumber } from '@/motion/Reveal';
import { formatPoints } from '@/lib/format';

/**
 * Interactive Head-to-Head Driver Telemetry Comparator.
 * Compares any two 2026 grid drivers with opposing mirror bars and points trajectories.
 */
export function DriverCompare({
  standings,
  initialDriverId,
}: {
  standings: DriverStanding[];
  initialDriverId?: string | null;
}) {
  const reduce = useReducedMotion();
  const [leftId, setLeftId] = useState<string>('');
  const [rightId, setRightId] = useState<string>('');

  useEffect(() => {
    if (standings.length === 0) return;
    if (initialDriverId && standings.some((s) => s.driver.id === initialDriverId)) {
      const alt = standings.find((s) => s.driver.id !== initialDriverId)?.driver.id ?? '';
      setLeftId(initialDriverId);
      setRightId(alt);
      return;
    }
    if (!leftId || !standings.some((s) => s.driver.id === leftId)) {
      setLeftId(standings[0]?.driver.id ?? '');
    }
    if (!rightId || !standings.some((s) => s.driver.id === rightId)) {
      setRightId(standings[1]?.driver.id ?? standings[0]?.driver.id ?? '');
    }
  }, [standings, initialDriverId, leftId, rightId]);

  const left = standings.find((s) => s.driver.id === leftId) ?? standings[0];
  const right = standings.find((s) => s.driver.id === rightId) ?? standings[1] ?? standings[0];

  const options = useMemo<SelectOption[]>(
    () =>
      standings.map((s) => ({
        value: s.driver.id,
        label: s.driver.fullName,
        sublabel: s.constructor.shortName,
        color: s.constructor.color,
        badge: `P${s.position}`,
      })),
    [standings]
  );

  if (!left || !right) return null;

  const leftRounds = Math.max(1, left.pointsHistory.length);
  const rightRounds = Math.max(1, right.pointsHistory.length);
  const leftAvg = left.points / leftRounds;
  const rightAvg = right.points / rightRounds;

  const metrics = [
    {
      label: 'Championship Points',
      lVal: left.points,
      rVal: right.points,
      decimals: Number.isInteger(left.points) && Number.isInteger(right.points) ? 0 : 1,
    },
    {
      label: 'Race Wins',
      lVal: left.wins,
      rVal: right.wins,
      decimals: 0,
    },
    {
      label: 'Podiums',
      lVal: left.podiums,
      rVal: right.podiums,
      decimals: 0,
    },
    {
      label: 'Avg Points / Round',
      lVal: leftAvg,
      rVal: rightAvg,
      decimals: 1,
    },
  ];

  const swap = () => {
    setLeftId(right.driver.id);
    setRightId(left.driver.id);
  };

  return (
    <div className="surface-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <p className="eyebrow text-ash">Head-to-head telemetry</p>
          <h2 className="display-sm mt-1 text-chalk">Driver comparison</h2>
        </div>

        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <SelectMenu
            value={left.driver.id}
            options={options}
            onChange={setLeftId}
            searchable
            ariaLabel="Select first driver"
            className="sm:w-[220px]"
          />
          <button
            type="button"
            onClick={swap}
            className="inline-flex h-[38px] items-center justify-center rounded-[4px] border border-line bg-ink-raised px-2.5 text-ash transition-colors hover:border-line-bright hover:text-chalk"
            aria-label="Swap compared drivers"
          >
            <ArrowLeftRight className="size-3.5" />
          </button>
          <SelectMenu
            value={right.driver.id}
            options={options}
            onChange={setRightId}
            searchable
            ariaLabel="Select second driver"
            className="sm:w-[220px]"
          />
        </div>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        {/* Left: Driver Headers + Opposing Mirror Telemetry Bars */}
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="border-l-2 pl-3.5" style={{ borderColor: left.constructor.color }}>
              <p className="num text-[11px] text-ash-dim">
                P{left.position} · #{left.driver.number ?? left.driver.code}
              </p>
              <p className="display-sm mt-0.5 text-chalk">{left.driver.fullName}</p>
              <p className="text-[12px] text-ash">{left.constructor.shortName}</p>
            </div>
            <div className="border-r-2 pr-3.5 text-right" style={{ borderColor: right.constructor.color }}>
              <p className="num text-[11px] text-ash-dim">
                P{right.position} · #{right.driver.number ?? right.driver.code}
              </p>
              <p className="display-sm mt-0.5 text-chalk">{right.driver.fullName}</p>
              <p className="text-[12px] text-ash">{right.constructor.shortName}</p>
            </div>
          </div>

          <div className="space-y-4">
            {metrics.map((m) => {
              const max = Math.max(m.lVal, m.rVal, 1);
              const lRatio = (m.lVal / max) * 100;
              const rRatio = (m.rVal / max) * 100;
              return (
                <div key={m.label} className="space-y-1.5">
                  <div className="flex items-baseline justify-between text-[12px]">
                    <span className="num font-medium text-chalk">
                      <AnimatedNumber value={m.lVal} decimals={m.decimals} />
                    </span>
                    <span className="text-[11.5px] text-ash-dim">{m.label}</span>
                    <span className="num font-medium text-chalk">
                      <AnimatedNumber value={m.rVal} decimals={m.decimals} />
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="flex h-2 justify-end overflow-hidden rounded-l-[2px] bg-line/70">
                      <motion.div
                        className="h-full"
                        style={{ backgroundColor: left.constructor.color }}
                        initial={reduce ? false : { width: 0 }}
                        animate={{ width: `${lRatio}%` }}
                        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </div>
                    <div className="flex h-2 justify-start overflow-hidden rounded-r-[2px] bg-line/70">
                      <motion.div
                        className="h-full"
                        style={{ backgroundColor: right.constructor.color }}
                        initial={reduce ? false : { width: 0 }}
                        animate={{ width: `${rRatio}%` }}
                        transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between border-t border-line pt-3 text-[12px]">
            <span className="text-ash">Points delta</span>
            <span className="num font-medium text-gold">
              {left.driver.code} vs {right.driver.code}:{' '}
              {left.points >= right.points
                ? `+${formatPoints(left.points - right.points)}`
                : `-${formatPoints(right.points - left.points)}`}{' '}
              pts
            </span>
          </div>
        </div>

        {/* Right: Dual Trajectory Comparison */}
        <div className="flex flex-col justify-between border-t border-line pt-5 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[12px] font-medium text-ash">Cumulative points trajectory</span>
            <div className="num flex items-center gap-3 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-chalk">
                <span className="size-2 rounded-full" style={{ backgroundColor: left.constructor.color }} />
                {left.driver.code}
              </span>
              <span className="inline-flex items-center gap-1.5 text-chalk">
                <span className="size-2 rounded-full" style={{ backgroundColor: right.constructor.color }} />
                {right.driver.code}
              </span>
            </div>
          </div>
          <PointsChart
            height={210}
            series={[
              {
                id: left.driver.id,
                label: left.driver.code,
                color: left.constructor.color,
                values: left.pointsHistory,
              },
              {
                id: right.driver.id,
                label: right.driver.code,
                color:
                  left.constructor.color === right.constructor.color
                    ? '#ffd000'
                    : right.constructor.color,
                values: right.pointsHistory,
              },
            ]}
          />
        </div>
      </div>
    </div>
  );
}
