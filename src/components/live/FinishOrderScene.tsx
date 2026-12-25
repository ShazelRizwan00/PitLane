import { useMemo } from 'react';
import type { Interval, SessionDriver, SessionResultRow } from '@shared/schemas';
import { StateBlock } from '@/components/ui/kit';
import { parseLapsDown } from '@shared/mappers';

/**
 * Scene 8 — The Finish.
 * Displays ALL 22 cars and their intervals strictly in official race order.
 * Lapped cars show "+1 lap" / "+2 laps" (never "+1.000") and DNFs stay at the bottom.
 */
export function FinishOrderScene({
  drivers,
  results,
  intervals,
  selectedDriver,
  onSelectDriver,
}: {
  drivers: SessionDriver[];
  results: SessionResultRow[];
  intervals: Interval[];
  selectedDriver: number | null;
  onSelectDriver: (driverNumber: number) => void;
}) {
  const rows = useMemo(() => {
    const driverMap = new Map<number, SessionDriver>();
    for (const d of drivers) driverMap.set(d.number, d);
    const intervalMap = new Map<number, Interval>();
    for (const i of intervals) intervalMap.set(i.driverNumber, i);

    if (results.length > 0) {
      const seen = new Set<number>();
      const built = results.map((res) => {
        seen.add(res.driverNumber);
        const drv = driverMap.get(res.driverNumber);
        const iv = intervalMap.get(res.driverNumber);
        const isRetired = res.dnf || res.dns || res.dsq;
        const gapLabel = isRetired
          ? res.gapLabel
          : res.gapLabel !== '—'
            ? res.gapLabel
            : iv?.gapToLeaderLabel ?? '—';
        const intervalLabel =
          res.position === 1
            ? '—'
            : isRetired
              ? '—'
              : iv?.intervalLabel ?? '—';
        return {
          driverNumber: res.driverNumber,
          driver: drv,
          position: res.position,
          laps: res.numberOfLaps,
          gapToLeader: isRetired ? null : res.gapToLeader ?? iv?.gapToLeader ?? null,
          gapLabel,
          intervalLabel,
          isRetired,
        };
      });

      // Include any driver present in drivers/intervals but missing from results at the bottom.
      for (const drv of drivers) {
        if (seen.has(drv.number)) continue;
        const iv = intervalMap.get(drv.number);
        built.push({
          driverNumber: drv.number,
          driver: drv,
          position: null,
          laps: 0,
          gapToLeader: iv?.gapToLeader ?? null,
          gapLabel: iv?.gapToLeaderLabel ?? '—',
          intervalLabel: iv?.intervalLabel ?? '—',
          isRetired: false,
        });
      }
      return built;
    }

    // Fallback for sessions without official classification (Practice / Qualifying)
    return [...intervals]
      .sort((a, b) => {
        if (a.gapToLeader !== null && b.gapToLeader !== null) return a.gapToLeader - b.gapToLeader;
        if (a.gapToLeader !== null) return -1;
        if (b.gapToLeader !== null) return 1;
        const al = parseLapsDown(a.gapToLeaderLabel);
        const bl = parseLapsDown(b.gapToLeaderLabel);
        if (al !== null && bl !== null) return al - bl;
        if (al !== null) return -1;
        if (bl !== null) return 1;
        return a.driverNumber - b.driverNumber;
      })
      .map((iv, idx) => ({
        driverNumber: iv.driverNumber,
        driver: driverMap.get(iv.driverNumber),
        position: idx + 1,
        laps: 0,
        gapToLeader: iv.gapToLeader,
        gapLabel: iv.gapToLeaderLabel,
        intervalLabel: iv.intervalLabel,
        isRetired: false,
      }));
  }, [drivers, results, intervals]);

  const maxLeadGap = useMemo(
    () => Math.max(1, ...rows.map((r) => (r.gapToLeader !== null && r.gapToLeader > 0 ? r.gapToLeader : 0))),
    [rows]
  );

  return (
    <section id="scene-finish" aria-labelledby="scene-finish-heading" className="py-14 sm:py-20">
      <div className="shell space-y-6">
        <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              The finish · Official classification &amp; intervals ({rows.length} cars)
            </p>
            <h2
              id="scene-finish-heading"
              className="font-display mt-1 text-[clamp(1.85rem,3.6vw,2.9rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              Race order
            </h2>
          </div>
          <p className="num text-[10px] uppercase tracking-[0.14em] text-ash-dim">
            {results.length > 0 ? 'Sorted by official finishing order' : 'Sorted by gap to leader'}
          </p>
        </div>

        {rows.length === 0 ? (
          <StateBlock
            title="No intervals published"
            message="Interval data appears once OpenF1 publishes timing classification."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left">
              <thead>
                <tr className="num border-b border-white/12 text-[10px] uppercase tracking-[0.16em] text-ash-dim">
                  <th className="py-2.5 pr-3">Pos</th>
                  <th className="py-2.5 pr-4">Driver</th>
                  {results.length > 0 ? <th className="py-2.5 pr-4 text-right">Laps</th> : null}
                  <th className="py-2.5 pr-4 text-right">Gap to leader</th>
                  <th className="py-2.5 pr-4 text-right">Interval</th>
                  <th className="hidden py-2.5 sm:table-cell sm:w-[180px]">Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rows.map((row) => {
                  const isSelected = row.driverNumber === selectedDriver;
                  const posText =
                    row.position !== null ? String(row.position).padStart(2, '0') : row.gapLabel;
                  const isLapped = /\blaps?\b/i.test(row.gapLabel);
                  const barPct =
                    row.gapToLeader !== null && row.gapToLeader > 0
                      ? Math.min(100, (row.gapToLeader / maxLeadGap) * 100)
                      : 0;

                  return (
                    <tr
                      key={row.driverNumber}
                      onClick={() => onSelectDriver(row.driverNumber)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectDriver(row.driverNumber);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-label={`Select ${row.driver?.fullName ?? `#${row.driverNumber}`}`}
                      className={`cursor-pointer transition-colors hover:bg-white/[0.05] ${
                        isSelected ? 'bg-white/[0.07]' : ''
                      }`}
                    >
                      <td
                        className={`num py-2.5 pr-3 text-[12px] ${
                          row.isRetired ? 'text-accent font-medium' : 'text-ash'
                        }`}
                      >
                        {posText}
                      </td>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-5 w-[3px] shrink-0 rounded-full"
                            style={{ backgroundColor: row.driver?.teamColor ?? '#5d677e' }}
                            aria-hidden
                          />
                          <span className="num w-9 text-[12px] font-semibold text-chalk">
                            {row.driver?.code ?? `#${row.driverNumber}`}
                          </span>
                          <span className="text-[13px] text-ash">
                            {row.driver?.fullName ?? `Car #${row.driverNumber}`}
                          </span>
                          <span className="num text-[10.5px] text-ash-dim">#{row.driverNumber}</span>
                        </div>
                      </td>
                      {results.length > 0 ? (
                        <td className="num py-2.5 pr-4 text-right text-[12px] text-ash">
                          {row.laps}
                        </td>
                      ) : null}
                      <td
                        className={`num py-2.5 pr-4 text-right text-[12.5px] font-medium ${
                          row.gapLabel === 'LEADER'
                            ? 'text-gold'
                            : row.isRetired
                              ? 'text-accent'
                              : isLapped
                                ? 'text-ash'
                                : 'text-chalk'
                        }`}
                      >
                        {row.gapLabel}
                      </td>
                      <td className="num py-2.5 pr-4 text-right text-[12px] text-ash">
                        {row.intervalLabel}
                      </td>
                      <td className="hidden py-2.5 sm:table-cell">
                        {row.gapLabel === 'LEADER' ? (
                          <span className="num text-[9.5px] uppercase tracking-[0.14em] text-gold/80">
                            P1 Benchmark
                          </span>
                        ) : row.gapToLeader !== null && row.gapToLeader > 0 ? (
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.max(2, barPct)}%`,
                                backgroundColor: row.driver?.teamColor ?? '#949db0',
                              }}
                            />
                          </div>
                        ) : (
                          <span className="num text-[10px] text-ash-dim">
                            {isLapped ? row.gapLabel : row.isRetired ? 'Retired' : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
