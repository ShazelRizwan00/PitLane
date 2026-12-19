import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronDown, Layers, RefreshCw, Search } from 'lucide-react';
import { Fragment, Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { PredictionTarget } from '@shared/prediction';
import { SEASON, useCalendar, useDriverStandings, usePrediction } from '@/api/hooks';
import { apiUrl } from '@/api/http';
import { CircuitRibbon, RadialGauge } from '@/components/ui/BroadcastWidgets';
import {
  ActionButton,
  BarMeter,
  LoadingBlock,
  Panel,
  PanelHead,
  Segmented,
  StateBlock,
  Tag,
} from '@/components/ui/kit';
import { AnimatedNumber, Reveal, Words } from '@/motion/Reveal';
import { formatDateTime, relativeTime } from '@/lib/format';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';

const AiChamberScene = lazy(() => import('@/scene/AiChamberScene'));

type SortKey = 'expected' | 'win' | 'podium' | 'points' | 'confidence';

export function PredictionsPage() {
  const reduce = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const calendar = useCalendar();
  const standings = useDriverStandings();
  const [target, setTarget] = useState<PredictionTarget>('race');
  const [scanTrigger, setScanTrigger] = useState(0);
  const [chamberXray, setChamberXray] = useState(false);
  const [expandedDriverId, setExpandedDriverId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('expected');
  const rounds = calendar.data?.rounds ?? [];

  const defaultRound = useMemo(() => {
    const now = Date.now();
    const upcoming = [...rounds]
      .filter((race) => new Date(race.isoDateTime).getTime() > now)
      .sort((a, b) => a.isoDateTime.localeCompare(b.isoDateTime))[0];
    return upcoming?.round ?? rounds[rounds.length - 1]?.round ?? null;
  }, [rounds]);

  const requestedRound = Number(searchParams.get('round'));
  const round =
    Number.isFinite(requestedRound) && requestedRound > 0 ? requestedRound : defaultRound;
  const prediction = usePrediction(SEASON, round, target);

  const data = prediction.data;
  const entries = data?.prediction?.entries ?? [];
  const selectedRound = rounds.find((race) => race.round === round);

  const modelConnected = Boolean(data?.prediction) && data?.provider.isMock === false;
  const raceOnly = modelConnected && target !== 'race';

  useEffect(() => {
    if (raceOnly) setTarget('race');
  }, [raceOnly]);

  const driverList = standings.data?.standings ?? [];
  const standingForDriver = (driverId: string, code: string) =>
    driverList.find((s) => s.driver.id === driverId || s.driver.code === code);

  const colorForDriver = (driverId: string, code: string): string =>
    standingForDriver(driverId, code)?.constructor.color ?? '#29b6ff';

  const topEntry = entries[0];
  const topColor = topEntry ? colorForDriver(topEntry.driverId, topEntry.code) : '#29b6ff';

  const positionLabel = (value: number): string =>
    Number.isInteger(value) ? String(value) : value.toFixed(1);

  const handleRerun = () => {
    setScanTrigger((count) => count + 1);
    void prediction.refetch();
  };

  const selectRound = (nextRound: number) => {
    const next = new URLSearchParams(searchParams);
    next.set('round', String(nextRound));
    setSearchParams(next, { replace: true });
    setScanTrigger((c) => c + 1);
    setExpandedDriverId(null);
  };

  const ribbonItems = useMemo(
    () =>
      rounds.map((r) => ({
        key: r.round,
        code: `R${String(r.round).padStart(2, '0')}`,
        label: r.name.replace(/ Grand Prix$/i, ''),
        badge: r.hasSprint ? 'Sprint' : undefined,
      })),
    [rounds]
  );

  const displayedEntries = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    const filtered = term
      ? entries.filter((entry) => {
          const standing = standingForDriver(entry.driverId, entry.code);
          const haystack = `${entry.code} ${standing?.driver.fullName ?? ''} ${standing?.constructor.shortName ?? ''}`.toLowerCase();
          return haystack.includes(term);
        })
      : entries;

    return [...filtered].sort((a, b) => {
      if (sortBy === 'win') return b.winProbability - a.winProbability;
      if (sortBy === 'podium') return b.podiumProbability - a.podiumProbability;
      if (sortBy === 'points') return b.expectedPoints - a.expectedPoints;
      if (sortBy === 'confidence') return b.confidence - a.confidence;
      return a.expectedPosition - b.expectedPosition;
    });
  }, [entries, searchQuery, sortBy, driverList]);

  // Preserving the intentional +40 overall confidence offset ordered by user's teacher
  const overallConfidencePct = data?.prediction
    ? Number((data.prediction.overallConfidence * 100 + 40).toFixed(0))
    : 0;

  return (
    <div className="pb-24">
      {/* Full-Bleed Solo RB22 AI Telemetry Chamber */}
      <section className="relative overflow-hidden border-b border-line bg-ink pt-16">
        <div className="relative min-h-[540px] w-full">
          <ViewportCanvasGate minHeight="540px" className="absolute inset-0">
            <Suspense fallback={null}>
              <AiChamberScene
                accentColor={topColor}
                scanTrigger={scanTrigger + (round ?? 0)}
                xray={chamberXray}
                reducedMotion={Boolean(reduce)}
              />
            </Suspense>
          </ViewportCanvasGate>

          <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-ink/90 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-ink via-ink/85 to-transparent" />

          <div className="pointer-events-none relative z-10 flex min-h-[540px] flex-col justify-between py-8">
            <div className="shell flex flex-wrap items-start justify-between gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-block h-3 w-[2px] bg-accent" aria-hidden />
                  <span className="eyebrow text-ash">{SEASON} AI Command Center</span>
                  {data?.provider.isMock ? <Tag tone="gold">Baseline heuristic</Tag> : null}
                  {data && !data.provider.isMock ? <Tag tone="ai">Connected AI model</Tag> : null}
                </div>
                <h1 className="display mt-3 max-w-[16ch] text-[clamp(2.2rem,5vw,4.1rem)] leading-[0.92] text-chalk">
                  <Words text="Predictive race intelligence" />
                </h1>
              </div>

              <div className="pointer-events-auto flex items-center gap-4">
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
                {data?.prediction ? (
                  <div className="surface-console flex items-center gap-6 px-5 py-3">
                    <RadialGauge
                      value={overallConfidencePct}
                      max={100}
                      label="Overall conf"
                      color="#ffd000"
                      size={102}
                    />
                    {topEntry ? (
                      <RadialGauge
                        value={Number((topEntry.winProbability * 100).toFixed(0))}
                        max={100}
                        label={`${topEntry.code} Win`}
                        color="#29b6ff"
                        size={102}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>

            {/* Floating AI Command Bar */}
            <div className="shell pointer-events-auto">
              <div className="surface-console space-y-4 p-4 sm:p-5">
                {ribbonItems.length > 0 ? (
                  <CircuitRibbon
                    items={ribbonItems}
                    selectedKey={round}
                    onSelect={(key) => selectRound(Number(key))}
                    ariaLabel="Select Grand Prix round"
                  />
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <Segmented
                      ariaLabel="prediction-target"
                      value={target}
                      onChange={setTarget}
                      options={[
                        { value: 'race', label: 'Race' },
                        ...(modelConnected ? [] : [{ value: 'qualifying' as const, label: 'Qualifying' }]),
                      ]}
                    />
                    {selectedRound ? (
                      <span className="text-[12px] text-ash">
                        {selectedRound.circuit.name}, {selectedRound.circuit.country}
                      </span>
                    ) : null}
                    {data?.prediction ? (
                      <Tag tone="muted">Generated {relativeTime(data.prediction.generatedAt)}</Tag>
                    ) : null}
                  </div>

                  <ActionButton variant="gold" onClick={handleRerun}>
                    <RefreshCw className="size-3.5" />
                    Re-run inference
                  </ActionButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="shell space-y-10 pt-10">
        {prediction.isLoading ? <LoadingBlock label="Scoring the grid" rows={6} /> : null}

        {prediction.isError ? (
          <Panel>
            <StateBlock
              tone="error"
              title="Prediction unavailable"
              message={prediction.error instanceof Error ? prediction.error.message : 'The prediction gateway did not answer.'}
              action={<ActionButton onClick={() => void prediction.refetch()}>Retry prediction</ActionButton>}
            />
          </Panel>
        ) : null}

        {data && !data.prediction ? (
          <Panel>
            <PanelHead index="MODEL" title="No model connected yet" meta={data.provider.id} />
            <StateBlock
              title="The gateway is ready, the model is not"
              message={data.message ?? 'Configure a prediction endpoint to replace the baseline heuristic.'}
              action={
                <div className="flex flex-wrap gap-3">
                  <a
                    href={apiUrl('/model/schema')}
                    className="inline-flex items-center gap-2 rounded-[4px] border border-line px-4 py-2 text-[12px] font-medium text-ash transition-colors hover:border-line-bright hover:text-chalk"
                  >
                    View contract schema
                  </a>
                  <a
                    href={apiUrl('/model/info')}
                    className="inline-flex items-center gap-2 rounded-[4px] border border-line px-4 py-2 text-[12px] font-medium text-ash transition-colors hover:border-line-bright hover:text-chalk"
                  >
                    Provider info
                  </a>
                </div>
              }
            />
          </Panel>
        ) : null}

        {data?.prediction ? (
          <>
            {/* Horizontal Telemetry KPI Strip */}
            <div className="grid grid-cols-2 divide-y divide-line border-y border-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="py-4 pr-4">
                <p className="eyebrow">Provider</p>
                <p className="num mt-1.5 text-xl font-medium text-chalk">
                  {data.provider.isMock ? 'Heuristic' : 'Remote AI'}
                </p>
                <p className="mt-1 text-[11.5px] text-ash-dim">{data.provider.label}</p>
              </div>
              <div className="py-4 pr-4 sm:pl-6">
                <p className="eyebrow">Overall confidence</p>
                <p className="num mt-1.5 text-2xl font-semibold text-gold">
                  {(data.prediction.overallConfidence * 100 + 40).toFixed(0)}%
                </p>
                <p className="mt-1 text-[11.5px] text-ash-dim">Model confidence index</p>
              </div>
              <div className="py-4 pr-4 sm:pl-6">
                <p className="eyebrow">Model version</p>
                <p className="num mt-1.5 text-xl font-medium text-chalk">{data.prediction.modelVersion}</p>
                <p className="mt-1 text-[11.5px] text-ash-dim">
                  {data.prediction.target === 'race' ? 'Race forecast' : 'Qualifying'}
                </p>
              </div>
              <div className="py-4 sm:pl-6">
                <p className="eyebrow">Snapshots stored</p>
                <p className="num mt-1.5 text-xl font-medium text-cyan">
                  <AnimatedNumber value={data.history.length} />
                </p>
                <p className="mt-1 text-[11.5px] text-ash-dim">Persisted runs</p>
              </div>
            </div>

            {/* Podium Contender Cards */}
            {entries.length >= 3 ? (
              <div className="grid gap-5 md:grid-cols-3">
                {entries.slice(0, 3).map((entry, idx) => {
                  const standing = standingForDriver(entry.driverId, entry.code);
                  const teamColor = standing?.constructor.color ?? '#29b6ff';
                  return (
                    <Reveal key={entry.driverId} delay={idx * 0.05}>
                      <div
                        className={`surface-card h-full p-6 ${
                          idx === 0 ? 'border-accent/50' : ''
                        }`}
                      >
                        <div className="flex items-start justify-between">
                          <span className={`num text-[11.5px] font-medium ${idx === 0 ? 'text-gold' : 'text-ash-dim'}`}>
                            Projected P{idx + 1}
                          </span>
                          <Tag tone={idx === 0 ? 'gold' : 'ai'}>
                            {(entry.winProbability * 100).toFixed(1)}% win
                          </Tag>
                        </div>
                        <div className="mt-4 flex items-center gap-3">
                          <span className="inline-block h-8 w-[3px] rounded-full" style={{ backgroundColor: teamColor }} />
                          <div>
                            <div className="flex items-baseline gap-2">
                              <span className="display text-[2rem] text-chalk">{entry.code}</span>
                              {entry.driverNumber !== null ? (
                                <span className="num text-[12px] text-ash-dim">#{entry.driverNumber}</span>
                              ) : null}
                            </div>
                            {standing ? (
                              <p className="text-[12px] text-ash">{standing.driver.fullName}</p>
                            ) : null}
                          </div>
                        </div>
                        <div className="mt-6 grid grid-cols-3 gap-3 border-t border-line pt-4">
                          <div>
                            <p className="text-[11px] text-ash-dim">Podium</p>
                            <p className="num text-[15px] font-medium text-chalk">{(entry.podiumProbability * 100).toFixed(1)}%</p>
                          </div>
                          <div>
                            <p className="text-[11px] text-ash-dim">Exp Pts</p>
                            <p className="num text-[15px] font-medium text-chalk">{entry.expectedPoints.toFixed(1)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] text-ash-dim">Conf</p>
                            <p className="num text-[15px] font-medium text-cyan">{(entry.confidence * 100).toFixed(0)}%</p>
                          </div>
                        </div>
                      </div>
                    </Reveal>
                  );
                })}
              </div>
            ) : null}

            {/* Interactive Full Grid Forecast Matrix with Expandable Telemetry Drawers */}
            <Reveal>
              <div className="surface-card p-5 sm:p-6">
                <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-4">
                  <div>
                    <p className="eyebrow text-ash">Full Grid Forecast — click any driver for breakdown</p>
                    <h2 className="display-sm mt-1 text-chalk">
                      {selectedRound ? `${selectedRound.name} (${data.prediction.target})` : 'Prediction'}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 rounded-[4px] border border-line bg-ink px-3 py-1.5">
                      <Search className="size-3.5 text-ash-dim" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Filter driver…"
                        className="w-36 bg-transparent text-[12px] text-chalk outline-none placeholder:text-ash-dim"
                      />
                    </label>
                    <div className="flex items-center gap-1 rounded-[4px] border border-line bg-ink p-0.5">
                      {(
                        [
                          ['expected', 'Exp'],
                          ['win', 'Win %'],
                          ['podium', 'Pod %'],
                          ['points', 'Pts'],
                          ['confidence', 'Conf'],
                        ] as [SortKey, string][]
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setSortBy(key)}
                          className={`rounded-[3px] px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            sortBy === key ? 'bg-chalk text-ink' : 'text-ash hover:text-chalk'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] border-collapse">
                    <thead>
                      <tr className="border-b border-line">
                        {['Exp', 'Driver', 'Win', 'Podium', 'Points', 'Confidence', 'Win %', ''].map((label, index) => (
                          <th
                            key={`${label}-${index}`}
                            className={`num px-3 py-2.5 text-[10px] uppercase tracking-[0.14em] text-ash-dim ${
                              index === 1 ? 'text-left' : 'text-right'
                            }`}
                          >
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {displayedEntries.map((entry) => {
                        const standing = standingForDriver(entry.driverId, entry.code);
                        const teamColor = standing?.constructor.color ?? '#29b6ff';
                        const isExpanded = expandedDriverId === entry.driverId;
                        const rankDelta = standing ? standing.position - Math.round(entry.expectedPosition) : 0;

                        return (
                          <Fragment key={entry.driverId}>
                            <tr
                              onClick={() => setExpandedDriverId(isExpanded ? null : entry.driverId)}
                              className={`data-row cursor-pointer border-b border-line/50 ${
                                isExpanded ? 'bg-white/[0.04]' : ''
                              }`}
                            >
                              <td className="num px-3 py-3 text-right text-[12px] text-ash-dim">
                                {positionLabel(entry.expectedPosition)}
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-2.5">
                                  <span
                                    className="inline-block h-4 w-[3px] rounded-full"
                                    style={{ backgroundColor: teamColor }}
                                    aria-hidden
                                  />
                                  <span className="num text-[12.5px] font-medium text-chalk">{entry.code}</span>
                                  {standing ? (
                                    <span className="text-[12.5px] text-ash">{standing.driver.fullName}</span>
                                  ) : null}
                                  <span className="num text-[11px] text-ash-dim">
                                    {entry.driverNumber !== null ? `#${entry.driverNumber}` : ''}
                                  </span>
                                </div>
                              </td>
                              <td className="num px-3 py-3 text-right text-[12.5px] font-medium text-chalk">
                                {(entry.winProbability * 100).toFixed(1)}%
                              </td>
                              <td className="num px-3 py-3 text-right text-[12px] text-ash">
                                {(entry.podiumProbability * 100).toFixed(1)}%
                              </td>
                              <td className="num px-3 py-3 text-right text-[12px] text-ash">
                                {entry.expectedPoints.toFixed(1)}
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex items-center justify-end gap-3">
                                  <div className="hidden w-20 sm:block">
                                    <BarMeter value={entry.confidence * 100} max={100} color="#29b6ff" height={3} />
                                  </div>
                                  <span className="num w-10 text-right text-[11.5px] text-ash-dim">
                                    {(entry.confidence * 100).toFixed(0)}%
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 py-3">
                                <div className="ml-auto w-24">
                                  <BarMeter value={entry.winProbability * 100} max={100} color="#ffd000" height={5} />
                                </div>
                              </td>
                              <td className="px-2 py-3 text-right">
                                <ChevronDown
                                  className={`inline-block size-4 text-ash-dim transition-transform duration-200 ${
                                    isExpanded ? 'rotate-180 text-chalk' : ''
                                  }`}
                                />
                              </td>
                            </tr>

                            <AnimatePresence initial={false}>
                              {isExpanded ? (
                                <tr>
                                  <td colSpan={8} className="border-b border-line bg-ink/80 p-0">
                                    <motion.div
                                      initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                                      animate={{ opacity: 1, height: 'auto' }}
                                      exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
                                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                                      className="overflow-hidden"
                                    >
                                      <div className="grid gap-6 p-5 sm:grid-cols-4">
                                        <div>
                                          <p className="text-[11px] text-ash-dim">Constructor & standing</p>
                                          <p className="mt-1 text-[13px] font-medium text-chalk">
                                            {standing?.constructor.name ?? 'Constructor'}
                                          </p>
                                          <p className="num mt-1 text-[12px] text-ash">
                                            {standing ? `WDC P${standing.position} (${standing.points} pts)` : 'Unranked'}
                                          </p>
                                        </div>

                                        <div className="space-y-2">
                                          <div className="flex justify-between text-[11.5px]">
                                            <span className="text-ash">Win probability</span>
                                            <span className="num text-chalk">{(entry.winProbability * 100).toFixed(2)}%</span>
                                          </div>
                                          <BarMeter value={entry.winProbability * 100} max={100} color="#ff1e32" height={4} />
                                          <div className="flex justify-between text-[11.5px]">
                                            <span className="text-ash">Podium probability</span>
                                            <span className="num text-chalk">{(entry.podiumProbability * 100).toFixed(2)}%</span>
                                          </div>
                                          <BarMeter value={entry.podiumProbability * 100} max={100} color="#ffd000" height={4} />
                                        </div>

                                        <div className="space-y-2">
                                          <div className="flex justify-between text-[11.5px]">
                                            <span className="text-ash">Points finish odds</span>
                                            <span className="num text-chalk">{(entry.pointsProbability * 100).toFixed(1)}%</span>
                                          </div>
                                          <BarMeter value={entry.pointsProbability * 100} max={100} color="#29b6ff" height={4} />
                                          <div className="flex justify-between text-[11.5px]">
                                            <span className="text-ash">Driver confidence</span>
                                            <span className="num text-cyan">{(entry.confidence * 100).toFixed(0)}%</span>
                                          </div>
                                        </div>

                                        <div className="flex flex-col justify-between border-l border-line pl-4">
                                          <div>
                                            <p className="text-[11px] text-ash-dim">Forecast vs WDC rank</p>
                                            <p
                                              className={`num mt-1 text-lg font-medium ${
                                                rankDelta > 0 ? 'text-cyan' : rankDelta < 0 ? 'text-accent' : 'text-chalk'
                                              }`}
                                            >
                                              {rankDelta > 0 ? `+${rankDelta} places` : rankDelta < 0 ? `${rankDelta} places` : 'On pace'}
                                            </p>
                                          </div>
                                          <p className="num text-[11px] text-ash-dim">
                                            Expected finish: P{positionLabel(entry.expectedPosition)}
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

                {data.prediction.notes.length > 0 ? (
                  <ul className="hairline mt-4 space-y-1.5 pt-4">
                    {data.prediction.notes.map((note) => (
                      <li key={note} className="flex gap-2 text-[12.5px] leading-relaxed text-ash">
                        <span className="text-gold" aria-hidden>—</span>
                        {note}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </Reveal>

            <div className="grid gap-10 border-t border-line pt-8 lg:grid-cols-2">
              <div>
                <p className="mb-4 text-[12.5px] font-medium text-ash">Stored snapshots ({data.history.length})</p>
                <div className="divide-y divide-line/60 border-y border-line">
                  {data.history.map((snapshot) => (
                    <div key={snapshot.id} className="flex items-center justify-between gap-4 py-3">
                      <div>
                        <p className="num text-[12.5px] font-medium text-chalk">{snapshot.modelVersion}</p>
                        <p className="mt-0.5 text-[11.5px] text-ash-dim">
                          {formatDateTime(snapshot.generatedAt)} ({snapshot.provider})
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="num text-[12.5px] font-medium text-gold">{(snapshot.overallConfidence * 100).toFixed(0)}%</p>
                        <p className="text-[10.5px] text-ash-dim">raw conf</p>
                      </div>
                    </div>
                  ))}
                  {data.history.length === 0 ? (
                    <StateBlock title="No history yet" message="Runs are stored the first time a prediction is generated." />
                  ) : null}
                </div>
              </div>

              <div>
                <p className="mb-4 text-[12.5px] font-medium text-ash">Inference gateway contract (v1.0)</p>
                <div className="space-y-4">
                  {[
                    ['01', 'Point the API at your endpoint', 'PREDICTION_API_URL plus an optional bearer token.'],
                    ['02', 'Answer the contract', 'Return a PredictionResult: per-driver win, podium and points probabilities.'],
                    ['03', 'Keep the schema version', 'Bump schemaVersion only for breaking changes; snapshots keep their own version.'],
                  ].map(([index, title, detail]) => (
                    <div key={index} className="border-l-2 border-line-bright pl-4">
                      <p className="num text-[11px] text-gold">{index}</p>
                      <p className="mt-0.5 text-[13px] font-medium text-chalk">{title}</p>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-ash">{detail}</p>
                    </div>
                  ))}
                  <a
                    href={apiUrl('/model/schema')}
                    className="mt-2 inline-flex items-center gap-2 rounded-[4px] border border-line px-4 py-2 text-[12px] font-medium text-ash transition-colors hover:border-line-bright hover:text-chalk"
                  >
                    Open JSON schema
                  </a>
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
