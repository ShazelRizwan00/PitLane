import { SEASON, useConstructorStandings, useDriverStandings } from '@/api/hooks';
import { PageIntro } from '@/components/layout/PageIntro';
import { ActionButton, BarMeter, LoadingBlock, Panel, PanelHead, Sparkline, StateBlock, Tag } from '@/components/ui/kit';
import { Reveal } from '@/motion/Reveal';
import { formatPoints } from '@/lib/format';

export function TeamsPage() {
  const constructors = useConstructorStandings();
  const drivers = useDriverStandings();
  const standings = constructors.data?.standings ?? [];
  const totalPoints = standings.reduce((total, standing) => total + standing.points, 0) || 1;
  const leaderPoints = standings[0]?.points ?? 1;

  const driversByTeam = (constructorId: string) =>
    (drivers.data?.standings ?? []).filter((standing) => standing.constructor.id === constructorId);

  return (
    <div className="pb-24">
      <PageIntro
        eyebrow={`${SEASON} · Constructors' championship`}
        title="Eleven teams, one constructors' fight"
        description="Points, wins and podiums by constructor, with the share of the championship each team owns."
        meta={
          <>
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Teams</p>
              <p className="num text-xl text-chalk">{standings.length || '—'}</p>
            </div>
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Leader</p>
              <p className="num text-xl text-chalk">{standings[0]?.constructor.shortName ?? '—'}</p>
            </div>
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Margin</p>
              <p className="num text-xl text-chalk">
                {standings.length > 1
                  ? formatPoints((standings[0]?.points ?? 0) - (standings[1]?.points ?? 0))
                  : '—'}
              </p>
            </div>
          </>
        }
      />

      <div className="shell space-y-6">
        {constructors.isLoading ? <LoadingBlock label="Loading constructors" rows={6} /> : null}
        {constructors.isError ? (
          <Panel>
            <StateBlock
              tone="error"
              title="Constructors unavailable"
              message="The API could not reach the championship service."
              action={<ActionButton onClick={() => void constructors.refetch()}>Retry</ActionButton>}
            />
          </Panel>
        ) : null}

        {standings.length > 0 ? (
          <>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {standings.map((standing, index) => {
                const teamDrivers = driversByTeam(standing.constructor.id);
                const share = (standing.points / totalPoints) * 100;
                return (
                  <Reveal key={standing.constructor.id} delay={Math.min(index * 0.04, 0.24)}>
                    <Panel className="panel-hover relative h-full overflow-hidden">
                      <span
                        className="absolute inset-y-0 left-0 w-[3px]"
                        style={{ backgroundColor: standing.constructor.color }}
                        aria-hidden
                      />
                      <div className="p-5 pl-6">
                        <div className="flex items-start justify-between">
                          <div>
                            <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">
                              P{standing.position} · {standing.constructor.nationality}
                            </p>
                            <p className="display-sm mt-3 text-[1.35rem] text-chalk">{standing.constructor.name}</p>
                          </div>
                          {index === 0 ? <Tag tone="live">Leads</Tag> : <Tag>{`-${formatPoints(leaderPoints - standing.points)}`}</Tag>}
                        </div>

                        <div className="mt-5 flex items-end justify-between">
                          <div>
                            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Points</p>
                            <p className="num text-[28px] leading-none text-chalk">{formatPoints(standing.points)}</p>
                          </div>
                          <Sparkline values={standing.pointsHistory} color={standing.constructor.color} width={96} height={28} />
                        </div>

                        <div className="mt-4">
                          <div className="mb-1.5 flex items-center justify-between">
                            <span className="num text-[9px] uppercase tracking-[0.18em] text-ash-dim">Share of points</span>
                            <span className="num text-[10px] text-ash">{share.toFixed(1)}%</span>
                          </div>
                          <BarMeter value={standing.points} max={leaderPoints} color={standing.constructor.color} height={3} />
                        </div>

                        <div className="mt-5 grid grid-cols-3 gap-2 border-t border-line/70 pt-3">
                          {[
                            ['Wins', standing.wins],
                            ['Podiums', standing.podiums],
                            ['Drivers', teamDrivers.length],
                          ].map(([label, value]) => (
                            <div key={label}>
                              <p className="num text-[9px] uppercase tracking-[0.16em] text-ash-dim">{label}</p>
                              <p className="num text-[13px] text-chalk">{value}</p>
                            </div>
                          ))}
                        </div>

                        {teamDrivers.length > 0 ? (
                          <div className="mt-4 space-y-1">
                            {teamDrivers.map((driver) => (
                              <div key={driver.driver.id} className="flex items-baseline justify-between">
                                <span className="text-[12px] text-ash">{driver.driver.fullName}</span>
                                <span className="num text-[11px] text-chalk">{formatPoints(driver.points)}</span>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </Panel>
                  </Reveal>
                );
              })}
            </div>

            <Panel>
              <PanelHead index="TABLE" title="Constructor order" meta={`After round ${constructors.data?.round ?? '—'}`} />
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse">
                  <thead>
                    <tr className="border-b border-line">
                      {['Pos', 'Constructor', 'Nationality', 'Wins', 'Podiums', 'Gap', 'Points'].map((label, index) => (
                        <th
                          key={label}
                          className={`num px-3 py-2.5 text-[10px] uppercase tracking-[0.16em] text-ash-dim ${
                            index === 1 || index === 2 ? 'text-left' : 'text-right'
                          }`}
                        >
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((standing) => (
                      <tr key={standing.constructor.id} className="data-row border-b border-line/50">
                        <td className="num px-3 py-3 text-right text-[12px] text-chalk">{standing.position}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <span className="inline-block h-4 w-[2px]" style={{ backgroundColor: standing.constructor.color }} aria-hidden />
                            <span className="text-[13px] text-chalk">{standing.constructor.name}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[12px] text-ash-dim">{standing.constructor.nationality}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">{standing.wins}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">{standing.podiums}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">
                          {standing.position === 1 ? '—' : `-${formatPoints(leaderPoints - standing.points)}`}
                        </td>
                        <td className="num px-3 py-3 text-right text-[13px] text-chalk">{formatPoints(standing.points)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </>
        ) : null}
      </div>
    </div>
  );
}
