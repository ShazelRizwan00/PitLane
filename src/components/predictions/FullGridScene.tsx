import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronDown, Search } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import type { PredictionEntry } from '@shared/prediction';
import type { RaceResult } from '@shared/schemas';
import { formatPoints } from '@/lib/format';
import { verdictLabel } from './pitWallUtils';

type SortKey = 'expected' | 'win' | 'podium' | 'points' | 'confidence' | 'actual';

interface FullGridSceneProps {
  entries: PredictionEntry[];
  actualResults: RaceResult[];
  metaForDriver: (driverId: string, code: string) => {
    fullName: string;
    shortTeam: string;
    teamName: string;
    color: string;
    wdcPos: number | null;
    wdcPoints: number | null;
  };
}

function StaticFillBar({ value, max, color }: { value: number; max: number; color: string }) {
  const ratio = Math.min(1, Math.max(0, value / Math.max(max, 1)));
  return (
    <div className="h-[3px] w-full overflow-hidden bg-line/80" aria-hidden>
      <div className="h-full" style={{ width: `${ratio * 100}%`, backgroundColor: color }} />
    </div>
  );
}

/**
 * Scene 6 — Calm, crisp Full Grid Timing Tower.
 * Intentionally still on scroll so the big moments hit harder; single unified
 * Win column (no duplicate Win % column), smooth layout reorder on sort.
 */
