import { useMemo } from 'react';
import type { SessionDriver, SessionResultRow, Stint } from '@shared/schemas';
import { StateBlock } from '@/components/ui/kit';
import { compoundColor } from '@/lib/format';

const COMPOUND_LEGEND = [
  { key: 'SOFT', label: 'Soft' },
  { key: 'MEDIUM', label: 'Medium' },
  { key: 'HARD', label: 'Hard' },
  { key: 'INTERMEDIATE', label: 'Inter' },
  { key: 'WET', label: 'Wet' },
];

/**
 * Scene 7 — Strategy.
 * Full-width tyre stint timeline for ALL cars (22) in official finishing order.
 */
export function StrategyScene({
  drivers,
  stints,
  results,
  selectedDriver,
  onSelectDriver,
}: {
  drivers: SessionDriver[];
  stints: Stint[];
  results: SessionResultRow[];
  selectedDriver: number | null;
  onSelectDriver: (driverNumber: number) => void;
}) {
  const maxLap = useMemo(
    () => Math.max(...stints.map((s) => s.lapEnd), ...results.map((r) => r.numberOfLaps), 1),
    [stints, results]
  );

  const orderedRows = useMemo(() => {
    const resultByDriver = new Map<number, SessionResultRow>();
    for (const r of results) resultByDriver.set(r.driverNumber, r);

    const statusRank = (r: SessionResultRow | undefined): number => {
      if (!r) return 5;
      if (r.position !== null) return 0;
      if (r.dnf) return 1;
      if (r.dns) return 2;
      if (r.dsq) return 3;
      return 4;
    };

    return drivers
      .map((driver) => ({
        driver,
        result: resultByDriver.get(driver.number),
        items: stints
          .filter((s) => s.driverNumber === driver.number)
          .sort((a, b) => a.stintNumber - b.stintNumber),
      }))
      .sort((a, b) => {
        const ra = statusRank(a.result);
        const rb = statusRank(b.result);
        if (ra !== rb) return ra - rb;
        if (a.result?.position != null && b.result?.position != null) {
          return a.result.position - b.result.position;
        }
        return (b.result?.numberOfLaps ?? 0) - (a.result?.numberOfLaps ?? 0) || a.driver.number - b.driver.number;
      });
  }, [drivers, stints, results]);

  const ticks = [1, 10, 20, 30, 40, 50, maxLap].filter(
    (v, i, arr) => v >= 1 && v <= maxLap && arr.indexOf(v) === i
  );

  return (
    <section id="scene-strategy" aria-labelledby="scene-strategy-heading" className="border-b border-white/[0.08] py-14 sm:py-20">
      <div className="shell space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              Tyre strategy · All {orderedRows.length} cars in finishing order
            </p>
            <h2
              id="scene-strategy-heading"
              className="font-display mt-1 text-[clamp(1.85rem,3.6vw,2.9rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              Stint timeline
            </h2>
          </div>

          <div className="num flex flex-wrap items-center gap-4 text-[10.5px] uppercase tracking-[0.12em] text-ash">
            {COMPOUND_LEGEND.map((item) => (
              <span key={item.key} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block size-2.5 rounded-full"
                  style={{ backgroundColor: compoundColor(item.key) }}
                  aria-hidden
                />
                {item.label}
              </span>
            ))}
          </div>
        </div>

        {stints.length === 0 ? (
          <StateBlock
            title="No tyre stint data published"
            message="OpenF1 has not recorded compound stints for this session."
          />
        ) : (
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[540px] space-y-1.5">
              {/* Lap Ruler */}
              <div className="flex items-center gap-3 pb-1">
                <div className="w-24 shrink-0" />
                <div className="num relative h-4 flex-1 text-[9.5px] text-ash-dim">
                  {ticks.map((tick, idx) => {
                    const isFirst = idx === 0;
                    const isLast = idx === ticks.length - 1;
                    return (
                      <span
                        key={tick}
                        className={`absolute top-0 whitespace-nowrap ${
                          isFirst ? '' : isLast ? '-translate-x-full' : '-translate-x-1/2'
                        }`}
                        style={{ left: `${((tick - 1) / Math.max(1, maxLap - 1)) * 100}%` }}
                      >
                        L{tick}
                      </span>
                    );
                  })}
                </div>
              </div>

              {orderedRows.map(({ driver, result, items }) => {
                const isSelected = driver.number === selectedDriver;
                const posLabel =
                  result?.position != null
                    ? `P${String(result.position).padStart(2, '0')}`
                    : result?.gapLabel ?? '—';

                return (
                  <button
                    key={driver.number}
                    type="button"
                    onClick={() => onSelectDriver(driver.number)}
                    className={`flex w-full items-center gap-3 rounded-[3px] px-1 py-1 text-left transition-colors hover:bg-white/[0.04] ${
                      isSelected ? 'bg-white/[0.06]' : ''
                    }`}
                    aria-label={`${posLabel} ${driver.fullName} tyre strategy`}
                  >
                    <div className="flex w-24 shrink-0 items-center gap-2">
                      <span className="num w-7 text-[10.5px] text-ash-dim">{posLabel}</span>
                      <span
                        className="h-4 w-[3px] shrink-0 rounded-full"
                        style={{ backgroundColor: driver.teamColor }}
                        aria-hidden
                      />
                      <span className="num text-[11.5px] font-semibold text-chalk">{driver.code}</span>
                    </div>

                    <div className="relative flex h-7 flex-1 items-center gap-[2px] rounded-[2px] bg-white/[0.04] p-[2px]">
                      {items.length === 0 ? (
                        <span className="num px-2 text-[10px] text-ash-dim">
                          {result?.dnf ? `No stints · DNF (L${result.numberOfLaps})` : 'No stint data'}
                        </span>
                      ) : (
                        items.map((stint) => {
                          const lapsCount = Math.max(1, stint.lapEnd - stint.lapStart + 1);
                          const widthPct = (lapsCount / maxLap) * 100;
                          const color = compoundColor(stint.compound);
                          const letter = stint.compound.trim().toUpperCase()[0] ?? 'U';
                          return (
                            <span
                              key={`${driver.number}-${stint.stintNumber}`}
                              title={`${driver.code} · ${stint.compound} · Laps ${stint.lapStart}–${stint.lapEnd} (${lapsCount} laps · age ${stint.tyreAgeAtStart})`}
                              className="num flex h-full items-center justify-center rounded-[2px] text-[10px] font-bold text-[#04060E]"
                              style={{
                                width: `${Math.max(2.5, widthPct)}%`,
                                backgroundColor: color,
                              }}
                            >
                              {widthPct > 8 ? `${letter} ${lapsCount}` : widthPct > 3.5 ? letter : ''}
                            </span>
                          );
                        })
                      )}
                      {result?.dnf ? (
                        <span className="num ml-2 shrink-0 text-[9.5px] text-accent">
                          DNF · L{result.numberOfLaps}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
