import { motion, useReducedMotion } from 'motion/react';
import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DriverStanding } from '@shared/schemas';
import { formatPoints } from '@/lib/format';
import { buildTeammateStyleMap } from './driversUtils';
import { SharedSparkline } from './SharedSparkline';

type SortKey = 'position' | 'wins' | 'podiums' | 'points';

/**
 * Scene 6 — Full Standings.
 * Crisp sortable grid where rows glide smoothly into new positions on sort.
 * All sparklines share one single Y-scale (0 → leaderPoints).
 */
export function StandingsTableScene({
  standings,
  maxPoints,
  round,
  onSelectDriver,
}: {
  standings: DriverStanding[];
  maxPoints: number;
  round: number | undefined;
  onSelectDriver: (standing: DriverStanding) => void;
}) {
  const reduce = useReducedMotion();
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('position');
  const [sortAsc, setSortAsc] = useState(true);

  const styleMap = useMemo(() => buildTeammateStyleMap(standings), [standings]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc((a) => !a);
    else {
      setSortKey(key);
      setSortAsc(key === 'position');
    }
  };

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = term
      ? standings.filter((s) =>
          `${s.driver.fullName} ${s.driver.code} ${s.constructor.shortName} ${s.driver.nationality}`
            .toLowerCase()
            .includes(term)
        )
      : standings;
    return [...filtered].sort((a, b) => {
      const diff =
        sortKey === 'position'
          ? a.position - b.position
          : sortKey === 'wins'
            ? a.wins - b.wins
            : sortKey === 'podiums'
              ? a.podiums - b.podiums
              : a.points - b.points;
      return sortAsc ? diff : -diff;
    });
  }, [standings, query, sortKey, sortAsc]);

  const arrow = (k: SortKey) => (sortKey === k ? (sortAsc ? ' ↑' : ' ↓') : '');

  return (
    <section
      id="scene-standings"
      aria-labelledby="scene-standings-heading"
      className="bg-[#04060E] py-16 sm:py-24"
    >
      <div className="shell space-y-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
              Full standings · Jolpica F1 API · Unofficial fan project · After round {round ?? '—'}
            </p>
            <h2
              id="scene-standings-heading"
              className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '72%' }}
            >
              Championship table
            </h2>
          </div>

          <label className="flex w-full max-w-xs items-center gap-2 rounded-[4px] border border-white/12 bg-white/[0.03] px-3 py-2">
            <Search className="size-3.5 text-ash-dim" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter driver, team, country…"
              className="w-full bg-transparent text-[12.5px] text-chalk outline-none placeholder:text-ash-dim"
            />
          </label>
        </div>

        <p className="num text-[10px] uppercase tracking-[0.14em] text-ash-dim">
          Shared sparkline scale: 0 → {formatPoints(maxPoints)} pts · Click any row for full profile
        </p>

        <div className="overflow-x-auto border-y border-white/12">
          <div className="min-w-[740px]">
            {/* Header Row */}
            <div className="num grid grid-cols-[52px_1.6fr_1fr_64px_76px_76px_104px_82px] items-center border-b border-white/12 px-3 py-2.5 text-[10px] uppercase tracking-[0.14em] text-ash-dim">
              <button type="button" onClick={() => handleSort('position')} className="text-right hover:text-chalk">
                Pos{arrow('position')}
              </button>
              <span className="pl-4">Driver</span>
              <span>Team</span>
              <button type="button" onClick={() => handleSort('wins')} className="text-right hover:text-chalk">
                Wins{arrow('wins')}
              </button>
              <button type="button" onClick={() => handleSort('podiums')} className="text-right hover:text-chalk">
                Pod{arrow('podiums')}
              </button>
              <span className="text-right">Gap</span>
              <span className="text-right">Trend</span>
              <button type="button" onClick={() => handleSort('points')} className="text-right hover:text-chalk">
                Pts{arrow('points')}
              </button>
            </div>

            {/* Gliding Rows */}
            <div className="divide-y divide-white/[0.06]">
              {rows.map((s) => {
                const dashed = styleMap.get(s.driver.id)?.dashed ?? false;
                return (
                  <motion.button
                    key={s.driver.id}
                    layout={!reduce}
                    transition={
                      reduce ? { duration: 0 } : { type: 'spring', stiffness: 280, damping: 30 }
                    }
                    type="button"
                    onClick={() => onSelectDriver(s)}
                    className="grid w-full grid-cols-[52px_1.6fr_1fr_64px_76px_76px_104px_82px] items-center px-3 py-3 text-left transition-colors hover:bg-white/[0.045] focus:bg-white/[0.06] focus:outline-none"
                  >
                    <span className="num text-right text-[12px] font-medium text-chalk">
                      {String(s.position).padStart(2, '0')}
                    </span>
                    <div className="flex items-center gap-2.5 pl-4">
                      <span
                        className="inline-block h-4 w-[3px] shrink-0 rounded-full"
                        style={{ backgroundColor: s.constructor.color }}
                        aria-hidden
                      />
                      <span className="text-[13px] font-medium text-chalk">{s.driver.fullName}</span>
                      <span className="num text-[10.5px] text-ash-dim">#{s.driver.number ?? '—'}</span>
                    </div>
                    <span className="text-[12px] text-ash">{s.constructor.shortName}</span>
                    <span className="num text-right text-[12px] text-ash">{s.wins}</span>
                    <span className="num text-right text-[12px] text-ash">{s.podiums}</span>
                    <span className="num text-right text-[12px] text-ash-dim">
                      {s.position === 1 ? '—' : `−${formatPoints(maxPoints - s.points)}`}
                    </span>
                    <div className="flex justify-end">
                      <SharedSparkline
                        values={s.pointsHistory}
                        maxPoints={maxPoints}
                        color={s.constructor.color}
                        width={82}
                        height={24}
                        dashed={dashed}
                      />
                    </div>
                    <span className="num text-right text-[13px] font-semibold text-chalk">
                      {formatPoints(s.points)}
                    </span>
                  </motion.button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