export function FullGridScene({ entries, actualResults, metaForDriver }: FullGridSceneProps) {
  const reduce = useReducedMotion();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('expected');
  const [expandedDriverId, setExpandedDriverId] = useState<string | null>(null);

  const hasActual = actualResults.length > 0;
  const actualByKey = useMemo(() => {
    const map = new Map<string, RaceResult>();
    for (const r of actualResults) {
      map.set(r.driver.id, r);
      map.set(r.driver.code, r);
    }
    return map;
  }, [actualResults]);

  const predRankByKey = useMemo(() => {
    const map = new Map<string, number>();
    entries.forEach((e, idx) => {
      map.set(e.driverId, idx + 1);
      map.set(e.code, idx + 1);
    });
    return map;
  }, [entries]);

  const maxWinPct = useMemo(
    () => Math.max(1, ...entries.map((e) => e.winProbability * 100)),
    [entries]
  );

  const displayedEntries = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    const filtered = term
      ? entries.filter((entry) => {
          const meta = metaForDriver(entry.driverId, entry.code);
          return `${entry.code} ${meta.fullName} ${meta.shortTeam}`.toLowerCase().includes(term);
        })
      : entries;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'win') return b.winProbability - a.winProbability;
      if (sortBy === 'podium') return b.podiumProbability - a.podiumProbability;
      if (sortBy === 'points') return b.expectedPoints - a.expectedPoints;
      if (sortBy === 'confidence') return b.confidence - a.confidence;
      if (sortBy === 'actual') {
        const aa = (actualByKey.get(a.driverId) ?? actualByKey.get(a.code))?.position ?? 99;
        const bb = (actualByKey.get(b.driverId) ?? actualByKey.get(b.code))?.position ?? 99;
        return aa - bb;
      }
      return a.expectedPosition - b.expectedPosition;
    });
  }, [entries, searchQuery, sortBy, actualByKey, metaForDriver]);

  const positionLabel = (value: number) =>
    Number.isInteger(value) ? String(value) : value.toFixed(1);

  return (
    <section aria-label="Full grid timing tower" className="bg-ink py-20">
      <div className="shell min-w-0">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <div>
            <p className="text-[12.5px] text-ash">Click or press Enter on any row for breakdown</p>
            <h2 className="display-cut mt-1.5 text-[clamp(2rem,4vw,3.1rem)] text-chalk">
              Full grid ({displayedEntries.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 border-b border-line-bright px-1 py-1.5 focus-within:border-chalk">
              <Search className="size-3.5 text-ash-dim" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter driver…"
                className="w-36 bg-transparent text-[12.5px] text-chalk outline-none placeholder:text-ash-dim"
              />
            </label>

            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Sort drivers">
              {(
                [
                  ['expected', 'Exp'],
                  ['win', 'Win'],
                  ['podium', 'Podium'],
                  ['points', 'Pts'],
                  ['confidence', 'Conf'],
                  ...(hasActual ? [['actual', 'Actual']] : []),
                ] as [SortKey, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={sortBy === key}
                  onClick={() => setSortBy(key)}
                  className={`rounded-[3px] px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                    sortBy === key
                      ? 'bg-chalk text-ink'
                      : 'text-ash hover:bg-ink-raised hover:text-chalk'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {displayedEntries.length === 0 ? (
          <div className="border-y border-line py-8 text-[13.5px] text-ash">
            No drivers match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <div className="min-w-0 overflow-x-auto border-y border-line">
            <table className="w-full min-w-[700px] border-collapse">
              <thead>
                <tr className="border-b border-line text-[11px] font-medium text-ash-dim">
                  <th className="py-2.5 pl-2 pr-3 text-right">Exp</th>
                  <th className="px-3 py-2.5 text-left">Driver</th>
                  <th className="px-3 py-2.5 text-right">Win</th>
                  <th className="px-3 py-2.5 text-right">Podium</th>
                  <th className="px-3 py-2.5 text-right">Points</th>
                  <th className="px-3 py-2.5 text-right">Conf</th>
                  {hasActual ? <th className="px-3 py-2.5 text-right">Actual</th> : null}
                  <th className="w-8 py-2.5 pr-2" />
                </tr>
              </thead>
              <tbody>
                {displayedEntries.map((entry, idx) => {
                  const meta = metaForDriver(entry.driverId, entry.code);
                  const isExpanded = expandedDriverId === entry.driverId;
                  const actual = hasActual
                    ? actualByKey.get(entry.driverId) ?? actualByKey.get(entry.code)
                    : undefined;
                  const predRank =
                    predRankByKey.get(entry.driverId) ??
                    predRankByKey.get(entry.code) ??
                    idx + 1;
                  const verdict = actual ? verdictLabel(predRank, actual.position) : null;
                  const colSpan = hasActual ? 8 : 7;

                  return (
                    <Fragment key={entry.driverId}>
                      <motion.tr
                        layout={!reduce}
                        transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                        tabIndex={0}
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedDriverId(isExpanded ? null : entry.driverId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setExpandedDriverId(isExpanded ? null : entry.driverId);
                          }
                        }}
                        className={`data-row cursor-pointer border-b border-line/60 outline-none focus-visible:bg-white/[0.06] ${
                          isExpanded ? 'bg-white/[0.04]' : ''
                        }`}
                      >
                        <td className="num py-3 pl-2 pr-3 text-right text-[12px] text-ash-dim">
                          {positionLabel(entry.expectedPosition)}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="inline-block h-4 w-[2.5px] shrink-0"
                              style={{ backgroundColor: meta.color }}
                              aria-hidden
                            />
                            <span className="num text-[12px] font-medium text-chalk">
                              {entry.code}
                            </span>
                            <span className="truncate text-[13.5px] text-chalk">
                              {meta.fullName}
                            </span>
                            <span className="hidden text-[11.5px] text-ash-dim xl:inline">
                              {meta.shortTeam}
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center justify-end gap-3">
                            <div className="w-20">
                              <StaticFillBar
                                value={entry.winProbability * 100}
                                max={maxWinPct}
                                color={meta.color}
                              />
                            </div>
                            <span className="num w-12 text-right text-[12.5px] font-medium text-chalk">
                              {(entry.winProbability * 100).toFixed(1)}%
                            </span>
                          </div>
                        </td>
                        <td className="num px-3 py-3 text-right text-[12.5px] text-ash">
                          {(entry.podiumProbability * 100).toFixed(1)}%
                        </td>
                        <td className="num px-3 py-3 text-right text-[12.5px] text-ash">
                          {entry.expectedPoints.toFixed(1)}
                        </td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash-dim">
                          {(entry.confidence * 100).toFixed(0)}%
                        </td>
                        {hasActual ? (
                          <td className="num px-3 py-3 text-right text-[12px]">
                            {actual && verdict ? (
                              <span className="inline-flex items-center gap-2">
                                <span className="text-chalk">P{actual.position}</span>
                                <span
                                  className={
                                    verdict.tone === 'called' ? 'text-[#27f4d2]' : 'text-ash-dim'
                                  }
                                >
                                  {verdict.label}
                                </span>
                              </span>
                            ) : (
                              <span className="text-ash-dim">—</span>
                            )}
                          </td>
                        ) : null}
                        <td className="py-3 pr-2 text-right">
                          <ChevronDown
                            className={`inline-block size-4 text-ash-dim transition-transform duration-200 ${
                              isExpanded ? 'rotate-180 text-chalk' : ''
                            }`}
                          />
                        </td>
                      </motion.tr>

                      <AnimatePresence initial={false}>
                        {isExpanded ? (
                          <tr>
                            <td colSpan={colSpan} className="border-b border-line bg-ink-raised/50 p-0">
                              <motion.div
                                initial={reduce ? false : { opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                                className="overflow-hidden"
                              >
                                <div className="grid gap-6 p-5 sm:grid-cols-4">
                                  <div>
                                    <p className="text-[11px] text-ash-dim">Constructor &amp; standings</p>
                                    <p className="mt-1 text-[13.5px] font-medium text-chalk">
                                      {meta.teamName}
                                    </p>
                                    <p className="num mt-1 text-[12px] text-ash">
                                      {meta.wdcPos
                                        ? `WDC P${meta.wdcPos} (${formatPoints(meta.wdcPoints ?? 0)} pts)`
                                        : 'Unranked'}
                                    </p>
                                  </div>

                                  <div className="space-y-2.5">
                                    <div className="flex justify-between text-[11.5px]">
                                      <span className="text-ash">Win probability</span>
                                      <span className="num text-chalk">
                                        {(entry.winProbability * 100).toFixed(2)}%
                                      </span>
                                    </div>
                                    <StaticFillBar value={entry.winProbability * 100} max={100} color={meta.color} />
                                    <div className="flex justify-between text-[11.5px]">
                                      <span className="text-ash">Podium probability</span>
                                      <span className="num text-chalk">
                                        {(entry.podiumProbability * 100).toFixed(2)}%
                                      </span>
                                    </div>
                                    <StaticFillBar value={entry.podiumProbability * 100} max={100} color="#f3efe6" />
                                  </div>

                                  <div className="space-y-2.5">
                                    <div className="flex justify-between text-[11.5px]">
                                      <span className="text-ash">Points finish odds</span>
                                      <span className="num text-chalk">
                                        {(entry.pointsProbability * 100).toFixed(1)}%
                                      </span>
                                    </div>
                                    <StaticFillBar value={entry.pointsProbability * 100} max={100} color="#949db0" />
                                    <div className="flex justify-between text-[11.5px]">
                                      <span className="text-ash">Driver confidence</span>
                                      <span className="num text-chalk">
                                        {(entry.confidence * 100).toFixed(0)}%
                                      </span>
                                    </div>
                                  </div>

                                  <div className="border-t border-line pt-3 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0">
                                    <p className="text-[11px] text-ash-dim">Model vs finish</p>
                                    <p className="num mt-1 text-[18px] font-medium text-chalk">
                                      {actual ? `P${actual.position}` : `Exp P${positionLabel(entry.expectedPosition)}`}
                                    </p>
                                    <p className="mt-1 text-[12px] text-ash">
                                      {actual && verdict
                                        ? `${verdict.label} · ${actual.timeFormatted ?? actual.status}`
                                        : `Expected points: ${entry.expectedPoints.toFixed(1)}`}
                                    </p>
                                  </div>
                                </div>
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
        )}
      </div>
    </section>
  );
}
