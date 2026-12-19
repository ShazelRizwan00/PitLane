import { useReducedMotion } from 'motion/react';
import { Suspense, lazy, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Lap, TelemetryPoint } from '@shared/schemas';
import { SEASON, useSessionSummary, useSessions, useTelemetry } from '@/api/hooks';
import { LapDeltaStrip } from '@/components/charts/LapDeltaStrip';
import { TelemetryTrace } from '@/components/charts/TelemetryTrace';
import { CockpitDeck, StintTimeline } from '@/components/ui/CockpitDeck';
import { SelectMenu, type SelectOption } from '@/components/ui/SelectMenu';
import {
  ActionButton,
  LoadingBlock,
  Panel,
  StateBlock,
  Tag,
} from '@/components/ui/kit';
import { Reveal, Words } from '@/motion/Reveal';
import { formatDateTime, formatLapTime, sessionBest } from '@/lib/format';
import { pickDefaultSession } from '@/lib/sessions';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';

const TelemetryCarScene = lazy(() => import('@/scene/TelemetryCarScene'));

function sectorClass(value: number | null, sessionSectorBest: number | null, driverSectorBest: number | null): string {
  if (value === null) return 'text-ash-dim';
  if (sessionSectorBest !== null && value <= sessionSectorBest) return 'text-violet font-medium';
  if (driverSectorBest !== null && value <= driverSectorBest) return 'text-cyan font-medium';
  return 'text-amber';
}

