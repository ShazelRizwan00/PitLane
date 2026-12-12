import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Lap, TelemetryPoint } from '@shared/schemas';
import { SEASON, useSessionSummary, useSessions, useTelemetry } from '@/api/hooks';
import { LapDeltaStrip } from '@/components/charts/LapDeltaStrip';
import { TelemetryTrace } from '@/components/charts/TelemetryTrace';
import { PageIntro } from '@/components/layout/PageIntro';
import {
  ActionButton,
  BarMeter,
  LoadingBlock,
  Metric,
  Panel,
  PanelHead,
  StateBlock,
  Tag,
} from '@/components/ui/kit';
import { Reveal } from '@/motion/Reveal';
import { compoundColor, formatDateTime, formatLapTime, sessionBest } from '@/lib/format';
import { pickDefaultSession } from '@/lib/sessions';

function sectorClass(value: number | null, sessionSectorBest: number | null, driverSectorBest: number | null): string {
  if (value === null) return 'text-ash-dim';
  if (sessionSectorBest !== null && value <= sessionSectorBest) return 'text-violet';
  if (driverSectorBest !== null && value <= driverSectorBest) return 'text-cyan';
  return 'text-amber';
}

export function LivePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const sessions = useSessions(SEASON);
  const sessionList = sessions.data?.sessions ?? [];

  const requestedKey = Number(searchParams.get('session'));
  const selectedKey = Number.isFinite(requestedKey) && requestedKey > 0
    ? requestedKey
    : pickDefaultSession(sessionList)?.sessionKey ?? null;

  const summary = useSessionSummary(selectedKey);
  const session = summary.data?.session;
  const drivers = summary.data?.drivers ?? [];
  const laps = summary.data?.laps ?? [];

  const requestedDriver = Number(searchParams.get('driver'));
  const selectedDriver = Number.isFinite(requestedDriver) && requestedDriver > 0
    ? requestedDriver
    : drivers[0]?.number ?? null;

  const telemetry = useTelemetry(selectedKey, selectedDriver);
  const points: TelemetryPoint[] = telemetry.data?.series.points ?? [];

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
  };

  return (
    <div className="pb-24">
      <PageIntro
        eyebrow={`${SEASON} · Timing & telemetry`}
        title="Session timing, sample by sample"
        description="Laps, sector splits, speed traces, stint strategy and track conditions. OpenF1 data is normalised and cached by the PitLane API — free historical sessions first, real-time when a key is configured."
        meta={
          <>
            {session?.isLive ? <Tag tone="live">Live session</Tag> : <Tag tone="muted">Replay · last session</Tag>}
            <div>
              <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Sessions indexed</p>
              <p className="num text-xl text-chalk">{sessionList.length || '—'}</p>
            </div>
          </>
        }
      />

      <div className="shell space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-line pb-5">
          <label className="flex w-full max-w-full min-w-0 flex-col gap-2 sm:w-auto">
            <span className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Session</span>
            <select
              value={selectedKey ?? ''}
              onChange={(event) => setParam('session', Number(event.target.value))}
              className="num w-full max-w-full border border-line bg-ink px-3 py-2 text-[12px] text-chalk outline-none focus:border-accent sm:w-[320px]"
            >
              {sessionList.length === 0 ? <option value="">No sessions published</option> : null}
              {sessionList.slice(0, 40).map((entry) => (
                <option key={entry.sessionKey} value={entry.sessionKey}>
                  {entry.circuitShortName} · {entry.name} · {formatDateTime(entry.dateStart)}
                </option>
              ))}
            </select>
          </label>

          <label className="flex w-full max-w-full min-w-0 flex-col gap-2 sm:w-auto">
            <span className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Telemetry driver</span>
            <select
              value={selectedDriver ?? ''}
              onChange={(event) => setParam('driver', Number(event.target.value))}
              className="num w-full max-w-full border border-line bg-ink px-3 py-2 text-[12px] text-chalk outline-none focus:border-accent sm:w-[280px]"
            >
              {drivers.map((driver) => (
                <option key={driver.number} value={driver.number}>
                  {driver.number} · {driver.fullName} ({driver.teamName})
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center gap-3">
            {summary.data?.meta.stale ? <Tag tone="muted">Served stale</Tag> : null}
            <ActionButton onClick={() => void summary.refetch()}>Refresh session</ActionButton>
          </div>
        </div>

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
              message={summary.error instanceof Error ? summary.error.message : 'This session has no published timing data yet.'}
              action={<ActionButton onClick={() => void summary.refetch()}>Retry session</ActionButton>}
            />
          </Panel>
        ) : null}

        {session ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Panel className="p-5">
                <Metric
                  label="Session"
                  value={session.name}
                  hint={`${session.circuitShortName} · ${session.countryName}`}
                />
              </Panel>
              <Panel className="p-5">
                <Metric
                  label="Track temperature"
                  value={weather ? `${weather.trackTemperature.toFixed(1)}°` : '—'}
                  hint={
                    weather
                      ? `Air ${weather.airTemperature.toFixed(1)}° · Humidity ${
                          weather.humidity <= 1.5 ? Math.round(weather.humidity * 100) : Math.round(weather.humidity)
                        }%`
                      : 'Not published'
                  }
                />
              </Panel>
              <Panel className="p-5">
                <Metric
                  label="Fastest lap"
                  value={formatLapTime(bestLap)}
                  unit="s"
                  hint={`${drivers.length} drivers classified`}
                />
              </Panel>
              <Panel className="p-5">
                <Metric
                  label="Telemetry points"
                  value={telemetry.data?.series.points.length ?? '—'}
                  hint={
                    telemetry.data
                      ? `from ${telemetry.data.series.downsampledFrom.toLocaleString('en-GB')} samples · peak ${telemetry.data.series.maxSpeed} km/h`
                      : 'Select a driver'
                  }
                />
              </Panel>
            </div>

            <Reveal>
              <Panel>
                <PanelHead
                  index="DELTAS"
                  title="Lap deltas"
                  meta={
                    selectedDriver
                      ? `${laps.filter((lap) => lap.driverNumber === selectedDriver).length} laps vs own best`
                      : 'Select a driver'
                  }
                />
                <div className="p-5">
                  <LapDeltaStrip
                    laps={laps.filter((lap) => lap.driverNumber === selectedDriver)}
                    color={drivers.find((driver) => driver.number === selectedDriver)?.teamColor ?? '#ff2d1c'}
                  />
                </div>
              </Panel>
            </Reveal>

            <Reveal>
              <Panel>
                <PanelHead
                  index="LAPS"
                  title="Timing table"
                  meta={`${laps.length} laps · sectors vs session best`}
                  action={
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="num text-[9px] uppercase tracking-[0.16em] text-violet">Purple session best</span>
                      <span className="num text-[9px] uppercase tracking-[0.16em] text-cyan">Cyan driver best</span>
                      <span className="num text-[9px] uppercase tracking-[0.16em] text-amber">Amber slower</span>
                    </div>
                  }
                />
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[860px] border-collapse">
                    <thead>
                      <tr className="border-b border-line">
                        {['Rank', 'Driver', 'Team', 'Lap', 'S1', 'S2', 'S3', 'Lap time', 'Gap', 'Best'].map((label, index) => (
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
                      {sortedRows.map((row, index) => {
                        const driver = row.driver;
                        if (!driver) return null;
                        const own = driverBestSectors.get(driver.number);
                        const gap = row.best !== null && bestLap !== null ? row.best - bestLap : null;
                        return (
                          <tr key={driver.number} className="data-row border-b border-line/50">
                            <td className="num px-3 py-2.5 text-right text-[11px] text-ash-dim">{index + 1}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <span className="inline-block h-4 w-[2px]" style={{ backgroundColor: driver.teamColor }} aria-hidden />
                                <span className="text-[13px] text-chalk">{driver.fullName}</span>
                                <span className="num text-[10px] text-ash-dim">{driver.code}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-[12px] text-ash">{driver.teamName}</td>
                            <td className="num px-3 py-2.5 text-right text-[12px] text-ash">{row.lap.lapNumber}</td>
                            {(['sector1', 'sector2', 'sector3'] as const).map((sectorKey, sectorIndex) => {
                              const value = row.lap[sectorKey];
                              const bestKey = (['s1', 's2', 's3'] as const)[sectorIndex] ?? 's1';
                              return (
                                <td key={sectorKey} className={`num px-3 py-2.5 text-right text-[12px] ${sectorClass(value, bestSectors[bestKey], own?.[bestKey] ?? null)}`}>
                                  {value === null ? '—' : value.toFixed(3)}
                                </td>
                              );
                            })}
                            <td className="num px-3 py-2.5 text-right text-[12.5px] text-chalk">{formatLapTime(row.lap.duration)}</td>
                            <td className="num px-3 py-2.5 text-right text-[11.5px] text-ash">
                              {gap === null ? '—' : gap === 0 ? 'BEST' : `+${gap.toFixed(3)}`}
                            </td>
                            <td className="num px-3 py-2.5 text-right text-[11.5px] text-ash-dim">{formatLapTime(row.best)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {sortedRows.length === 0 ? (
                  <StateBlock title="No laps published" message="OpenF1 has not published lap data for this session yet." />
                ) : null}
              </Panel>
            </Reveal>

            <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <Panel>
                <PanelHead
                  index="TRACE"
                  title="Speed trace"
                  meta={
                    telemetry.data
                      ? `${telemetry.data.series.points.length} pts · DRS ${telemetry.data.series.drsOpenPercent}% · Full throttle ${telemetry.data.series.fullThrottlePercent}%`
                      : 'No samples'
                  }
                />
                <div className="p-4">
                  {telemetry.isLoading ? <LoadingBlock label="Loading telemetry" rows={2} /> : null}
                  {telemetry.isError ? (
                    <StateBlock
                      tone="error"
                      title="Telemetry unavailable"
                      message="Car data for this driver is not published for the session."
                      action={<ActionButton onClick={() => void telemetry.refetch()}>Retry</ActionButton>}
                    />
                  ) : null}
                  {points.length > 0 ? <TelemetryTrace points={points} color={drivers.find((driver) => driver.number === selectedDriver)?.teamColor ?? '#ff2d1c'} /> : null}
                </div>
                <div className="hairline mx-5 mt-2 flex flex-wrap gap-x-6 gap-y-2 py-3">
                  <span className="num text-[10px] uppercase tracking-[0.16em] text-ash-dim">
                    Peak {telemetry.data?.series.maxSpeed ?? '—'} km/h
                  </span>
                  <span className="num text-[10px] uppercase tracking-[0.16em] text-ash-dim">
                    Average {telemetry.data?.series.averageSpeed ?? '—'} km/h
                  </span>
                  <span className="num text-[10px] uppercase tracking-[0.16em] text-ash-dim">
                    Cyan bands = braking
                  </span>
                </div>
              </Panel>

              <div className="space-y-4">
                <Panel>
                  <PanelHead index="GAPS" title="Intervals" meta={`${intervals.length} cars`} />
                  <div className="divide-y divide-line/60">
                    {intervals.slice(0, 8).map((interval) => {
                      const driver = drivers.find((candidate) => candidate.number === interval.driverNumber);
                      return (
                        <div key={interval.driverNumber} className="flex items-center gap-3 px-5 py-2.5">
                          <span className="inline-block h-3.5 w-[2px]" style={{ backgroundColor: driver?.teamColor ?? '#2c2c36' }} aria-hidden />
                          <span className="flex-1 text-[12.5px] text-chalk">{driver?.code ?? interval.driverNumber}</span>
                          <span className="num w-16 text-right text-[11.5px] text-ash">{interval.intervalLabel}</span>
                          <span className="num w-20 text-right text-[11.5px] text-chalk">{interval.gapToLeaderLabel}</span>
                        </div>
                      );
                    })}
                    {intervals.length === 0 ? <StateBlock title="No interval data" message="Real-time intervals are only published during race sessions." /> : null}
                  </div>
                </Panel>

                <Panel>
                  <PanelHead index="STRATEGY" title="Stints" meta={`${stints.length} stints`} />
                  <div className="max-h-[280px] space-y-2 overflow-y-auto p-4">
                    {stints.slice(0, 24).map((stint) => {
                      const driver = drivers.find((candidate) => candidate.number === stint.driverNumber);
                      const totalLaps = Math.max(...stints.map((entry) => entry.lapEnd), 1);
                      return (
                        <div key={`${stint.driverNumber}-${stint.stintNumber}`} className="flex items-center gap-3">
                          <span className="num w-10 text-[11px] text-ash-dim">{driver?.code ?? stint.driverNumber}</span>
                          <div className="flex-1">
                            <BarMeter
                              value={stint.lapEnd - stint.lapStart + 1}
                              max={totalLaps}
                              color={compoundColor(stint.compound)}
                              height={6}
                            />
                          </div>
                          <span className="num w-24 text-right text-[10px] uppercase tracking-[0.12em] text-ash">
                            {stint.compound} {stint.lapStart}-{stint.lapEnd}
                          </span>
                        </div>
                      );
                    })}
                    {stints.length === 0 ? <StateBlock title="No stint data" message="Stint strategy is not published for this session." /> : null}
                  </div>
                </Panel>
              </div>
            </div>

            {weather ? (
              <Panel className="p-5">
                <div className="grid gap-5 sm:grid-cols-3 lg:grid-cols-6">
                  <Metric label="Air" value={`${weather.airTemperature.toFixed(1)}°`} />
                  <Metric label="Track" value={`${weather.trackTemperature.toFixed(1)}°`} />
                  <Metric
                    label="Humidity"
                    value={`${weather.humidity <= 1.5 ? Math.round(weather.humidity * 100) : Math.round(weather.humidity)}%`}
                  />
                  <Metric label="Pressure" value={`${weather.pressure.toFixed(0)}`} unit="mbar" />
                  <Metric label="Wind" value={`${weather.windSpeed.toFixed(1)}`} unit="m/s" hint={`${weather.windDirection}°`} />
                  <Metric label="Rainfall" value={weather.rainfall > 0 ? 'YES' : 'NO'} />
                </div>
              </Panel>
            ) : null}
          </>
        ) : null}

        {!summary.isLoading && !summary.isError && !session && !sessions.isLoading ? (
          <Panel>
            <StateBlock
              title="No session selected"
              message="OpenF1 publishes sessions from 2023 onward. Pick a session above, or check back after the next race weekend."
            />
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
