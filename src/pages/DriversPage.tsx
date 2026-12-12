import { useMemo } from 'react';
import { SEASON, useDriverStandings } from '@/api/hooks';
import { PointsChart } from '@/components/charts/PointsChart';
import { PageIntro } from '@/components/layout/PageIntro';
import { ActionButton, BarMeter, LoadingBlock, Panel, PanelHead, Sparkline, StateBlock } from '@/components/ui/kit';
import { Reveal } from '@/motion/Reveal';
import { formatPoints } from '@/lib/format';

export function DriversPage() {
  const drivers = useDriverStandings();
  const standings = drivers.data?.standings ?? [];
  const leaderPoints = standings[0]?.points ?? 1;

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

  return (
    <div className="pb-24">
      <PageIntro
        eyebrow={`${SEASON} · Drivers' championship`}
        title="Twenty-two drivers, one table"
        description="Official championship order with wins, podiums, points trajectory and the gap to the leader."
        meta={
          <>
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Leader</p>
              <p className="num text-xl text-chalk">{standings[0]?.driver.code ?? '—'}</p>
            </div>
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Points</p>
              <p className="num text-xl text-chalk">{standings[0] ? formatPoints(standings[0].points) : '—'}</p>
            </div>
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Round</p>
              <p className="num text-xl text-chalk">{drivers.data?.round ?? '—'}</p>
            </div>
          </>
        }
      />

      <div className="shell space-y-6">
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
            <Panel className="p-5 sm:p-6">
              <div className="mb-4 flex items-end justify-between">
                <div>
                  <p className="eyebrow">Points trajectory</p>
                  <p className="display-sm mt-2 text-chalk">Top five, round by round</p>
                </div>
                <span className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">
                  {drivers.data?.meta.stale ? 'STALE CACHE' : 'LIVE CACHE'}
                </span>
              </div>
              <PointsChart series={chartSeries} height={280} />
            </Panel>

            <Panel>
              <PanelHead index="P1—P22" title="Full classification" meta={`After round ${drivers.data?.round ?? '—'}`} />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse">
                  <thead>
                    <tr className="border-b border-line">
                      {['Pos', 'Driver', 'Team', 'Nationality', 'Wins', 'Podiums', 'Gap', 'Trend', 'Points'].map((label, index) => (
                        <th
                          key={label}
                          className={`num px-3 py-2.5 text-[10px] uppercase tracking-[0.16em] text-ash-dim ${
                            index === 1 || index === 2 || index === 3 ? 'text-left' : 'text-right'
                          }`}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((standing, index) => (
                      <tr key={standing.driver.id} className="data-row border-b border-line/50">
                        <td className="num px-3 py-3 text-right text-[12px] text-chalk">{standing.position}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="inline-block h-4 w-[2px]" style={{ backgroundColor: standing.constructor.color }} aria-hidden />
                            <span className="text-[13px] text-chalk">{standing.driver.fullName}</span>
                            <span className="num text-[10px] text-ash-dim">{standing.driver.number ?? '—'}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[12px] text-ash">{standing.constructor.shortName}</td>
                        <td className="px-3 py-3 text-[12px] text-ash-dim">{standing.driver.nationality}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">{standing.wins}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">{standing.podiums}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">
                          {index === 0 ? '—' : `-${formatPoints(leaderPoints - standing.points)}`}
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
                            <span className="w-12 text-right text-[13px] text-chalk">{formatPoints(standing.points)}</span>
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
                  <Panel className="panel-hover h-full p-5">
                    <div className="flex items-start justify-between">
                      <span className="num text-[42px] leading-none text-line-bright">{String(standing.position).padStart(2, '0')}</span>
                      <Sparkline values={standing.pointsHistory} color={standing.constructor.color} width={70} height={26} />
                    </div>
                    <p className="display-sm mt-4 text-[1.1rem] text-chalk">{standing.driver.fullName}</p>
                    <p className="num mt-1 text-[10px] uppercase tracking-[0.18em]" style={{ color: standing.constructor.color }}>
                      {standing.constructor.shortName}
                    </p>
                    <div className="mt-5 grid grid-cols-3 gap-2 border-t border-line/70 pt-3">
                      {[
                        ['Wins', standing.wins],
                        ['Podiums', standing.podiums],
                        ['Points', formatPoints(standing.points)],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <p className="num text-[9px] uppercase tracking-[0.16em] text-ash-dim">{label}</p>
                          <p className="num text-[13px] text-chalk">{value}</p>
                        </div>
                      ))}
                    </div>
                  </Panel>
                </Reveal>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
