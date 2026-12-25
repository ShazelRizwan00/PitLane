import { useMemo, useState } from 'react';
import type { Lap, SessionDriver, SessionResultRow } from '@shared/schemas';
import { StateBlock } from '@/components/ui/kit';
import { formatLapTime, sessionBest } from '@/lib/format';

type SortMode = 'finish' | 'fastest';

function sectorBadgeClass(
  value: number | null,
  sessionSectorBest: number | null,
  driverSectorBest: number | null
): string {
  if (value === null) return 'text-ash-dim';
  if (sessionSectorBest !== null && value <= sessionSectorBest) {
    return 'bg-[#a855f7]/20 text-[#d8b4fe] font-semibold ring-1 ring-[#a855f7]/45';
  }
  if (driverSectorBest !== null && value <= driverSectorBest) {
    return 'bg-cyan/18 text-cyan font-semibold ring-1 ring-cyan/40';
  }
  return 'bg-amber/12 text-amber ring-1 ring-amber/25';
}

/**
 * Scene 6 — Timing Tower.
 * Explicit ranking toggle ("Finishing Order" vs "Fastest Lap"),
 * purple/cyan/amber sector state legend, and click-to-load driver selection.
 */
export function TimingTowerScene({
  drivers,
  laps,
  results,
  selectedDriver,
  onSelectDriver,
}: {
  drivers: SessionDriver[];
  laps: Lap[];
  results: SessionResultRow[];
  selectedDriver: number | null;
  onSelectDriver: (driverNumber: number) => void;
}) {
  const hasFinishOrder = results.length > 0;
  const [sortMode, setSortMode] = useState<SortMode>(hasFinishOrder ? 'finish' : 'fastest');
  const activeSort: SortMode = sortMode === 'finish' && !hasFinishOrder ? 'fastest' : sortMode;

  const bestSectors = useMemo(
    () => ({
      s1: sessionBest(laps.map((l) => l.sector1)),
      s2: sessionBest(laps.map((l) => l.sector2)),
      s3: sessionBest(laps.map((l) => l.sector3)),
    }),
    [laps]
  );

  const rows = useMemo(() => {
    const resultByDriver = new Map<number, SessionResultRow>();
    for (const row of results) resultByDriver.set(row.driverNumber, row);

    const bestLapOverall = sessionBest(laps.map((l) => l.duration));

    const built = drivers.map((driver) => {
      const own = laps.filter((l) => l.driverNumber === driver.number);
      const valid = own.filter((l) => l.duration !== null && l.duration > 0);
      const bestLapObj =
        valid.length > 0
          ? valid.reduce((a, b) => ((a.duration ?? Infinity) < (b.duration ?? Infinity) ? a : b))
          : own[own.length - 1] ?? null;

      const driverBestS = {
        s1: sessionBest(own.map((l) => l.sector1)),
        s2: sessionBest(own.map((l) => l.sector2)),
        s3: sessionBest(own.map((l) => l.sector3)),
      };
      const peakTrap = own.reduce<number | null>((max, l) => {
        if (l.stSpeed === null) return max;
        return max === null || l.stSpeed > max ? l.stSpeed : max;
      }, null);

      const res = resultByDriver.get(driver.number) ?? null;
      return {
        driver,
        result: res,
        bestLap: bestLapObj?.duration ?? null,
        bestLapNumber: bestLapObj?.lapNumber ?? null,
        s1: bestLapObj?.sector1 ?? null,
        s2: bestLapObj?.sector2 ?? null,
        s3: bestLapObj?.sector3 ?? null,
        driverBestS,
        speedTrap: peakTrap,
        gapFromFastest:
          bestLapObj?.duration !== null && bestLapObj?.duration !== undefined && bestLapOverall !== null
            ? bestLapObj.duration - bestLapOverall
            : null,
      };
    });

    if (activeSort === 'finish') {
      const statusRank = (r: SessionResultRow | null): number => {
        if (!r) return 5;
        if (r.position !== null) return 0;
        if (r.dnf) return 1;
        if (r.dns) return 2;
        if (r.dsq) return 3;
        return 4;
      };
      return built.sort((a, b) => {
        const ra = statusRank(a.result);
        const rb = statusRank(b.result);
        if (ra !== rb) return ra - rb;
        if (a.result?.position != null && b.result?.position != null) {
          return a.result.position - b.result.position;
        }
        return (b.result?.numberOfLaps ?? 0) - (a.result?.numberOfLaps ?? 0) || a.driver.number - b.driver.number;
      });
    }

    return built.sort(
      (a, b) => (a.bestLap ?? Number.POSITIVE_INFINITY) - (b.bestLap ?? Number.POSITIVE_INFINITY)
    );
  }, [drivers, laps, results, activeSort]);

  return (
    <section id="scene-tower" aria-labelledby="scene-tower-heading" className="border-b border-white/[0.08] py-14 sm:py-20">
      <div className="shell space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              Timing tower ·{' '}
              {activeSort === 'finish' ? 'Ranked by official finishing position' : 'Ranked by fastest lap'}
            </p>
            <h2
              id="scene-tower-heading"
              className="font-display mt-1 text-[clamp(1.85rem,3.6vw,2.9rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              All {drivers.length} drivers
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Timing tower ranking mode">
            {hasFinishOrder ? (
              <button
                type="button"
                onClick={() => setSortMode('finish')}
                className={`num rounded-[3px] border px-3 py-1.5 text-[10.5px] uppercase tracking-[0.12em] transition-colors ${
                  activeSort === 'finish'
                    ? 'border-chalk bg-chalk text-[#04060E] font-semibold'
                    : 'border-white/15 text-ash hover:border-white/40 hover:text-chalk'
                }`}
              >
                Finishing order
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setSortMode('fastest')}
              className={`num rounded-[3px] border px-3 py-1.5 text-[10.5px] uppercase tracking-[0.12em] transition-colors ${
                activeSort === 'fastest'
                  ? 'border-chalk bg-chalk text-[#04060E] font-semibold'
                  : 'border-white/15 text-ash hover:border-white/40 hover:text-chalk'
              }`}
            >
              Fastest lap
            </button>
          </div>
        </div>

        {/* Clear Sector State Legend */}
        <div className="num flex flex-wrap items-center gap-4 border-y border-white/[0.08] py-2.5 text-[10.5px]">
          <span className="inline-flex items-center gap-2 text-[#d8b4fe]">
            <span className="inline-block size-2.5 rounded-[2px] bg-[#a855f7]" aria-hidden />
            Purple · Session best sector
          </span>
          <span className="inline-flex items-center gap-2 text-cyan">
            <span className="inline-block size-2.5 rounded-[2px] bg-cyan" aria-hidden />
            Cyan · Personal best sector
          </span>
          <span className="inline-flex items-center gap-2 text-amber">
            <span className="inline-block size-2.5 rounded-[2px] bg-amber" aria-hidden />
            Amber · Off personal best
          </span>
          <span className="ml-auto hidden text-ash-dim lg:inline">
            Sectors shown from each driver&apos;s best lap · Click any row to load
          </span>
        </div>

        {rows.length === 0 ? (
          <StateBlock
            title="No timing rows published"
            message="OpenF1 has not emitted laps for this session yet."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left">
              <thead>
                <tr className="num border-b border-white/12 text-[10px] uppercase tracking-[0.16em] text-ash-dim">
                  <th className="py-2.5 pr-3">Pos</th>
                  <th className="py-2.5 pr-4">Driver</th>
                  <th className="py-2.5 pr-4 text-right">Best lap</th>
                  <th className="py-2.5 px-2 text-right">S1</th>
                  <th className="py-2.5 px-2 text-right">S2</th>
                  <th className="py-2.5 px-2 text-right">S3</th>
                  <th className="py-2.5 px-3 text-right">ST km/h</th>
                  <th className="py-2.5 pl-3 text-right">
                    {activeSort === 'finish' ? 'Gap' : 'Δ Best'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {rows.map((row, idx) => {
                  const isSelected = row.driver.number === selectedDriver;
                  const posLabel =
                    activeSort === 'finish'
                      ? row.result?.position != null
                        ? String(row.result.position).padStart(2, '0')
                        : row.result?.gapLabel ?? '—'
                      : String(idx + 1).padStart(2, '0');
                  const gapLabel =
                    activeSort === 'finish'
                      ? row.result?.gapLabel ?? '—'
                      : row.gapFromFastest === null
                        ? '—'
                        : row.gapFromFastest <= 0.0005
                          ? 'FASTEST'
                          : `+${row.gapFromFastest.toFixed(3)}`;

                  return (
                    <tr
                      key={row.driver.number}
                      onClick={() => onSelectDriver(row.driver.number)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectDriver(row.driver.number);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-pressed={isSelected}
                      aria-label={`Load ${row.driver.fullName} telemetry`}
                      className={`cursor-pointer transition-colors hover:bg-white/[0.05] focus:bg-white/[0.06] focus:outline-none ${
                        isSelected ? 'bg-white/[0.07]' : ''
                      }`}
                    >
                      <td className="num py-2.5 pr-3 text-[12px] text-ash">{posLabel}</td>
                      <td className="py-2.5 pr-4">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-5 w-[3px] shrink-0 rounded-full"
                            style={{ backgroundColor: row.driver.teamColor }}
                            aria-hidden
                          />
                          <span className="num w-9 text-[12px] font-semibold text-chalk">
                            {row.driver.code}
                          </span>
                          <span className="text-[13px] text-ash">{row.driver.fullName}</span>
                          <span className="num text-[10.5px] text-ash-dim">#{row.driver.number}</span>
                        </div>
                      </td>
                      <td className="num py-2.5 pr-4 text-right text-[12.5px] font-medium text-chalk">
                        {formatLapTime(row.bestLap)}
                      </td>
                      <td className="py-2 px-1 text-right">
                        <span
                          className={`num inline-block min-w-[54px] rounded-[2px] px-1.5 py-0.5 text-right text-[11.5px] ${sectorBadgeClass(
                            row.s1,
                            bestSectors.s1,
                            row.driverBestS.s1
                          )}`}
                        >
                          {row.s1 !== null ? row.s1.toFixed(3) : '—'}
                        </span>
                      </td>
                      <td className="py-2 px-1 text-right">
                        <span
                          className={`num inline-block min-w-[54px] rounded-[2px] px-1.5 py-0.5 text-right text-[11.5px] ${sectorBadgeClass(
                            row.s2,
                            bestSectors.s2,
                            row.driverBestS.s2
                          )}`}
                        >
                          {row.s2 !== null ? row.s2.toFixed(3) : '—'}
                        </span>
                      </td>
                      <td className="py-2 px-1 text-right">
                        <span
                          className={`num inline-block min-w-[54px] rounded-[2px] px-1.5 py-0.5 text-right text-[11.5px] ${sectorBadgeClass(
                            row.s3,
                            bestSectors.s3,
                            row.driverBestS.s3
                          )}`}
                        >
                          {row.s3 !== null ? row.s3.toFixed(3) : '—'}
                        </span>
                      </td>
                      <td className="num py-2.5 px-3 text-right text-[12px] text-ash">
                        {row.speedTrap !== null ? Math.round(row.speedTrap) : '—'}
                      </td>
                      <td className="num py-2.5 pl-3 text-right text-[12px] text-chalk">{gapLabel}</td>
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
