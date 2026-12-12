import { motion, useReducedMotion } from 'motion/react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import type { RaceResult } from '@shared/schemas';
import {
  SEASON,
  useCalendar,
  useConstructorStandings,
  useDriverStandings,
  usePrediction,
  useSeasonResults,
  useSeasonStats,
  useSessions,
} from '@/api/hooks';
import { PointsChart } from '@/components/charts/PointsChart';
import { HeroStage } from '@/components/hero/HeroStage';
import { SectionHeading } from '@/components/layout/SectionHeading';
import { VelocityMarquee } from '@/components/layout/Atmosphere';
import { ActionButton, BarMeter, LoadingBlock, Metric, Panel, PanelHead, Sparkline, StateBlock, Tag, TeamChip } from '@/components/ui/kit';
import { Reveal, RevealItem, Stagger } from '@/motion/Reveal';
import { formatDateTime, formatPoints, relativeTime } from '@/lib/format';
import { pickDefaultSession } from '@/lib/sessions';

function ResultTable({ results, limit = 10 }: { results: RaceResult[]; limit?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            {['Pos', 'Driver', 'Team', 'Grid', 'Laps', 'Time / status', 'Pts'].map((label, index) => (
              <th
                key={label}
                className={`${index === 0 || index >= 3 ? 'text-right' : 'text-left'} num px-3 py-2.5 text-[10px] uppercase tracking-[0.16em] text-ash-dim`}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {results.slice(0, limit).map((result) => (
            <tr key={`${result.position}-${result.driver.id}`} className="data-row border-b border-line/50">
              <td className="num px-3 py-2.5 text-right text-chalk">{String(result.position).padStart(2, '0')}</td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <span className="inline-block h-4 w-[2px]" style={{ backgroundColor: result.constructor.color }} aria-hidden />
                  <span className="text-[13px] text-chalk">{result.driver.fullName}</span>
                  <span className="num text-[10px] text-ash-dim">{result.driver.code}</span>
                  {result.fastestLapRank === 1 ? <Tag tone="muted">FL</Tag> : null}
                </div>
              </td>
              <td className="px-3 py-2.5 text-[12px] text-ash">{result.constructor.shortName}</td>
              <td className="num px-3 py-2.5 text-right text-[12px] text-ash">{result.grid || 'PL'}</td>
              <td className="num px-3 py-2.5 text-right text-[12px] text-ash">{result.laps}</td>
              <td className="num px-3 py-2.5 text-right text-[12px] text-chalk">
                {result.timeFormatted ?? result.status}
              </td>
              <td className="num px-3 py-2.5 text-right text-[12px] text-chalk">{formatPoints(result.points)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HomePage() {
  const reduce = useReducedMotion();
  const calendar = useCalendar();
  const drivers = useDriverStandings();
  const constructors = useConstructorStandings();
  const stats = useSeasonStats();
  const seasonResults = useSeasonResults();
  const sessions = useSessions();
  const sessionsList = sessions.data?.sessions ?? [];

  const rounds = calendar.data?.rounds ?? [];

  const nextRace = useMemo(() => {
    const now = Date.now();
    return [...rounds]
      .filter((race) => new Date(race.isoDateTime).getTime() > now)
      .sort((a, b) => a.isoDateTime.localeCompare(b.isoDateTime))[0];
  }, [rounds]);

  const lastRound = useMemo(() => {
    const classified = [...(seasonResults.data?.rounds ?? [])]
      .filter((round) => round.results.length > 0)
      .sort((a, b) => b.round - a.round);
    const latest = classified[0];
    if (!latest) return null;
    const race = rounds.find((candidate) => candidate.round === latest.round);
    return { ...latest, race };
  }, [seasonResults.data, rounds]);

  const prediction = usePrediction(SEASON, nextRace?.round ?? null);
  const standings = drivers.data?.standings ?? [];
  const leader = standings[0];
  const runnerUp = standings[1];
  const topThree = standings.slice(0, 3);
  const latestSession = pickDefaultSession(sessionsList);
  const maxPoints = standings[0]?.points ?? 1;

  const pointsSeries = useMemo(() => {
    return topThree.map((standing) => ({
      id: standing.driver.id,
      label: standing.driver.code,
      color: standing.constructor.color,
      values: standing.pointsHistory,
    }));
  }, [topThree]);

  const fastestLap = useMemo(() => {
    const roundsWithResults = seasonResults.data?.rounds ?? [];
    for (let index = roundsWithResults.length - 1; index >= 0; index -= 1) {
      const round = roundsWithResults[index];
      const holder = round?.results.find((result) => result.fastestLapRank === 1);
      if (round && holder) return { round: round.round, driver: holder.driver, time: holder.fastestLapTime };
    }
    return null;
  }, [seasonResults.data]);

  return (
    <div>
      <HeroStage
        leader={leader}
        runnerUp={runnerUp}
        nextRace={nextRace}
        season={SEASON}
        racesCompleted={stats.data?.stats.racesCompleted ?? 0}
        racesScheduled={stats.data?.stats.racesScheduled ?? rounds.length}
        fastestLap={fastestLap ? { code: fastestLap.driver.code, time: fastestLap.time ?? null } : null}
        titleMargin={stats.data?.stats.driverTitleMargin ?? 0}
        mostWins={stats.data?.stats.mostWins ?? null}
      />

      <div className="shell relative z-10 -mt-[1px] space-y-24 pb-10 pt-16">
        {/* 01 — Championship */}
        <section id="championship">
          <SectionHeading
            index="01"
            eyebrow="Drivers' championship"
            title="A season measured in tenths"
            description="Cumulative points, gaps to the leader, and the shape of each title fight."
            action={
              <Link to="/drivers" className="num text-[11px] uppercase tracking-[0.2em] text-ash transition-colors hover:text-chalk">
                Full standings →
              </Link>
            }
          />

          {drivers.isLoading ? <LoadingBlock label="Loading championship" rows={5} /> : null}
          {drivers.isError ? (
            <Panel>
              <StateBlock
                tone="error"
                title="Championship unavailable"
                message="The API could not reach the standings service. Existing cached data will appear on retry."
                action={<ActionButton onClick={() => void drivers.refetch()}>Retry standings</ActionButton>}
              />
            </Panel>
          ) : null}

          {standings.length > 0 ? (
            <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
              <Stagger className="grid gap-4 sm:grid-cols-3">
                {topThree.map((standing, index) => (
                  <RevealItem key={standing.driver.id}>
                    <Panel className="panel-hover h-full p-5">
                      <div className="flex items-start justify-between">
                        <span className="num text-[11px] uppercase tracking-[0.2em] text-ash-dim">
                          P{standing.position}
                        </span>
                        {index === 0 ? <Tag tone="live">Leader</Tag> : <Tag>{`+${formatPoints(standing.points - (leader?.points ?? 0))}`}</Tag>}
                      </div>
                      <p className="display-sm mt-5 text-[1.35rem] leading-tight text-chalk">{standing.driver.fullName}</p>
                      <p className="mt-2 flex items-center gap-2">
                        <TeamChip color={standing.constructor.color} label={standing.constructor.shortName} />
                      </p>
                      <div className="mt-6 flex items-end justify-between">
                        <div>
                          <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Points</p>
                          <p className="num text-2xl text-chalk">{formatPoints(standing.points)}</p>
                        </div>
                        <Sparkline values={standing.pointsHistory} color={standing.constructor.color} width={92} height={30} />
                      </div>
                      <div className="mt-4 flex items-center gap-4">
                        <span className="num text-[10px] uppercase tracking-[0.16em] text-ash-dim">Wins {standing.wins}</span>
                        <span className="num text-[10px] uppercase tracking-[0.16em] text-ash-dim">Podiums {standing.podiums}</span>
                      </div>
                    </Panel>
                  </RevealItem>
                ))}
              </Stagger>

              <Panel>
                <PanelHead index="P1—P10" title="Standings" meta={drivers.data?.meta.stale ? 'STALE' : `${SEASON}`} />
                <div className="divide-y divide-line/60">
                  {standings.slice(0, 10).map((standing) => (
                    <div key={standing.driver.id} className="data-row relative flex items-center gap-3 overflow-hidden px-5 py-2.5">
                      <motion.span
                        className="pointer-events-none absolute inset-y-0 left-0 w-full bg-white/[0.045]"
                        style={{ originX: 0 }}
                        initial={reduce ? false : { scaleX: 0 }}
                        whileInView={reduce ? undefined : { scaleX: Math.max(0.02, standing.points / maxPoints) }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.9, delay: 0.05 * (standing.position - 1), ease: [0.16, 1, 0.3, 1] }}
                        aria-hidden
                      />
                      <span className="num relative w-6 text-right text-[11px] text-ash-dim">{standing.position}</span>
                      <span className="relative inline-block h-3.5 w-[2px]" style={{ backgroundColor: standing.constructor.color }} aria-hidden />
                      <span className="relative flex-1 truncate text-[12.5px] text-chalk">{standing.driver.fullName}</span>
                      <span className="num relative w-14 text-right text-[11px] text-ash">
                        -{formatPoints((maxPoints - standing.points) || 0)}
                      </span>
                      <span className="num relative w-12 text-right text-[12px] text-chalk">{formatPoints(standing.points)}</span>
                    </div>
                  ))}
                </div>
              </Panel>
            </div>
          ) : null}

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Races completed', value: stats.data?.stats.racesCompleted ?? '—', hint: `of ${stats.data?.stats.racesScheduled ?? '—'} scheduled` },
              { label: 'Different winners', value: stats.data?.stats.differentWinners ?? '—', hint: 'across the season' },
              { label: 'Title margin', value: stats.data ? formatPoints(stats.data.stats.driverTitleMargin) : '—', hint: 'P1 over P2' },
              { label: 'Fastest laps', value: stats.data?.stats.fastestLaps ?? '—', hint: fastestLap ? `${fastestLap.driver.code} · ${fastestLap.time}` : 'recorded' },
            ].map((item) => (
              <Reveal key={item.label}>
                <Panel className="h-full p-5">
                  <Metric label={item.label} value={item.value} hint={item.hint} />
                </Panel>
              </Reveal>
            ))}
          </div>
        </section>

        {/* 02 — Title fight chart */}
        <section id="trajectory">
          <SectionHeading
            index="02"
            eyebrow="Title trajectory"
            title="How the gap was built"
            description="Cumulative points per completed round. The line is the argument — no smoothing, no interpolation."
          />
          <Panel className="p-5 sm:p-6">
            {pointsSeries.some((series) => series.values.length > 1) ? (
              <PointsChart series={pointsSeries} />
            ) : (
              <LoadingBlock label="Waiting for more rounds" rows={3} />
            )}
          </Panel>
        </section>

        {/* 03 — Last race */}
        <section id="last-race">
          <SectionHeading
            index="03"
            eyebrow="Most recent classification"
            title={lastRound ? lastRound.raceName : 'Awaiting the first chequered flag'}
            description={lastRound?.race ? `${lastRound.race.circuit.name} · ${formatDateTime(lastRound.race.isoDateTime)} UTC` : undefined}
            action={
              <Link
                to={lastRound ? `/results?round=${lastRound.round}` : '/results'}
                className="num text-[11px] uppercase tracking-[0.2em] text-ash transition-colors hover:text-chalk"
              >
                Full classification →
              </Link>
            }
          />
          <Panel>
            {lastRound && lastRound.results.length > 0 ? (
              <ResultTable results={lastRound.results} />
            ) : (
              <StateBlock
                title="No classification yet"
                message="This round has no published result. The table fills automatically once classification data lands."
              />
            )}
          </Panel>
        </section>

        {/* 04 — Calendar rail */}
        <section id="calendar">
          <SectionHeading
            index="04"
            eyebrow="Season calendar"
            title="What is coming next"
            action={
              <Link to="/races" className="num text-[11px] uppercase tracking-[0.2em] text-ash transition-colors hover:text-chalk">
                All rounds →
              </Link>
            }
          />
          <div className="grid gap-4 md:grid-cols-3">
            {rounds
              .filter((race) => new Date(race.isoDateTime).getTime() > Date.now())
              .slice(0, 3)
              .map((race, index) => (
                <Reveal key={race.round} delay={index * 0.05}>
                  <Panel className="panel-hover h-full p-5">
                    <div className="flex items-center justify-between">
                      <span className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">
                        Round {String(race.round).padStart(2, '0')}
                      </span>
                      {race.hasSprint ? <Tag color="#ffb454">Sprint</Tag> : <Tag tone="muted">GP</Tag>}
                    </div>
                    <p className="display-sm mt-5 text-[1.15rem] text-chalk">{race.name}</p>
                    <p className="mt-2 text-[12px] text-ash">
                      {race.circuit.locality}, {race.circuit.country}
                    </p>
                    <p className="num mt-6 text-[11px] uppercase tracking-[0.16em] text-ash-dim">
                      {formatDateTime(race.isoDateTime)} UTC
                    </p>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {race.sessions.slice(-3).map((session) => (
                        <span key={session.name} className="num border border-line px-1.5 py-0.5 text-[9px] uppercase tracking-[0.12em] text-ash-dim">
                          {session.name}
                        </span>
                      ))}
                    </div>
                  </Panel>
                </Reveal>
              ))}
            {rounds.filter((race) => new Date(race.isoDateTime).getTime() > Date.now()).length === 0 ? (
              <Panel className="md:col-span-3">
                <StateBlock title="Season complete" message="Every round on this calendar has run. Results and telemetry remain available." />
              </Panel>
            ) : null}
          </div>
        </section>

        {/* 05 — Live timing */}
        <section id="telemetry">
          <SectionHeading
            index="05"
            eyebrow="Session telemetry"
            title="The last session, frame by frame"
            description="Sector-by-sector laps, a speed trace, stint strategy and track conditions — pulled from OpenF1 through the PitLane cache."
            action={
              <Link to="/live" className="num text-[11px] uppercase tracking-[0.2em] text-ash transition-colors hover:text-chalk">
                Open live timing →
              </Link>
            }
          />
          <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
            <Panel>
              <PanelHead
                index="LATEST"
                title={latestSession ? `${latestSession.circuitShortName} · ${latestSession.name}` : 'Session feed'}
                meta={latestSession ? relativeTime(latestSession.dateStart) : undefined}
              />
              {sessions.isLoading ? <LoadingBlock label="Loading sessions" rows={4} /> : null}
              {sessions.isError ? (
                <StateBlock
                  tone="error"
                  title="Telemetry feed unavailable"
                  message="OpenF1 did not answer. Cached sessions will still render if they exist."
                  action={<ActionButton onClick={() => void sessions.refetch()}>Retry feed</ActionButton>}
                />
              ) : null}
              {sessionsList.length > 0 ? (
                <div className="divide-y divide-line/60">
                  {sessionsList.slice(0, 5).map((session) => (
                    <Link
                      key={session.sessionKey}
                      to={`/live?session=${session.sessionKey}`}
                      className="data-row flex items-center justify-between gap-4 px-5 py-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] text-chalk">
                          {session.circuitShortName} · {session.name}
                        </p>
                        <p className="num mt-0.5 text-[10px] uppercase tracking-[0.16em] text-ash-dim">
                          {session.type} · {session.countryName}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        {session.isLive ? <Tag tone="live">Live</Tag> : <Tag tone="muted">Replay</Tag>}
                        <span className="num text-[11px] text-ash">{relativeTime(session.dateStart)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : null}
            </Panel>

            <Panel className="p-5">
              <p className="eyebrow">How the data moves</p>
              <div className="mt-4 space-y-3">
                {[
                  ['01', 'OpenF1 + Jolpica', 'Upstream timing and classification services.'],
                  ['02', 'PitLane API', 'Normalises, validates with shared zod contracts, caches with TTL.'],
                  ['03', 'This interface', 'Polls the cache. Stale data is labelled, never invented.'],
                ].map(([index, title, detail]) => (
                  <div key={index} className="border-l border-line pl-4">
                    <p className="num text-[10px] tracking-[0.2em] text-ash-dim">{index}</p>
                    <p className="mt-1 text-[13px] text-chalk">{title}</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-ash">{detail}</p>
                  </div>
                ))}
              </div>
              <div className="hairline mt-6 pt-4">
                <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">
                  Free tier · latest published session
                </p>
                <p className="mt-2 text-[12px] leading-relaxed text-ash">
                  True real-time requires an OpenF1 subscription key. Without one the page replays the most
                  recent completed session and says so.
                </p>
              </div>
            </Panel>
          </div>
        </section>

        {/* 06 — Prediction teaser */}
        <section id="prediction">
          <SectionHeading
            index="06"
            eyebrow="Prediction"
            title={nextRace ? `Model view · ${nextRace.name}` : 'Model view'}
            description="Served by the PitLane prediction gateway. The built-in baseline is labelled; connect a model and the numbers change without touching the interface."
            action={
              <Link to="/predictions" className="num text-[11px] uppercase tracking-[0.2em] text-ash transition-colors hover:text-chalk">
                Prediction hub →
              </Link>
            }
          />
          <Panel>
            <PanelHead
              index="RACE"
              title={prediction.data?.prediction ? 'Win probability' : 'No model connected'}
              meta={prediction.data?.provider.isMock ? 'BASELINE HEURISTIC' : prediction.data?.provider.label}
            />
            {prediction.isLoading ? <LoadingBlock label="Scoring the grid" rows={5} /> : null}
            {prediction.isError ? (
              <StateBlock
                tone="error"
                title="Prediction unavailable"
                message="The gateway could not produce a prediction for this round."
                action={<ActionButton onClick={() => void prediction.refetch()}>Retry</ActionButton>}
              />
            ) : null}
            {prediction.data?.prediction ? (
              <div className="divide-y divide-line/60">
                {prediction.data.prediction.entries.slice(0, 6).map((entry, index) => (
                  <div key={entry.driverId} className="flex items-center gap-4 px-5 py-3">
                    <span className="num w-6 text-right text-[11px] text-ash-dim">{index + 1}</span>
                    <span className="num w-10 text-[12px] text-chalk">{entry.code}</span>
                    <div className="flex-1">
                      <BarMeter
                        value={entry.winProbability * 100}
                        max={100}
                        color={index === 0 ? '#ff2d1c' : '#f4f4f2'}
                        delay={index * 0.04}
                      />
                    </div>
                    <span className="num w-14 text-right text-[12px] text-chalk">
                      {(entry.winProbability * 100).toFixed(1)}%
                    </span>
                    <span className="num hidden w-20 text-right text-[10px] uppercase tracking-[0.14em] text-ash-dim sm:block">
                      {entry.expectedPosition.toFixed(0)} exp
                    </span>
                  </div>
                ))}
                <div className="px-5 py-4">
                  <p className="text-[11.5px] leading-relaxed text-ash">{prediction.data.message}</p>
                </div>
              </div>
            ) : null}
          </Panel>
        </section>

        {/* Season micro-marquee */}
        <section aria-hidden className="overflow-hidden border-y border-line py-4">
          <VelocityMarquee className="marquee-track gap-10">
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 items-center gap-10">
                {constructors.data?.standings.slice(0, 11).map((standing) => (
                  <span key={`${copy}-${standing.constructor.id}`} className="flex items-center gap-3">
                    <span className="inline-block h-[2px] w-6" style={{ backgroundColor: standing.constructor.color }} />
                    <span className="num text-[11px] uppercase tracking-[0.22em] text-ash">
                      {standing.constructor.shortName}
                    </span>
                    <span className="num text-[11px] text-ash-dim">{formatPoints(standing.points)}</span>
                  </span>
                ))}
              </div>
            ))}
          </VelocityMarquee>
        </section>

        <Reveal>
          <div className="flex flex-col items-start justify-between gap-6 border-t border-line pt-8 sm:flex-row sm:items-center">
            <p className="display max-w-lg text-[clamp(1.6rem,3.2vw,2.6rem)] text-chalk">
              Built for the tenth that decides the title.
            </p>
            <motion.div
              className="flex items-center gap-3"
              animate={reduce ? undefined : { opacity: [1, 0.6, 1] }}
              transition={{ duration: 4, repeat: Infinity }}
            >
              <span className="num text-[10px] uppercase tracking-[0.22em] text-ash-dim">Fastest lap</span>
              <span className="num text-[13px] text-chalk">
                {fastestLap ? `${fastestLap.driver.code} · ${fastestLap.time ?? '—'}` : '—'}
              </span>
            </motion.div>
          </div>
        </Reveal>
      </div>
    </div>
  );
}
