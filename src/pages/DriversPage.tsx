import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SEASON, useDriverStandings } from '@/api/hooks';
import { PointsChart } from '@/components/charts/PointsChart';
import { PageIntro } from '@/components/layout/PageIntro';
import { DriverCompare } from '@/components/ui/DriverCompare';
import { ActionButton, BarMeter, LoadingBlock, Panel, PanelHead, Sparkline, StateBlock } from '@/components/ui/kit';
import { Reveal } from '@/motion/Reveal';
import { formatPoints } from '@/lib/format';

export function DriversPage() {
  const [searchParams] = useSearchParams();
  const compareParam = searchParams.get('compare');
  const drivers = useDriverStandings();
  const standings = drivers.data?.standings ?? [];
  const leaderPoints = standings[0]?.points ?? 1;
  const [query, setQuery] = useState('');

  const chartSeries = useMemo(
    () =>
      standings.slice(0, 5).map((standing) => ({
        id: standing.driver.id,
        label: standing.driver.code,
        color: standing.constructor.color,
        values: standing.pointsHistory,
      })),
    [standings]
  );

  const filteredStandings = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return standings;
    return standings.filter((s) =>
      `${s.driver.fullName} ${s.driver.code} ${s.constructor.shortName} ${s.driver.nationality}`
        .toLowerCase()
        .includes(term)
    );
  }, [standings, query]);

  return (
    <div className="pb-24">
      <PageIntro
        eyebrow={`${SEASON} Drivers' Championship`}
        title="Twenty-two drivers, one table"
        description="Official championship order with wins, podiums, points trajectory, and head-to-head telemetry."
        meta={
          <>
            <div>
              <p className="text-[11px] text-ash-dim">Leader</p>
              <p className="num text-xl font-medium text-chalk">{standings[0]?.driver.code ?? '—'}</p>
            </div>
            <div>
              <p className="text-[11px] text-ash-dim">Points</p>
              <p className="num text-xl font-medium text-gold">{standings[0] ? formatPoints(standings[0].points) : '—'}</p>
            </div>
            <div>
              <p className="text-[11px] text-ash-dim">Round</p>
              <p className="num text-xl font-medium text-chalk">{drivers.data?.round ?? '—'}</p>
            </div>
          </>
        }
      />

      <div className="shell space-y-8 pt-8">
        {drivers.isLoading ? <LoadingBlock label="Loading standings" rows={8} /> : null}
        {drivers.isError ? (
          <Panel>
            <StateBlock
              tone="error"
              title="Standings unavailable"
              message="The API could not reach the championship service."
              action={<ActionButton onClick={() => void drivers.refetch()}>Retry</ActionButton>}
            />
          </Panel>
        ) : null}

        {standings.length > 0 ? (
          <>
            <DriverCompare standings={standings} initialDriverId={compareParam} />

            <Panel className="p-5 sm:p-6">
              <div className="mb-4 flex items-end justify-between">
                <div>
                  <p className="eyebrow">Points trajectory</p>
                  <p className="display-sm mt-1 text-chalk">Top five, round by round</p>
                </div>
                <span className="num text-[11px] text-gold">
                  {drivers.data?.meta.stale ? 'Stale cache' : 'Live cache'}
                </span>
              </div>
              <PointsChart series={chartSeries} height={280} />
            </Panel>

            <Panel>
              <PanelHead
                index="P1–P22"
                title="Full classification"
                meta={`After round ${drivers.data?.round ?? '—'}`}
                action={
                  <label className="flex items-center gap-2 rounded-[4px] border border-line bg-ink px-3 py-1.5">
                    <Search className="size-3.5 text-ash-dim" />
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Filter driver or team…"
                      className="w-40 bg-transparent text-[12px] text-chalk outline-none placeholder:text-ash-dim"
                    />
                  </label>
                }
              />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse">
                  <thead>
                    <tr className="border-b border-line">
                      {['Pos', 'Driver', 'Team', 'Nationality', 'Wins', 'Podiums', 'Gap', 'Trend', 'Points'].map((label, index) => (
                        <th
                          key={label}
                          className={`num px-3 py-2.5 text-[10px] uppercase tracking-[0.14em] text-ash-dim ${
                            index === 1 || index === 2 || index === 3 ? 'text-left' : 'text-right'
                          }`}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStandings.map((standing) => (
                      <tr key={standing.driver.id} className="data-row border-b border-line/50">
                        <td className="num px-3 py-3 text-right text-[12px] text-chalk">{standing.position}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="inline-block h-4 w-[3px] rounded-full" style={{ backgroundColor: standing.constructor.color }} aria-hidden />
                            <span className="text-[13px] font-medium text-chalk">{standing.driver.fullName}</span>
                            <span className="num text-[10.5px] text-ash-dim">{standing.driver.number ?? '—'}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[12px] text-ash">{standing.constructor.shortName}</td>
                        <td className="px-3 py-3 text-[12px] text-ash-dim">{standing.driver.nationality}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">{standing.wins}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">{standing.podiums}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">
                          {standing.position === 1 ? '—' : `-${formatPoints(leaderPoints - standing.points)}`}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex justify-end">
                            <Sparkline values={standing.pointsHistory} color={standing.constructor.color} width={80} height={24} fill={false} />
                          </div>
                        </td>
                        <td className="num px-3 py-3 text-right">
                          <div className="flex items-center justify-end gap-3">
                            <div className="hidden w-16 sm:block">
                              <BarMeter value={standing.points} max={leaderPoints} color={standing.constructor.color} height={3} />
                            </div>
                            <span className="w-12 text-right text-[13px] font-medium text-chalk">{formatPoints(standing.points)}</span>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {standings.slice(0, 6).map((standing, index) => (
                <Reveal key={`card-${standing.driver.id}`} delay={index * 0.04}>
                  <div className="surface-card h-full p-5 hover:border-line-bright">
                    <div className="flex items-start justify-between">
                      <span className="num text-[36px] font-semibold leading-none text-line-bright">
                        {String(standing.position).padStart(2, '0')}
                      </span>
                      <Sparkline values={standing.pointsHistory} color={standing.constructor.color} width={70} height={26} />
                    </div>
                    <p className="display-sm mt-4 text-chalk">{standing.driver.fullName}</p>
                    <p className="mt-1 text-[12px] font-medium" style={{ color: standing.constructor.color }}>
                      {standing.constructor.shortName}
                    </p>
                    <div className="mt-5 grid grid-cols-3 gap-2 border-t border-line pt-3">
                      {[
                        ['Wins', standing.wins],
                        ['Podiums', standing.podiums],
                        ['Points', formatPoints(standing.points)],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <p className="text-[11px] text-ash-dim">{label}</p>
                          <p className="num text-[13.5px] font-medium text-chalk">{value}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