export function LivePage() {
  const reduce = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const [hoveredSample, setHoveredSample] = useState<TelemetryPoint | null>(null);

  const sessions = useSessions(SEASON);
  const sessionList = sessions.data?.sessions ?? [];

  const requestedKey = Number(searchParams.get('session'));
  const selectedKey =
    Number.isFinite(requestedKey) && requestedKey > 0
      ? requestedKey
      : pickDefaultSession(sessionList)?.sessionKey ?? null;

  const summary = useSessionSummary(selectedKey);
  const session = summary.data?.session;
  const drivers = summary.data?.drivers ?? [];
  const laps = summary.data?.laps ?? [];

  const requestedDriver = Number(searchParams.get('driver'));
  const selectedDriver =
    Number.isFinite(requestedDriver) && requestedDriver > 0
      ? requestedDriver
      : drivers[0]?.number ?? null;

  const telemetry = useTelemetry(selectedKey, selectedDriver);
  const points: TelemetryPoint[] = telemetry.data?.series.points ?? [];
  const activeDriver = drivers.find((driver) => driver.number === selectedDriver);
  const activeTeamColor = activeDriver?.teamColor ?? '#29b6ff';

  const sessionOptions = useMemo<SelectOption[]>(
    () =>
      sessionList.slice(0, 40).map((entry) => ({
        value: String(entry.sessionKey),
        label: `${entry.circuitShortName} — ${entry.name}`,
        sublabel: `${entry.countryName} · ${formatDateTime(entry.dateStart)}`,
        badge: entry.isLive ? 'LIVE' : entry.type,
      })),
    [sessionList]
  );

  const driverOptions = useMemo<SelectOption[]>(
    () =>
      drivers.map((driver) => ({
        value: String(driver.number),
        label: driver.fullName,
        sublabel: driver.teamName,
        color: driver.teamColor,
        badge: `#${driver.number}`,
      })),
    [drivers]
  );

  const bestSectors = useMemo(
    () => ({
      s1: sessionBest(laps.map((lap) => lap.sector1)),
      s2: sessionBest(laps.map((lap) => lap.sector2)),
      s3: sessionBest(laps.map((lap) => lap.sector3)),
    }),
    [laps]
  );

  const driverBestSectors = useMemo(() => {
    const map = new Map<number, { s1: number | null; s2: number | null; s3: number | null }>();
    for (const driver of drivers) {
      const own = laps.filter((lap) => lap.driverNumber === driver.number);
      map.set(driver.number, {
        s1: sessionBest(own.map((lap) => lap.sector1)),
        s2: sessionBest(own.map((lap) => lap.sector2)),
        s3: sessionBest(own.map((lap) => lap.sector3)),
      });
    }
    return map;
  }, [drivers, laps]);

  const latestPerDriver = useMemo(() => {
    const map = new Map<number, Lap>();
    for (const lap of laps) {
      const existing = map.get(lap.driverNumber);
      if (!existing || lap.lapNumber >= existing.lapNumber) map.set(lap.driverNumber, lap);
    }
    return [...map.values()];
  }, [laps]);

  const fastestPerDriver = useMemo(() => {
    const map = new Map<number, number>();
    for (const lap of laps) {
      if (lap.duration === null) continue;
      const existing = map.get(lap.driverNumber);
      if (existing === undefined || lap.duration < existing) map.set(lap.driverNumber, lap.duration);
    }
    return map;
  }, [laps]);

  const bestLap = useMemo(() => {
    const values = [...fastestPerDriver.values()];
    return values.length > 0 ? Math.min(...values) : null;
  }, [fastestPerDriver]);

  const sortedRows = useMemo(() => {
    return latestPerDriver
      .map((lap) => {
        const driver = drivers.find((candidate) => candidate.number === lap.driverNumber);
        return { lap, driver, best: fastestPerDriver.get(lap.driverNumber) ?? null };
      })
      .filter((row) => row.driver !== undefined)
      .sort((a, b) => {
        const aBest = a.best ?? Number.POSITIVE_INFINITY;
        const bBest = b.best ?? Number.POSITIVE_INFINITY;
        return aBest - bBest;
      });
  }, [latestPerDriver, drivers, fastestPerDriver]);

  const stints = summary.data?.stints ?? [];
  const intervals = summary.data?.intervals ?? [];
  const weather = summary.data?.weather ?? null;

  const setParam = (key: string, value: number): void => {
    const next = new URLSearchParams(searchParams);
    next.set(key, String(value));
    setSearchParams(next, { replace: true });
    if (key === 'driver') setHoveredSample(null);
  };

  const liveSample = hoveredSample ?? points[Math.floor(points.length * 0.5)] ?? null;

  return (
    <div className="pb-24">
      {/* Full-Bleed Panoramic Night-Circuit Telemetry Tunnel */}
      <section className="relative overflow-hidden border-b border-line bg-ink pt-16">
        <div className="relative min-h-[480px] w-full">
          <ViewportCanvasGate minHeight="480px" className="absolute inset-0">
            <Suspense fallback={null}>
              <TelemetryCarScene
                mode="telemetry"
                carId="rb22"
                teamColor={activeTeamColor}
                speedKmh={liveSample?.speed ?? telemetry.data?.series.averageSpeed ?? 0}
                throttlePct={liveSample?.throttle ?? 0}
                brakeActive={(liveSample?.brake ?? 0) > 0}
                drsActive={(liveSample?.drs ?? 0) >= 10}
                reducedMotion={Boolean(reduce)}
              />
            </Suspense>
          </ViewportCanvasGate>

          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-ink/90 to-transparent" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-ink via-ink/85 to-transparent" />

          <div className="pointer-events-none relative z-10 flex min-h-[480px] flex-col justify-between py-8">
            <div className="shell flex flex-wrap items-start justify-between gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-block h-3 w-[2px] bg-accent" aria-hidden />
                  <p className="eyebrow text-ash">{SEASON} OpenF1 Telemetry</p>
                  {session?.isLive ? <Tag tone="live">Live session</Tag> : <Tag tone="muted">Replay</Tag>}
                </div>
                <h1 className="display mt-3 max-w-[16ch] text-[clamp(2rem,4.6vw,3.8rem)] leading-[0.92] text-chalk">
                  <Words text="Sample by sample telemetry" />
                </h1>
              </div>

              <span className="num rounded-[3px] border border-line bg-ink/80 px-3 py-1.5 text-[11px] font-medium text-ash">
                2026 RB22 Rig
              </span>
            </div>

            {/* Overlaid F1 Steering-Wheel Cockpit Deck + Custom Selectors */}
            <div className="shell pointer-events-auto">
              <div className="surface-console flex flex-wrap items-center justify-between gap-6 px-5 py-4">
                <div className="flex flex-wrap items-center gap-6">
                  <div>
                    <p className="text-[11px] text-ash-dim">Active driver</p>
                    <div className="mt-0.5 flex items-center gap-2">
                      <span
                        className="inline-block h-5 w-[3px] rounded-full"
                        style={{ backgroundColor: activeTeamColor }}
                        aria-hidden
                      />
                      <p className="display-sm text-chalk">
                        {activeDriver ? `${activeDriver.code} #${activeDriver.number}` : 'Select driver'}
                      </p>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-ash-dim">
                      {activeDriver?.teamName ?? 'OpenF1 feed'}
                    </p>
                  </div>

                  <CockpitDeck sample={liveSample} teamColor={activeTeamColor} />
                </div>

                <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:items-end">
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-ash-dim">Session</span>
                    <SelectMenu
                      value={selectedKey ? String(selectedKey) : ''}
                      options={sessionOptions}
                      onChange={(val) => setParam('session', Number(val))}
                      placeholder="Select session"
                      searchable
                      ariaLabel="Select OpenF1 session"
                      className="sm:w-[250px]"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-[11px] text-ash-dim">Driver</span>
                    <SelectMenu
                      value={selectedDriver ? String(selectedDriver) : ''}
                      options={driverOptions}
                      onChange={(val) => setParam('driver', Number(val))}
                      placeholder="Select driver"
                      searchable
                      ariaLabel="Select telemetry driver"
                      className="sm:w-[215px]"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="shell space-y-10 pt-10">
        {sessions.isLoading || summary.isLoading ? <LoadingBlock label="Loading session" rows={6} /> : null}

        {sessions.isError ? (
          <Panel>
            <StateBlock
              tone="error"
              title="Session index unavailable"
              message="The API could not reach OpenF1. Existing cached sessions may still render."
              action={<ActionButton onClick={() => void sessions.refetch()}>Retry</ActionButton>}
            />
          </Panel>
        ) : null}

        {summary.isError ? (
          <Panel>
            <StateBlock
              tone="error"
              title="Timing data unavailable"
              message={summary.error instanceof Error ? summary.error.message : 'No timing data yet.'}
              action={<ActionButton onClick={() => void summary.refetch()}>Retry session</ActionButton>}
            />
          </Panel>
        ) : null}

        {session ? (
          <>
            <div className="grid grid-cols-2 divide-y divide-line border-y border-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
              <div className="py-4 pr-4">
                <p className="eyebrow">Session</p>
                <p className="num mt-1.5 text-xl font-medium text-chalk">{session.name}</p>
                <p className="mt-1 text-[11.5px] text-ash-dim">
                  {session.circuitShortName}, {session.countryName}
                </p>
              </div>
              <div className="py-4 pr-4 sm:pl-6">
                <p className="eyebrow">Track temp</p>
                <p className="num mt-1.5 text-xl font-medium text-chalk">
                  {weather ? `${weather.trackTemperature.toFixed(1)}°` : '—'}
                </p>
                <p className="mt-1 text-[11.5px] text-ash-dim">
                  {weather ? `Air ${weather.airTemperature.toFixed(1)}°` : 'Not published'}
                </p>
              </div>
              <div className="py-4 pr-4 sm:pl-6">
                <p className="eyebrow">Fastest lap</p>
                <p className="num mt-1.5 text-xl font-medium text-cyan">{formatLapTime(bestLap)}s</p>
                <p className="mt-1 text-[11.5px] text-ash-dim">{drivers.length} drivers classified</p>
              </div>
              <div className="py-4 sm:pl-6">
                <p className="eyebrow">Peak speed</p>
                <p className="num mt-1.5 text-xl font-medium text-gold">
                  {telemetry.data ? `${telemetry.data.series.maxSpeed} km/h` : '—'}
                </p>
                <p className="mt-1 text-[11.5px] text-ash-dim">
                  {telemetry.data ? `${telemetry.data.series.points.length} LTTB samples` : 'Select driver'}
                </p>
              </div>
            </div>

            {/* Interactive Scrubbable Speed Trace */}
            <div className="surface-card p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-3">
                <div>
                  <p className="eyebrow">Interactive speed trace</p>
                  <h2 className="display-sm mt-1 text-chalk">
                    Scrub across the lap to drive the cockpit deck &amp; 3D RB22 rig
                  </h2>
                </div>
                <span className="num text-[11.5px] text-ash-dim">
                  {telemetry.data
                    ? `DRS ${telemetry.data.series.drsOpenPercent}% · Full throttle ${telemetry.data.series.fullThrottlePercent}%`
                    : 'No samples'}
                </span>
              </div>
              {points.length > 0 ? (
                <TelemetryTrace
                  points={points}
                  color={activeTeamColor}
                  onSampleHover={setHoveredSample}
                />
              ) : null}
            </div>

            {/* Lap Deltas */}
            <div>
              <div className="mb-4 flex items-end justify-between border-b border-line pb-3">
                <p className="text-[12.5px] font-medium text-ash">Lap deltas vs personal best</p>
                <span className="num text-[11.5px] text-ash-dim">
                  {selectedDriver
                    ? `${laps.filter((lap) => lap.driverNumber === selectedDriver).length} laps`
                    : 'Select driver'}
                </span>
              </div>
              <LapDeltaStrip
                laps={laps.filter((lap) => lap.driverNumber === selectedDriver)}
                color={activeTeamColor}
              />
            </div>

            {/* Timing Tower — click any row to focus that driver */}
            <Reveal>
              <div className="surface-card p-5 sm:p-6">
                <div className="mb-4 flex flex-wrap items-end justify-between gap-4 border-b border-line pb-3">
                  <div>
                    <p className="eyebrow">Timing tower — click a row to load telemetry</p>
                    <h2 className="display-sm mt-1 text-chalk">{laps.length} laps classified</h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11px]">
                    <span className="text-violet">Purple: session best</span>
                    <span className="text-cyan">Cyan: driver best</span>
                    <span className="text-amber">Amber: slower</span>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] border-collapse">
                    <thead>
                      <tr className="border-b border-line">
                        {['Rank', 'Driver', 'Team', 'Lap', 'S1', 'S2', 'S3', 'Lap time', 'Gap', 'Best'].map(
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
                      {sortedRows.map((row, index) => {
                        const driver = row.driver;
                        if (!driver) return null;
                        const own = driverBestSectors.get(driver.number);
                        const gap = row.best !== null && bestLap !== null ? row.best - bestLap : null;
                        const isActive = driver.number === selectedDriver;
                        return (
                          <tr
                            key={driver.number}
                            onClick={() => setParam('driver', driver.number)}
                            className={`data-row cursor-pointer border-b border-line/50 ${
                              isActive ? 'bg-white/[0.05]' : ''
                            }`}
                          >
                            <td className="num px-3 py-2.5 text-right text-[11.5px] text-ash-dim">{index + 1}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="inline-block h-4 w-[3px] rounded-full"
                                  style={{ backgroundColor: driver.teamColor }}
                                  aria-hidden
                                />
                                <span className="text-[13px] font-medium text-chalk">{driver.fullName}</span>
                                <span className="num text-[10.5px] text-ash-dim">{driver.code}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-[12px] text-ash">{driver.teamName}</td>
                            <td className="num px-3 py-2.5 text-right text-[12px] text-ash">
                              {row.lap.lapNumber}
                            </td>
                            {(['sector1', 'sector2', 'sector3'] as const).map((sectorKey, sectorIndex) => {
                              const value = row.lap[sectorKey];
                              const bestKey = (['s1', 's2', 's3'] as const)[sectorIndex] ?? 's1';
                              return (
                                <td
                                  key={sectorKey}
                                  className={`num px-3 py-2.5 text-right text-[12px] ${sectorClass(
                                    value,
                                    bestSectors[bestKey],
                                    own?.[bestKey] ?? null
                                  )}`}
                                >
                                  {value === null ? '—' : value.toFixed(3)}
                                </td>
                              );
                            })}
                            <td className="num px-3 py-2.5 text-right text-[12.5px] font-medium text-chalk">
                              {formatLapTime(row.lap.duration)}
                            </td>
                            <td className="num px-3 py-2.5 text-right text-[11.5px] text-ash">
                              {gap === null ? '—' : gap === 0 ? 'BEST' : `+${gap.toFixed(3)}`}
                            </td>
                            <td className="num px-3 py-2.5 text-right text-[11.5px] text-ash-dim">
                              {formatLapTime(row.best)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {sortedRows.length === 0 ? (
                  <StateBlock
                    title="No laps published"
                    message="OpenF1 has not published lap data for this session yet."
                  />
                ) : null}
              </div>
            </Reveal>

            <div className="grid gap-10 border-t border-line pt-8 lg:grid-cols-2">
              <div>
                <p className="mb-4 text-[12.5px] font-medium text-ash">Intervals ({intervals.length} cars)</p>
                <div className="divide-y divide-line/60 border-y border-line">
                  {intervals.slice(0, 8).map((interval) => {
                    const driver = drivers.find((candidate) => candidate.number === interval.driverNumber);
                    return (
                      <div key={interval.driverNumber} className="flex items-center gap-3 py-2.5">
                        <span
                          className="inline-block h-3.5 w-[3px] rounded-full"
                          style={{ backgroundColor: driver?.teamColor ?? '#2e364a' }}
                          aria-hidden
                        />
                        <span className="flex-1 text-[12.5px] font-medium text-chalk">
                          {driver?.code ?? interval.driverNumber}
                        </span>
                        <span className="num w-16 text-right text-[11.5px] text-ash">
                          {interval.intervalLabel}
                        </span>
                        <span className="num w-20 text-right text-[11.5px] text-chalk">
                          {interval.gapToLeaderLabel}
                        </span>
                      </div>
                    );
                  })}
                  {intervals.length === 0 ? (
                    <StateBlock
                      title="No interval data"
                      message="Real-time intervals are only published during race sessions."
                    />
                  ) : null}
                </div>
              </div>

              <div>
                <p className="mb-4 text-[12.5px] font-medium text-ash">
                  Tyre strategy timeline ({stints.length} stints)
                </p>
                {stints.length > 0 ? (
                  <StintTimeline stints={stints} drivers={drivers} />
                ) : (
                  <StateBlock title="No stint data" message="Stint strategy is not published for this session." />
                )}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
