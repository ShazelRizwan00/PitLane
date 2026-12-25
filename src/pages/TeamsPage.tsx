import { useReducedMotion } from 'motion/react';
import { Suspense, lazy, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SEASON, useConstructorStandings, useDriverStandings } from '@/api/hooks';
import { CircuitRibbon } from '@/components/ui/BroadcastWidgets';
import {
  ActionButton,
  BarMeter,
  LoadingBlock,
  Metric,
  Panel,
  Sparkline,
  StateBlock,
  Tag,
} from '@/components/ui/kit';
import { Reveal, Words } from '@/motion/Reveal';
import { formatPoints } from '@/lib/format';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';
import { useSelectedCar } from '@/scene/modelMode';

const TelemetryCarScene = lazy(() => import('@/scene/TelemetryCarScene'));

export function TeamsPage() {
  const reduce = useReducedMotion();
  const { carId, spec: activeCar } = useSelectedCar();
  const [searchParams, setSearchParams] = useSearchParams();
  const constructors = useConstructorStandings();
  const drivers = useDriverStandings();
  const standings = constructors.data?.standings ?? [];
  const totalPoints = standings.reduce((total, standing) => total + standing.points, 0) || 1;
  const leaderPoints = standings[0]?.points ?? 1;

  const teamParam = searchParams.get('team');
  const [selectedId, setSelectedId] = useState<string | null>(teamParam);

  useEffect(() => {
    if (teamParam) setSelectedId(teamParam);
  }, [teamParam]);

  const activeTeam =
    standings.find((s) => s.constructor.id === selectedId) ?? standings[0] ?? null;

  const selectTeam = (id: string) => {
    setSelectedId(id);
    const next = new URLSearchParams(searchParams);
    next.set('team', id);
    setSearchParams(next, { replace: true });
  };

  const driversByTeam = (constructorId: string) =>
    (drivers.data?.standings ?? []).filter((standing) => standing.constructor.id === constructorId);

  return (
    <div className="pb-24">
      {/* Full-Bleed Constructor Pit-Garage 3D Showcase */}
      <section className="relative overflow-hidden border-b border-line bg-ink pt-16">
        <div className="relative min-h-[480px] w-full">
          {activeTeam ? (
            <ViewportCanvasGate minHeight="480px" className="absolute inset-0">
              <Suspense fallback={null}>
                <TelemetryCarScene
                  mode="constructor"
                  carId={carId}
                  teamColor={activeTeam.constructor.color}
                  reducedMotion={Boolean(reduce)}
                />
              </Suspense>
            </ViewportCanvasGate>
          ) : null}

          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-ink/90 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-ink via-ink/85 to-transparent" />

          <div className="pointer-events-none relative z-10 flex min-h-[480px] flex-col justify-between py-8">
            <div className="shell flex flex-wrap items-start justify-between gap-6">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="inline-block h-3 w-[2px] bg-accent" aria-hidden />
                  <p className="eyebrow text-ash">{SEASON} Constructor Pit-Garage</p>
                </div>
                <h1 className="display mt-3 max-w-[16ch] text-[clamp(2rem,4.8vw,3.9rem)] leading-[0.92] text-chalk">
                  <Words text={activeTeam ? activeTeam.constructor.name : "Constructors' fight"} />
                </h1>
              </div>

              <span className="num rounded-[3px] border border-line bg-ink/80 px-3 py-1.5 text-[11px] font-medium text-ash">
                {activeCar.year} {activeCar.shortName} Garage
              </span>
            </div>

            {activeTeam ? (
              <div className="shell pointer-events-auto space-y-4">
                <CircuitRibbon
                  items={standings.map((s) => ({
                    key: s.constructor.id,
                    code: `P${s.position}`,
                    label: s.constructor.shortName,
                    badge: `${formatPoints(s.points)} pts`,
                  }))}
                  selectedKey={activeTeam.constructor.id}
                  onSelect={(key) => selectTeam(String(key))}
                  ariaLabel="Select constructor"
                />

                <div className="surface-console grid grid-cols-2 divide-y divide-line p-4 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                  <div className="pr-4">
                    <Metric label="Points" value={formatPoints(activeTeam.points)} />
                  </div>
                  <div className="pr-4 sm:pl-5">
                    <Metric label="Wins" value={activeTeam.wins} />
                  </div>
                  <div className="pr-4 sm:pl-5">
                    <Metric label="Podiums" value={activeTeam.podiums} />
                  </div>
                  <div className="sm:pl-5">
                    <Metric
                      label="Share"
                      value={`${((activeTeam.points / totalPoints) * 100).toFixed(1)}%`}
                      accent="#29b6ff"
                    />
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <div className="shell space-y-10 pt-10">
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

        {standings.length > 0 && activeTeam ? (
          <>
            <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {standings.map((standing, index) => {
                const teamDrivers = driversByTeam(standing.constructor.id);
                const share = (standing.points / totalPoints) * 100;
                const isSelected = standing.constructor.id === activeTeam.constructor.id;
                return (
                  <Reveal key={standing.constructor.id} delay={Math.min(index * 0.04, 0.24)}>
                    <button
                      type="button"
                      onClick={() => selectTeam(standing.constructor.id)}
                      className={`surface-card relative h-full w-full overflow-hidden p-5 pl-6 text-left transition-colors ${
                        isSelected ? 'border-chalk/50 bg-ink-soft' : 'hover:border-line-bright'
                      }`}
                    >
                      <span
                        className="absolute inset-y-0 left-0 w-[3px]"
                        style={{ backgroundColor: standing.constructor.color }}
                        aria-hidden
                      />
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="text-[11.5px] text-ash-dim">
                            P{standing.position} · {standing.constructor.nationality}
                          </p>
                          <p className="display-sm mt-2 text-chalk">
                            {standing.constructor.name}
                          </p>
                        </div>
                        {index === 0 ? (
                          <Tag tone="gold">Leader</Tag>
                        ) : (
                          <Tag>{`-${formatPoints(leaderPoints - standing.points)}`}</Tag>
                        )}
                      </div>

                      <div className="mt-5 flex items-end justify-between">
                        <div>
                          <p className="text-[11px] text-ash-dim">Points</p>
                          <p className="num text-[26px] font-medium leading-none text-chalk">
                            {formatPoints(standing.points)}
                          </p>
                        </div>
                        <Sparkline
                          values={standing.pointsHistory}
                          color={standing.constructor.color}
                          width={96}
                          height={28}
                        />
                      </div>

                      <div className="mt-4">
                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[11px] text-ash-dim">Share of points</span>
                          <span className="num text-[11px] text-ash">{share.toFixed(1)}%</span>
                        </div>
                        <BarMeter
                          value={standing.points}
                          max={leaderPoints}
                          color={standing.constructor.color}
                          height={3}
                        />
                      </div>

                      {teamDrivers.length > 0 ? (
                        <div className="mt-5 space-y-1 border-t border-line pt-3">
                          {teamDrivers.map((driver) => (
                            <div key={driver.driver.id} className="flex items-baseline justify-between">
                              <span className="text-[12.5px] text-ash">{driver.driver.fullName}</span>
                              <span className="num text-[11.5px] text-chalk">{formatPoints(driver.points)}</span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </button>
                  </Reveal>
                );
              })}
            </div>

            <div>
              <div className="mb-4 flex items-end justify-between border-b border-line pb-3">
                <p className="text-[13px] font-medium text-chalk">Constructor classification</p>
                <span className="num text-[11.5px] text-ash-dim">
                  After round {constructors.data?.round ?? '—'}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse">
                  <thead>
                    <tr className="border-b border-line">
                      {['Pos', 'Constructor', 'Nationality', 'Wins', 'Podiums', 'Gap', 'Points'].map(
                        (label, index) => (
                          <th
                            key={label}
                            className={`num px-3 py-2.5 text-[10px] uppercase tracking-[0.14em] text-ash-dim ${
                              index === 1 || index === 2 ? 'text-left' : 'text-right'
                            }`}
                          >
                            {label}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {standings.map((standing) => (
                      <tr
                        key={standing.constructor.id}
                        onClick={() => selectTeam(standing.constructor.id)}
                        className="data-row cursor-pointer border-b border-line/50"
                      >
                        <td className="num px-3 py-3 text-right text-[12px] text-chalk">
                          {standing.position}
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="inline-block h-4 w-[3px] rounded-full"
                              style={{ backgroundColor: standing.constructor.color }}
                              aria-hidden
                            />
                            <span className="text-[13px] font-medium text-chalk">{standing.constructor.name}</span>
                          </div>
                        </td>
                        <td className="px-3 py-3 text-[12px] text-ash-dim">
                          {standing.constructor.nationality}
                        </td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">{standing.wins}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">{standing.podiums}</td>
                        <td className="num px-3 py-3 text-right text-[12px] text-ash">
                          {standing.position === 1
                            ? '—'
                            : `-${formatPoints(leaderPoints - standing.points)}`}
                        </td>
                        <td className="num px-3 py-3 text-right text-[13px] font-medium text-chalk">
                          {formatPoints(standing.points)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
