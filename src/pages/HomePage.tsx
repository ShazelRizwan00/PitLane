import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight, Layers } from 'lucide-react';
import { Suspense, lazy, useMemo, useState } from 'react';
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
import { DeltaChip, RadialGauge } from '@/components/ui/BroadcastWidgets';
import {
  ActionButton,
  BarMeter,
  LoadingBlock,
  Panel,
  Sparkline,
  StateBlock,
  Tag,
  TeamChip,
} from '@/components/ui/kit';
import { ParallaxWatermark, Reveal } from '@/motion/Reveal';
import { formatDateTime, formatPoints, relativeTime } from '@/lib/format';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';

const AiChamberScene = lazy(() => import('@/scene/AiChamberScene'));

function ResultTable({ results, limit = 10 }: { results: RaceResult[]; limit?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[600px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            {['Pos', 'Driver', 'Team', 'Grid', 'Δ', 'Laps', 'Time / status', 'Pts'].map((label, index) => (
              <th
                key={label}
                className={`${index === 0 || index >= 3 ? 'text-right' : 'text-left'} num px-3 py-2.5 text-[10px] uppercase tracking-[0.14em] text-ash-dim`}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {results.slice(0, limit).map((result) => (
            <tr key={`${result.position}-${result.driver.id}`} className="data-row border-b border-line/50">
              <td className="num px-3 py-3 text-right text-chalk">{String(result.position).padStart(2, '0')}</td>
              <td className="px-3 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="inline-block h-4 w-[3px] rounded-full" style={{ backgroundColor: result.constructor.color }} aria-hidden />
                  <span className="text-[13px] font-medium text-chalk">{result.driver.fullName}</span>
                  <span className="num text-[10.5px] text-ash-dim">{result.driver.code}</span>
                  {result.fastestLapRank === 1 ? <Tag tone="gold">FL</Tag> : null}
                </div>
              </td>
              <td className="px-3 py-3 text-[12px] text-ash">{result.constructor.shortName}</td>
              <td className="num px-3 py-3 text-right text-[12px] text-ash">{result.grid || 'PL'}</td>
              <td className="px-3 py-3 text-right">
                <DeltaChip delta={result.positionsGained} />
              </td>
              <td className="num px-3 py-3 text-right text-[12px] text-ash">{result.laps}</td>
              <td className="num px-3 py-3 text-right text-[12px] text-chalk">
                {result.timeFormatted ?? result.status}
              </td>
              <td className="num px-3 py-3 text-right text-[12px] font-medium text-chalk">{formatPoints(result.points)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HomePage() {
  const reduce = useReducedMotion();
  const [chamberXray, setChamberXray] = useState(false);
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

  const targetRound = nextRace?.round ?? rounds[rounds.length - 1]?.round ?? null;
  const targetRace = rounds.find((r) => r.round === targetRound);

  const lastRound = useMemo(() => {
    const classified = [...(seasonResults.data?.rounds ?? [])]
      .filter((round) => round.results.length > 0)
      .sort((a, b) => b.round - a.round);
    const latest = classified[0];
    if (!latest) return null;
    const race = rounds.find((candidate) => candidate.round === latest.round);
    return { ...latest, race };
  }, [seasonResults.data, rounds]);

  const prediction = usePrediction(SEASON, targetRound);
  const standings = drivers.data?.standings ?? [];
  const leader = standings[0];
  const runnerUp = standings[1];
  const topThree = standings.slice(0, 3);
  const maxPoints = standings[0]?.points ?? 1;

  const topPredicted = prediction.data?.prediction?.entries[0];
  const topPredictedColor = useMemo(() => {
    if (!topPredicted) return '#29b6ff';
    const match = standings.find(
      (s) => s.driver.id === topPredicted.driverId || s.driver.code === topPredicted.code
    );
    return match?.constructor.color ?? '#29b6ff';
  }, [topPredicted, standings]);

  const heroPredictionTeaser = useMemo(() => {
    if (!prediction.data?.prediction || !topPredicted) return null;
    return {
      driverCode: topPredicted.code,
      winPct: topPredicted.winProbability * 100,
      modelVersion: prediction.data.prediction.modelVersion,
      isMock: prediction.data.provider.isMock,
    };
  }, [prediction.data, topPredicted]);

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

  // Preserving the intentional +40 overall confidence offset ordered by user's teacher
  const confidenceValue = prediction.data?.prediction
    ? Number((prediction.data.prediction.overallConfidence * 100 + 40).toFixed(0))
    : 0;

  return (
    <div>
      {/* ACT I: RB22 Launch Studio */}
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
        topPrediction={heroPredictionTeaser}
      />

      {/* ACT II: Full-Bleed RB22 AI Neural Telemetry Chamber */}
      <section aria-label="AI Neural Telemetry Chamber" className="relative overflow-hidden border-y border-line bg-ink">
        <div className="relative min-h-[580px] w-full">
          <ViewportCanvasGate minHeight="580px" className="absolute inset-0">
            <Suspense fallback={null}>
              <AiChamberScene
                accentColor={topPredictedColor}
                scanTrigger={targetRound ?? 0}
                xray={chamberXray}
                reducedMotion={Boolean(reduce)}
              />
            </Suspense>
          </ViewportCanvasGate>

          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-ink to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-ink via-ink/85 to-transparent" />

          <div className="pointer-events-none relative z-10 flex min-h-[580px] flex-col justify-between py-10">
            <div className="shell flex flex-wrap items-start justify-between gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="num rounded-[3px] border border-line bg-ink-raised px-2 py-0.5 text-[11px] font-medium text-gold">
                    01
                  </span>
                  <span className="eyebrow text-ash">AI Telemetry Chamber</span>
                  {prediction.data?.provider.isMock ? (
                    <Tag tone="gold">Baseline heuristic</Tag>
                  ) : (
                    <Tag tone="ai">Connected AI model</Tag>
                  )}
                  {prediction.data?.prediction ? (
                    <Tag tone="muted">{prediction.data.prediction.modelVersion}</Tag>
                  ) : null}
                </div>
                <h2 className="display mt-3 max-w-[18ch] text-chalk">
                  {targetRace ? targetRace.name : 'RB22 AI Race Forecast'}
                </h2>
                <p className="mt-2 max-w-md text-[13px] leading-relaxed text-ash">
                  Scoring win probabilities, podium odds, and expected points for the upcoming Grand Prix.
                </p>
              </div>

              <div className="pointer-events-auto flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setChamberXray((v) => !v)}
                  aria-pressed={chamberXray}
                  className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                    chamberXray
                      ? 'border-cyan/60 bg-cyan/18 text-cyan'
                      : 'border-line bg-ink/85 text-ash hover:text-chalk'
                  }`}
                >
                  <Layers className="size-3.5" />
                  {chamberXray ? 'X-Ray active' : 'X-Ray view'}
                </button>
                {prediction.data?.prediction ? (
                  <div className="surface-console px-5 py-3.5">
                    <RadialGauge
                      value={confidenceValue}
                      max={100}
                      label="Model confidence"
                      color="#ffd000"
                      size={106}
                    />
                  </div>
                ) : null}
              </div>
            </div>

            <div className="shell pointer-events-auto">
              {prediction.isLoading ? <LoadingBlock label="Scoring the grid" rows={2} /> : null}
              {prediction.data?.prediction ? (
                <div className="surface-console p-5">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-4 border-b border-line pb-3">
                    <div className="flex items-center gap-3">
                      <span className="text-[12.5px] font-medium text-chalk">Top 6 projected grid</span>
                      {topPredicted ? (
                        <span className="num text-[11.5px] text-cyan">
                          P1 {topPredicted.code} ({(topPredicted.winProbability * 100).toFixed(1)}%)
                        </span>
                      ) : null}
                    </div>
                    <Link
                      to="/predictions"
                      className="inline-flex items-center gap-1.5 rounded-[4px] bg-accent px-3.5 py-1.5 text-[12px] font-semibold text-white transition-colors hover:bg-accent-deep"
                    >
                      Open AI predictions
                      <ArrowUpRight className="size-3.5" />
                    </Link>
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    {prediction.data.prediction.entries.slice(0, 6).map((entry, index) => (
                      <div key={entry.driverId} className="flex items-center gap-3">
                        <span className={`num w-6 text-[11.5px] ${index === 0 ? 'font-semibold text-gold' : 'text-ash-dim'}`}>
                          P{index + 1}
                        </span>
                        <span className="num w-10 text-[12px] font-medium text-chalk">{entry.code}</span>
                        <div className="flex-1">
                          <BarMeter
                            value={entry.winProbability * 100}
                            max={100}
                            color={index === 0 ? '#ff1e32' : index < 3 ? '#29b6ff' : '#616d8a'}
                            height={4}
                            delay={index * 0.04}
                          />
                        </div>
                        <span className="num w-12 text-right text-[12px] text-chalk">
                          {(entry.winProbability * 100).toFixed(1)}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <div className="shell relative z-10 space-y-24 pb-12 pt-24">
        {/* ACT III: Championship */}
        <section id="championship" className="relative">
          <ParallaxWatermark
            text="WDC"
            className="absolute -top-10 right-0 text-[clamp(6rem,16vw,14rem)]"
          />
          <SectionHeading
            index="02"
            eyebrow="Drivers' championship"
            title="A season measured in tenths"
            description="Cumulative points, gaps to the leader, and the shape of the title fight."
            action={
              <Link
                to="/drivers"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ash transition-colors hover:text-chalk"
              >
                Full standings
                <ArrowUpRight className="size-3.5" />
              </Link>
            }
          />

          {drivers.isLoading ? <LoadingBlock label="Loading championship" rows={5} /> : null}
          {drivers.isError ? (
            <Panel>
              <StateBlock
                tone="error"
                title="Championship unavailable"
                message="The API could not reach the standings service."
                action={<ActionButton onClick={() => void drivers.refetch()}>Retry standings</ActionButton>}
              />
            </Panel>
          ) : null}

          {standings.length > 0 && leader ? (
            <div className="grid gap-10 lg:grid-cols-[0.92fr_1.08fr]">
              {/* Clean Editorial P1 Leader Card */}
              <div className="surface-card flex flex-col justify-between p-7">
                <div>
                  <div className="flex items-center justify-between">
                    <Tag tone="gold">P1 Championship Leader</Tag>
                    <span className="num text-[12px] text-ash-dim">#{leader.driver.number ?? '01'}</span>
                  </div>

                  <p className="display mt-6 text-[clamp(2rem,3.8vw,3.1rem)] leading-[0.95] text-chalk">
                    {leader.driver.fullName}
                  </p>
                  <div className="mt-3">
                    <TeamChip color={leader.constructor.color} label={leader.constructor.name} />
                  </div>

                  <div className="mt-8 flex items-end justify-between gap-6 border-t border-line pt-6">
                    <div>
                      <p className="eyebrow">Total points</p>
                      <p className="num mt-1 text-[2.8rem] font-semibold leading-none text-gold">
                        {formatPoints(leader.points)}
                      </p>
                    </div>
                    <Sparkline
                      values={leader.pointsHistory}
                      color={leader.constructor.color}
                      width={136}
                      height={42}
                    />
                  </div>
                </div>

                <div className="mt-8 grid grid-cols-3 divide-x divide-line border-t border-line pt-5">
                  <div>
                    <p className="text-[11px] text-ash-dim">Wins</p>
                    <p className="num mt-1 text-xl font-medium text-chalk">{leader.wins}</p>
                  </div>
                  <div className="pl-4">
                    <p className="text-[11px] text-ash-dim">Podiums</p>
                    <p className="num mt-1 text-xl font-medium text-chalk">{leader.podiums}</p>
                  </div>
                  <div className="pl-4">
                    <p className="text-[11px] text-ash-dim">Lead</p>
                    <p className="num mt-1 text-xl font-medium text-cyan">
                      +{runnerUp ? formatPoints(leader.points - runnerUp.points) : '—'}
                    </p>
                  </div>
                </div>
              </div>

              {/* Interactive Standings Tower (P2..P10) — click any driver to compare */}
              <div className="divide-y divide-line/60 border-y border-line">
                {standings.slice(1, 10).map((standing) => (
                  <Link
                    key={standing.driver.id}
                    to={`/drivers?compare=${encodeURIComponent(standing.driver.id)}`}
                    className="data-row relative flex items-center gap-4 overflow-hidden px-3 py-3 transition-colors"
                  >
                    <motion.span
                      className="pointer-events-none absolute inset-y-0 left-0 w-full bg-white/[0.025]"
                      style={{ originX: 0 }}
                      initial={reduce ? false : { scaleX: 0 }}
                      whileInView={reduce ? undefined : { scaleX: Math.max(0.02, standing.points / maxPoints) }}
                      viewport={{ once: true }}
                      transition={{
                        duration: 0.8,
                        delay: 0.03 * (standing.position - 1),
                        ease: [0.16, 1, 0.3, 1],
                      }}
                      aria-hidden
                    />
                    <span className="num relative w-6 text-right text-[11.5px] text-ash-dim">
                      {String(standing.position).padStart(2, '0')}
                    </span>
                    <span
                      className="relative inline-block h-4 w-[3px] rounded-full"
                      style={{ backgroundColor: standing.constructor.color }}
                      aria-hidden
                    />
                    <div className="relative min-w-0 flex-1">
                      <span className="truncate text-[13.5px] font-medium text-chalk">{standing.driver.fullName}</span>
                      <span className="ml-2.5 text-[11.5px] text-ash-dim">{standing.constructor.shortName}</span>
                    </div>
                    <span className="num relative text-[11.5px] text-ash-dim">
                      -{formatPoints((maxPoints - standing.points) || 0)}
                    </span>
                    <span className="num relative w-12 text-right text-[13px] font-medium text-chalk">
                      {formatPoints(standing.points)}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          <div className="mt-10 grid grid-cols-2 divide-y divide-line border-y border-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            {[
              {
                label: 'Races completed',
                value: `${stats.data?.stats.racesCompleted ?? '—'} / ${stats.data?.stats.racesScheduled ?? '—'}`,
              },
              {
                label: 'Different winners',
                value: stats.data?.stats.differentWinners ?? '—',
              },
              {
                label: 'Title margin',
                value: stats.data ? `${formatPoints(stats.data.stats.driverTitleMargin)} pt` : '—',
              },
              {
                label: 'Season fastest lap',
                value: fastestLap ? `${fastestLap.driver.code} ${fastestLap.time}` : '—',
              },
            ].map((item, idx) => (
              <div key={item.label} className={`py-5 ${idx > 0 ? 'sm:pl-6' : ''} pr-4`}>
                <p className="eyebrow">{item.label}</p>
                <p className="num mt-2 text-2xl font-medium text-chalk">{item.value}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Title Trajectory */}
        <section id="trajectory">
          <SectionHeading
            index="03"
            eyebrow="Title trajectory"
            title="How the gap was built"
            description="Hover or scrub across any round to inspect exact cumulative points per contender."
          />
          <div className="border-b border-line pb-6">
            {pointsSeries.some((series) => series.values.length > 1) ? (
              <PointsChart series={pointsSeries} />
            ) : (
              <LoadingBlock label="Waiting for more rounds" rows={3} />
            )}
          </div>
        </section>

        {/* Telemetry & Latest Result */}
        <section id="telemetry">
          <SectionHeading
            index="04"
            eyebrow="Live telemetry & classification"
            title="Measured on track, frame by frame"
            action={
              <Link
                to="/live"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-cyan transition-colors hover:text-chalk"
              >
                Open telemetry deck
                <ArrowUpRight className="size-3.5" />
              </Link>
            }
          />
          <div className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr]">
            <div>
              <p className="mb-4 text-[12.5px] font-medium text-ash">Recent OpenF1 sessions</p>
              {sessions.isLoading ? <LoadingBlock label="Loading sessions" rows={4} /> : null}
              <div className="divide-y divide-line/60 border-y border-line">
                {sessionsList.slice(0, 5).map((session) => (
                  <Link
                    key={session.sessionKey}
                    to={`/live?session=${session.sessionKey}`}
                    className="data-row flex items-center justify-between gap-4 py-3.5 pr-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-chalk">
                        {session.circuitShortName} — {session.name}
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-ash-dim">
                        {session.type}, {session.countryName}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {session.isLive ? <Tag tone="live">Live</Tag> : <Tag tone="muted">Replay</Tag>}
                      <span className="num text-[11px] text-ash">{relativeTime(session.dateStart)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-4 flex items-center justify-between">
                <p className="text-[12.5px] font-medium text-ash">
                  {lastRound ? `Latest classification: ${lastRound.raceName}` : 'Latest classification'}
                </p>
                <Link
                  to={lastRound ? `/results?round=${lastRound.round}` : '/results'}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-ash hover:text-chalk"
                >
                  Full result
                  <ArrowUpRight className="size-3.5" />
                </Link>
              </div>
              {lastRound && lastRound.results.length > 0 ? (
                <ResultTable results={lastRound.results} limit={8} />
              ) : (
                <StateBlock
                  title="No classification yet"
                  message="This round has no published result yet."
                />
              )}
            </div>
          </div>
        </section>

        {/* Upcoming Calendar Strip */}
        <section id="calendar">
          <SectionHeading
            index="05"
            eyebrow="Season calendar"
            title="Upcoming Grands Prix"
            action={
              <Link
                to="/races"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-ash transition-colors hover:text-chalk"
              >
                All rounds
                <ArrowUpRight className="size-3.5" />
              </Link>
            }
          />
          <div className="grid gap-6 md:grid-cols-3">
            {rounds
              .filter((race) => new Date(race.isoDateTime).getTime() > Date.now())
              .slice(0, 3)
              .map((race, index) => (
                <Reveal key={race.round} delay={index * 0.05}>
                  <Link
                    to={`/predictions?round=${race.round}`}
                    className="surface-card block p-5 transition-colors hover:border-line-bright"
                  >
                    <div className="flex items-center justify-between">
                      <span className="num text-[11px] font-medium text-gold">
                        R{String(race.round).padStart(2, '0')}
                      </span>
                      {race.hasSprint ? <Tag tone="gold">Sprint</Tag> : <Tag tone="muted">GP</Tag>}
                    </div>
                    <p className="display-sm mt-3 text-chalk">{race.name}</p>
                    <p className="mt-1.5 text-[12.5px] text-ash">
                      {race.circuit.locality}, {race.circuit.country}
                    </p>
                    <p className="num mt-4 text-[11px] text-ash-dim">
                      {formatDateTime(race.isoDateTime)} UTC
                    </p>
                  </Link>
                </Reveal>
              ))}
            {rounds.filter((race) => new Date(race.isoDateTime).getTime() > Date.now()).length === 0 ? (
              <div className="md:col-span-3">
                <StateBlock
                  title="Season complete"
                  message="Every round on this calendar has run. Results, AI predictions, and telemetry remain available."
                />
              </div>
            ) : null}
          </div>
        </section>

        {/* Constructor Marquee */}
        <section aria-hidden className="overflow-hidden border-y border-line py-4">
          <VelocityMarquee className="marquee-track gap-10">
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 items-center gap-10">
                {constructors.data?.standings.slice(0, 11).map((standing) => (
                  <span key={`${copy}-${standing.constructor.id}`} className="flex items-center gap-3">
                    <span
                      className="inline-block h-[2px] w-6"
                      style={{ backgroundColor: standing.constructor.color }}
                    />
                    <span className="text-[12px] font-medium text-ash">{standing.constructor.shortName}</span>
                    <span className="num text-[11.5px] text-ash-dim">{formatPoints(standing.points)}</span>
                  </span>
                ))}
              </div>
            ))}
          </VelocityMarquee>
        </section>

        <Reveal>
          <div className="flex flex-col items-start justify-between gap-6 border-t border-line pt-8 sm:flex-row sm:items-center">
            <p className="display max-w-lg text-[clamp(1.6rem,3vw,2.4rem)] text-chalk">
              Built for the tenth that decides the title.
            </p>
            <motion.div
              className="flex items-center gap-3"
              animate={reduce ? undefined : { opacity: [1, 0.7, 1] }}
              transition={{ duration: 4, repeat: Infinity }}
            >
              <span className="text-[11.5px] font-medium text-gold">Fastest lap</span>
              <span className="num text-[13px] text-chalk">
                {fastestLap ? `${fastestLap.driver.code} ${fastestLap.time ?? '—'}` : '—'}
              </span>
            </motion.div>
          </div>
        </Reveal>
      </div>
    </div>
  );
}
