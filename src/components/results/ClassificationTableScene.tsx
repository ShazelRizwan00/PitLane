import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronDown } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Race, RaceResult } from '@shared/schemas';
import { DeltaChip } from '@/components/ui/BroadcastWidgets';
import { formatPoints } from '@/lib/format';
import { formatClassificationTime, formatStartedLabel, parseLapDurationMs } from './resultsUtils';

type SortKey = 'position' | 'grid' | 'delta' | 'fastestLap' | 'points';

/**
 * Scene 7 — Full Classification.
 * Sortable, expandable timing tower showing every driver's real fastest lap
 * (when provided by Jolpica), "+1 lap" / "+2 laps" for lapped cars,
 * and honest source attribution.
 */
export function ClassificationTableScene({
  race,
  rows,
  leaderLaps,
  dataSource,
}: {
  race: Race;
  rows: RaceResult[];
  leaderLaps: number;
  dataSource: string;
}) {
  const reduce = useReducedMotion();
  const [sortKey, setSortKey] = useState<SortKey>('position');
  const [sortAsc, setSortAsc] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const hasAnyFastestLap = useMemo(() => rows.some((r) => Boolean(r.fastestLapTime)), [rows]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((a) => !a);
    else {
      setSortKey(key);
      setSortAsc(key === 'position' || key === 'grid' || key === 'fastestLap');
    }
  };

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      let diff = 0;
      if (sortKey === 'position') diff = a.position - b.position;
      else if (sortKey === 'grid') {
        const ga = a.grid > 0 ? a.grid : 99;
        const gb = b.grid > 0 ? b.grid : 99;
        diff = ga - gb;
      } else if (sortKey === 'delta') diff = a.positionsGained - b.positionsGained;
      else if (sortKey === 'points') diff = a.points - b.points;
      else if (sortKey === 'fastestLap') {
        const fa = parseLapDurationMs(a.fastestLapTime) ?? Number.POSITIVE_INFINITY;
        const fb = parseLapDurationMs(b.fastestLapTime) ?? Number.POSITIVE_INFINITY;
        diff = fa - fb;
      }
      return sortAsc ? diff : -diff;
    });
    return copy;
  }, [rows, sortKey, sortAsc]);

  const sortArrow = (key: SortKey): string => (sortKey === key ? (sortAsc ? ' ↑' : ' ↓') : '');

  return (
    <section
      id="scene-classification"
      aria-labelledby="scene-class-heading"
      className="bg-[#04060E] py-16 sm:py-24"
    >
      <div className="shell space-y-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              Full classification · {dataSource} · Unofficial fan project
            </p>
            <h2
              id="scene-class-heading"
              className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              R{String(race.round).padStart(2, '0')} · {race.name}
            </h2>
          </div>

          <p className="num text-[10.5px] uppercase tracking-[0.14em] text-ash-dim">
            Click headers to sort · Click any row for detail
          </p>
        </div>

        <div className="overflow-x-auto border-y border-white/12">
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead>
              <tr className="num border-b border-white/12 text-[10px] uppercase tracking-[0.15em] text-ash-dim">
                <th className="px-3 py-3 text-right">
                  <button type="button" onClick={() => handleSort('position')} className="hover:text-chalk">
                    Pos{sortArrow('position')}
                  </button>
                </th>
                <th className="px-3 py-3">Driver</th>
                <th className="px-3 py-3">Team</th>
                <th className="px-3 py-3 text-right">
                  <button type="button" onClick={() => handleSort('grid')} className="hover:text-chalk">
                    Grid{sortArrow('grid')}
                  </button>
                </th>
                <th className="px-3 py-3 text-right">
                  <button type="button" onClick={() => handleSort('delta')} className="hover:text-chalk">
                    Δ{sortArrow('delta')}
                  </button>
                </th>
                <th className="px-3 py-3 text-right">Laps</th>
                <th className="px-3 py-3 text-right">Time / Status</th>
                {hasAnyFastestLap ? (
                  <th className="px-3 py-3 text-right">
                    <button type="button" onClick={() => handleSort('fastestLap')} className="hover:text-chalk">
                      Fastest Lap{sortArrow('fastestLap')}
                    </button>
                  </th>
                ) : null}
                <th className="px-3 py-3 text-right">
                  <button type="button" onClick={() => handleSort('points')} className="hover:text-chalk">
                    Pts{sortArrow('points')}
                  </button>
                </th>
                <th className="w-8 px-2 py-3" aria-hidden />
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {sortedRows.map((row) => {
                const isExpanded = expandedId === row.driver.id;
                const timeInfo = formatClassificationTime(row, leaderLaps);
                const colSpan = hasAnyFastestLap ? 10 : 9;

                return (
                  <Fragment key={`${row.position}-${row.driver.id}`}>
                    <tr
                      onClick={() => setExpandedId(isExpanded ? null : row.driver.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setExpandedId(isExpanded ? null : row.driver.id);
                        }
                      }}
                      tabIndex={0}
                      role="button"
                      aria-expanded={isExpanded}
                      className={`cursor-pointer transition-colors hover:bg-white/[0.04] focus:bg-white/[0.06] focus:outline-none ${
                        isExpanded ? 'bg-white/[0.05]' : ''
                      }`}
                    >
                      <td className="num px-3 py-3 text-right text-[12.5px] font-medium text-chalk">
                        {String(row.position).padStart(2, '0')}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="inline-block h-4 w-[3px] shrink-0 rounded-full"
                            style={{ backgroundColor: row.constructor.color }}
                            aria-hidden
                          />
                          <span className="text-[13px] font-medium text-chalk">{row.driver.fullName}</span>
                          <span className="num text-[10.5px] text-ash-dim">
                            {row.driver.number !== null ? `#${row.driver.number}` : row.driver.code}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[12px] text-ash">{row.constructor.shortName}</td>
                      <td className="num px-3 py-3 text-right text-[12px] text-ash">
                        {row.grid > 0 ? `P${row.grid}` : 'PL'}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <DeltaChip delta={row.positionsGained} />
                      </td>
                      <td className="num px-3 py-3 text-right text-[12px] text-ash">{row.laps}</td>
                      <td
                        className={`num px-3 py-3 text-right text-[12px] ${
                          timeInfo.kind === 'winner'
                            ? 'text-gold font-semibold'
                            : timeInfo.kind === 'retired'
                              ? 'text-accent'
                              : timeInfo.kind === 'lapped'
                                ? 'text-ash'
                                : 'text-chalk'
                        }`}
                      >
                        {timeInfo.label}
                      </td>
                      {hasAnyFastestLap ? (
                        <td className="num px-3 py-3 text-right text-[11.5px]">
                          {row.fastestLapTime ? (
                            <span
                              className={
                                row.fastestLapRank === 1
                                  ? 'rounded-[2px] bg-[#a855f7]/22 px-1.5 py-0.5 font-semibold text-[#d8b4fe] ring-1 ring-[#a855f7]/45'
                                  : 'text-ash'
                              }
                            >
                              {row.fastestLapTime}
                            </span>
                          ) : (
                            <span className="text-ash-dim">—</span>
                          )}
                        </td>
                      ) : null}
                      <td className="num px-3 py-3 text-right text-[12.5px] font-semibold text-chalk">
                        {formatPoints(row.points)}
                      </td>
                      <td className="px-2 py-3 text-right">
                        <ChevronDown
                          className={`size-4 text-ash-dim transition-transform ${
                            isExpanded ? 'rotate-180 text-chalk' : ''
                          }`}
                        />
                      </td>
                    </tr>

                    <AnimatePresence initial={false}>
                      {isExpanded ? (
                        <tr>
                          <td colSpan={colSpan} className="bg-white/[0.025] px-5 py-4">
                            <motion.div
                              initial={reduce ? false : { opacity: 0, y: -4 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.18 }}
                              className="num flex flex-wrap items-center justify-between gap-4 text-[11.5px]"
                            >
                              <div className="flex flex-wrap items-center gap-6">
                                <span>
                                  <span className="text-ash-dim">Started: </span>
                                  <strong className="text-chalk">{formatStartedLabel(row.grid)}</strong>
                                </span>
                                <span>
                                  <span className="text-ash-dim">Status: </span>
                                  <strong className="text-chalk">{row.status}</strong>
                                </span>
                                {row.fastestLapRank !== null ? (
                                  <span>
                                    <span className="text-ash-dim">FL rank: </span>
                                    <strong className="text-chalk">#{row.fastestLapRank}</strong>
                                  </span>
                                ) : null}
                                {row.averageSpeed !== null ? (
                                  <span>
                                    <span className="text-ash-dim">FL avg speed: </span>
                                    <strong className="text-chalk">{row.averageSpeed.toFixed(1)} km/h</strong>
                                  </span>
                                ) : null}
                              </div>

                              <Link
                                to="/live"
                                className="rounded-[3px] border border-white/15 px-2.5 py-1 text-[10.5px] uppercase tracking-[0.12em] text-ash transition-colors hover:border-chalk hover:text-chalk"
                              >
                                Inspect telemetry →
                              </Link>
                            </motion.div>
                          </td>
                        </tr>
                      ) : null}
                    </AnimatePresence>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
