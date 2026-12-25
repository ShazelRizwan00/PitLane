import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Lap, TelemetryPoint } from '@shared/schemas';
import { SEASON, useSessionSummary, useSessions, useTelemetry } from '@/api/hooks';
import { CockpitHud } from '@/components/live/CockpitHud';
import { FinishOrderScene } from '@/components/live/FinishOrderScene';
import { GhostBattleScene } from '@/components/live/GhostBattleScene';
import { IgnitionScene } from '@/components/live/IgnitionScene';
import { LapTelemetryScene } from '@/components/live/LapTelemetryScene';
import { OnboardAtmosphere } from '@/components/live/OnboardAtmosphere';
import { RacePaceScene } from '@/components/live/RacePaceScene';
import { StrategyScene } from '@/components/live/StrategyScene';
import { TimingTowerScene } from '@/components/live/TimingTowerScene';
import { EngineAudioSynth } from '@/components/live/engineAudio';
import { isRedBullDriver, pickDefaultLap, sampleTelemetryAtTime } from '@/components/live/liveUtils';
import type { SelectOption } from '@/components/ui/SelectMenu';
import { ActionButton, LoadingBlock, StateBlock } from '@/components/ui/kit';
import { formatDateTime, formatLapTime } from '@/lib/format';
import { pickDefaultSession } from '@/lib/sessions';
import { useSelectedCar } from '@/scene/modelMode';

export function LivePage() {
  const { carId, spec: activeCar } = useSelectedCar();
  const [searchParams, setSearchParams] = useSearchParams();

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
  const stints = summary.data?.stints ?? [];
  const intervals = summary.data?.intervals ?? [];
  const results = summary.data?.result ?? [];
  const weather = summary.data?.weather ?? null;

  const requestedDriver = Number(searchParams.get('driver'));
  const selectedDriver = useMemo(() => {
    if (Number.isFinite(requestedDriver) && requestedDriver > 0) return requestedDriver;
    // Prefer race winner from official result if available, otherwise first driver.
    const winner = results.find((r) => r.position === 1)?.driverNumber;
    return winner ?? drivers[0]?.number ?? null;
  }, [requestedDriver, results, drivers]);

  const activeDriver = useMemo(
    () => drivers.find((d) => d.number === selectedDriver),
    [drivers, selectedDriver]
  );
  const activeTeamColor = activeDriver?.teamColor ?? '#29b6ff';

  const driverLaps = useMemo(
    () =>
      laps
        .filter((l) => l.driverNumber === selectedDriver)
        .sort((a, b) => a.lapNumber - b.lapNumber),
    [laps, selectedDriver]
  );

  const driverStints = useMemo(
    () => stints.filter((s) => s.driverNumber === selectedDriver),
    [stints, selectedDriver]
  );

  const sessionMaxLap = useMemo(
    () => Math.max(...laps.map((l) => l.lapNumber), ...results.map((r) => r.numberOfLaps), 0),
    [laps, results]
  );

  // Selected lap (defaults to fastest clean lap with dateStart)
  const requestedLap = Number(searchParams.get('lap'));
  const [manualLap, setManualLap] = useState<number | null>(
    Number.isFinite(requestedLap) && requestedLap > 0 ? requestedLap : null
  );

  const defaultLap = useMemo(() => pickDefaultLap(driverLaps), [driverLaps]);
  const selectedLapNumber = useMemo(() => {
    if (manualLap !== null && driverLaps.some((l) => l.lapNumber === manualLap)) {
      return manualLap;
    }
    return defaultLap?.lapNumber ?? null;
  }, [manualLap, driverLaps, defaultLap]);

  const activeLap = useMemo<Lap | null>(
    () => driverLaps.find((l) => l.lapNumber === selectedLapNumber) ?? null,
    [driverLaps, selectedLapNumber]
  );

  // Per-lap raw telemetry (NO whole-session downsampling!)
  const telemetry = useTelemetry(selectedKey, selectedDriver, selectedLapNumber);
  const points: TelemetryPoint[] = telemetry.data?.series.points ?? [];
  const lapDuration = useMemo(() => {
    if (points.length >= 2) {
      const lastT = points[points.length - 1]?.t ?? 0;
      if (lastT > 0) return lastT;
    }
    return activeLap?.duration ?? 0;
  }, [points, activeLap]);

  // Ghost Battle second driver & lap
  const [ghostDriverNum, setGhostDriverNum] = useState<number | null>(null);
  const [ghostLapNum, setGhostLapNum] = useState<number | null>(null);

  const resolvedGhostDriver = useMemo(() => {
    if (ghostDriverNum !== null && ghostDriverNum !== selectedDriver && drivers.some((d) => d.number === ghostDriverNum)) {
      return ghostDriverNum;
    }
    // Default rival: P2 if viewing P1, otherwise P1 (or first other driver)
    const p1 = results.find((r) => r.position === 1)?.driverNumber;
    const p2 = results.find((r) => r.position === 2)?.driverNumber;
    const candidate = p1 && p1 !== selectedDriver ? p1 : p2 && p2 !== selectedDriver ? p2 : drivers.find((d) => d.number !== selectedDriver)?.number;
    return candidate ?? null;
  }, [ghostDriverNum, selectedDriver, drivers, results]);

  const ghostDriver = useMemo(
    () => drivers.find((d) => d.number === resolvedGhostDriver),
    [drivers, resolvedGhostDriver]
  );

  const ghostDriverLaps = useMemo(
    () =>
      laps
        .filter((l) => l.driverNumber === resolvedGhostDriver)
        .sort((a, b) => a.lapNumber - b.lapNumber),
    [laps, resolvedGhostDriver]
  );

  const resolvedGhostLapNum = useMemo(() => {
    if (ghostLapNum !== null && ghostDriverLaps.some((l) => l.lapNumber === ghostLapNum)) {
      return ghostLapNum;
    }
    // Prefer same lap number if it has dateStart, else rival's fastest clean lap
    if (
      selectedLapNumber !== null &&
      ghostDriverLaps.some((l) => l.lapNumber === selectedLapNumber && Boolean(l.dateStart))
    ) {
      return selectedLapNumber;
    }
    return pickDefaultLap(ghostDriverLaps)?.lapNumber ?? null;
  }, [ghostLapNum, ghostDriverLaps, selectedLapNumber]);

  const ghostLap = useMemo(
    () => ghostDriverLaps.find((l) => l.lapNumber === resolvedGhostLapNum) ?? null,
    [ghostDriverLaps, resolvedGhostLapNum]
  );

  const ghostTelemetry = useTelemetry(selectedKey, resolvedGhostDriver, resolvedGhostLapNum);
  const ghostPoints: TelemetryPoint[] = ghostTelemetry.data?.series.points ?? [];

  // Shared playhead state driving Cockpit HUD, Scene 3, Scene 4, and 3D car
  const [progress, setProgress] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speedMultiplier, setSpeedMultiplier] = useState(1);

  // Driver-change team-colour wipe trigger
  const [wipeToken, setWipeToken] = useState(0);

  // Optional RPM-tied Web Audio synthesizer (OFF by default!)
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [scrubAudioActive, setScrubAudioActive] = useState(false);
  const scrubTimerRef = useRef<number | null>(null);
  const synthRef = useRef<EngineAudioSynth | null>(null);

  useEffect(() => {
    return () => {
      if (scrubTimerRef.current !== null) window.clearTimeout(scrubTimerRef.current);
      synthRef.current?.dispose();
      synthRef.current = null;
    };
  }, []);

  const pulseScrubAudio = useCallback(() => {
    if (!audioEnabled) return;
    setScrubAudioActive(true);
    if (scrubTimerRef.current !== null) window.clearTimeout(scrubTimerRef.current);
    scrubTimerRef.current = window.setTimeout(() => {
      setScrubAudioActive(false);
      scrubTimerRef.current = null;
    }, 200);
  }, [audioEnabled]);

  const toggleAudio = useCallback(() => {
    setAudioEnabled((prev) => {
      const next = !prev;
      if (next) {
        if (!synthRef.current) synthRef.current = new EngineAudioSynth();
        synthRef.current.enable();
      } else {
        synthRef.current?.disable();
      }
      return next;
    });
  }, []);

  // Reset playhead when lap or driver changes
  useEffect(() => {
    setPlaying(false);
    setProgress(0);
  }, [selectedKey, selectedDriver, selectedLapNumber]);

  // 60fps requestAnimationFrame playback loop
  useEffect(() => {
    if (!playing || lapDuration <= 0 || points.length < 2) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setProgress((prev) => {
        const next = prev + (dtSec * speedMultiplier) / lapDuration;
        if (next >= 1) {
          setPlaying(false);
          return 1;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [playing, lapDuration, speedMultiplier, points.length]);

  // Shift-aware 60fps interpolated active sample from shared playhead
  const playheadTime = progress * lapDuration;
  const activeSample = useMemo<TelemetryPoint | null>(
    () => sampleTelemetryAtTime(points, playheadTime),
    [points, playheadTime]
  );

  const currentSector = useMemo<'S1' | 'S2' | 'S3' | null>(() => {
    if (!activeLap || activeLap.sector1 === null) return null;
    if (playheadTime < activeLap.sector1) return 'S1';
    if (activeLap.sector2 !== null && playheadTime < activeLap.sector1 + activeLap.sector2) return 'S2';
    return 'S3';
  }, [activeLap, playheadTime]);

  // Drive optional 2026 V6 engine synth from interpolated telemetry sample
  useEffect(() => {
    if (!audioEnabled || !synthRef.current) return;
    const isTabHidden = typeof document !== 'undefined' && document.hidden;
    synthRef.current.update({
      rpm: activeSample?.rpm ?? 0,
      throttle: activeSample?.throttle ?? 0,
      speed: activeSample?.speed ?? 0,
      brake: activeSample?.brake ?? 0,
      gear: activeSample?.gear ?? 0,
      active: (playing || scrubAudioActive) && activeSample !== null && !isTabHidden,
    });
  }, [audioEnabled, activeSample, playing, scrubAudioActive]);

  // Mute immediately when tab loses visibility
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && synthRef.current) {
        synthRef.current.update({
          rpm: 0,
          throttle: 0,
          speed: 0,
          brake: 0,
          gear: 0,
          active: false,
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Keyboard shortcuts (ignored while typing in inputs/menus)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space' && points.length >= 2) {
        e.preventDefault();
        setPlaying((p) => (progress >= 1 ? true : !p));
        if (progress >= 1) setProgress(0);
      } else if (e.key === 'ArrowRight' && points.length >= 2) {
        e.preventDefault();
        setProgress((p) => Math.min(1, p + 0.02));
      } else if (e.key === 'ArrowLeft' && points.length >= 2) {
        e.preventDefault();
        setProgress((p) => Math.max(0, p - 0.02));
      } else if (e.key === '[') {
        setSpeedMultiplier((m) => (m === 1 ? 0.5 : 0.25));
      } else if (e.key === ']') {
        setSpeedMultiplier((m) => (m === 0.25 ? 0.5 : 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [points.length, progress]);

  // SelectMenu options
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

  const buildLapOptions = (list: Lap[]): SelectOption[] =>
    list.map((lap) => ({
      value: String(lap.lapNumber),
      label: `Lap ${lap.lapNumber}${lap.duration ? ` · ${formatLapTime(lap.duration)}` : ''}`,
      sublabel: lap.isPitOutLap ? 'Pit out lap' : lap.dateStart ? 'Telemetry ready' : 'No timestamp',
      badge: lap.isPitOutLap ? 'PIT' : undefined,
    }));

  const lapOptions = useMemo(() => buildLapOptions(driverLaps), [driverLaps]);
  const ghostLapOptions = useMemo(() => buildLapOptions(ghostDriverLaps), [ghostDriverLaps]);

  const setParam = useCallback(
    (key: string, value: number) => {
      const next = new URLSearchParams(searchParams);
      next.set(key, String(value));
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const handleSelectSession = (key: number) => {
    setManualLap(null);
    setGhostDriverNum(null);
    setGhostLapNum(null);
    const next = new URLSearchParams(searchParams);
    next.set('session', String(key));
    next.delete('driver');
    next.delete('lap');
    setSearchParams(next, { replace: true });
  };

  const handleSelectDriver = (driverNum: number) => {
    if (driverNum !== selectedDriver) {
      setWipeToken((t) => t + 1);
      setManualLap(null);
      setParam('driver', driverNum);
    }
  };

  const handleSelectLap = (lapNum: number) => {
    setManualLap(lapNum);
    setParam('lap', lapNum);
  };

  const handleSelectLapAndScroll = (lapNum: number) => {
    handleSelectLap(lapNum);
    document.getElementById('scene-lap')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectDriverFromTable = (driverNum: number) => {
    handleSelectDriver(driverNum);
    document.getElementById('scene-cockpit')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const rawBrake = activeSample?.brake ?? 0;
  const brakePct = rawBrake > 1 ? Math.min(100, rawBrake) : rawBrake > 0 ? 100 : 0;
  const carLabel = `${activeCar.year} ${activeCar.shortName}`;
  const isMismatchRig = activeDriver !== undefined && !isRedBullDriver(activeDriver);

  return (
    <div className="min-h-screen bg-[#04060E] pb-20 text-chalk">
      <OnboardAtmosphere
        speedKmh={playing ? activeSample?.speed ?? 0 : 0}
        brakePct={brakePct}
        wipeToken={wipeToken}
        wipeColor={activeTeamColor}
      />

      {/* Scene 1 — Ignition */}
      <IgnitionScene
        carId={carId}
        carLabel={carLabel}
        session={session}
        activeDriver={activeDriver}
        activeTeamColor={activeTeamColor}
        liveSample={activeSample}
        weather={weather}
        audioEnabled={audioEnabled}
        onToggleAudio={toggleAudio}
      />

      {/* Global loading / error guards for session summary */}
      {sessions.isError ? (
        <div className="shell py-14">
          <StateBlock
            tone="error"
            title="Live timing feed unavailable"
            message="Could not reach OpenF1 session index."
            action={<ActionButton onClick={() => void sessions.refetch()}>Retry</ActionButton>}
          />
        </div>
      ) : summary.isLoading && !summary.data ? (
        <div className="shell py-14">
          <LoadingBlock rows={6} />
        </div>
      ) : summary.isError && !summary.data ? (
        <div className="shell py-14">
          <StateBlock
            tone="error"
            title="Unable to load session summary"
            message="OpenF1 did not return timing data for this session."
            action={<ActionButton onClick={() => void summary.refetch()}>Retry</ActionButton>}
          />
        </div>
      ) : (
        <>
          {/* Shared sticky scope: Cockpit HUD stays pinned across Scene 3 (The Lap) & Scene 4 (Ghost Battle) */}
          <div className="relative">
            {/* Scene 2 — Cockpit (Sticky Pinned HUD) */}
            <CockpitHud
              sessionOptions={sessionOptions}
              selectedKey={selectedKey}
              onSelectSession={handleSelectSession}
              driverOptions={driverOptions}
              selectedDriver={selectedDriver}
              onSelectDriver={handleSelectDriver}
              lapOptions={lapOptions}
              selectedLapNumber={selectedLapNumber}
              onSelectLap={handleSelectLap}
              activeLap={activeLap}
              activeDriverCode={activeDriver?.code ?? '—'}
              activeDriverTeam={activeDriver?.teamName ?? 'OpenF1'}
              teamColor={activeTeamColor}
              sample={activeSample}
              sampleTime={playheadTime}
              lapDuration={lapDuration}
              currentSector={currentSector}
              audioEnabled={audioEnabled}
              onToggleAudio={toggleAudio}
              carLabel={carLabel}
              isMismatchRig={isMismatchRig}
            />

            {/* Scene 3 — The Lap */}
            <LapTelemetryScene
              activeLap={activeLap}
              driverCode={activeDriver?.code ?? '—'}
              teamColor={activeTeamColor}
              points={points}
              downsampledFrom={telemetry.data?.series.downsampledFrom ?? points.length}
              maxSpeed={telemetry.data?.series.maxSpeed ?? 0}
              averageSpeed={telemetry.data?.series.averageSpeed ?? 0}
              fullThrottlePercent={telemetry.data?.series.fullThrottlePercent ?? 0}
              isLoading={telemetry.isLoading}
              isError={telemetry.isError}
              progress={progress}
              playing={playing}
              speedMultiplier={speedMultiplier}
              onTogglePlay={() => {
                if (progress >= 1) setProgress(0);
                setPlaying((p) => !p);
              }}
              onReset={() => {
                setPlaying(false);
                setProgress(0);
              }}
              onStep={(delta) => setProgress((p) => Math.min(1, Math.max(0, p + delta)))}
              onSetSpeedMultiplier={setSpeedMultiplier}
              onScrub={(next) => {
                setPlaying(false);
                setProgress(next);
                pulseScrubAudio();
              }}
              onRetry={() => void telemetry.refetch()}
            />

            {/* Scene 4 — Ghost Battle */}
            <GhostBattleScene
              primaryDriver={activeDriver}
              primaryLap={activeLap}
              primaryPoints={points}
              ghostDriver={ghostDriver}
              ghostLap={ghostLap}
              ghostPoints={ghostPoints}
              ghostDrivers={drivers}
              results={results}
              ghostLapOptions={ghostLapOptions}
              selectedGhostDriver={resolvedGhostDriver}
              selectedGhostLapNumber={resolvedGhostLapNum}
              onSelectGhostDriver={(num) => {
                setGhostDriverNum(num);
                setGhostLapNum(null);
              }}
              onSelectGhostLap={(lapNum) => setGhostLapNum(lapNum)}
              isLoading={ghostTelemetry.isLoading}
              isError={ghostTelemetry.isError}
              progress={progress}
              onScrub={(next) => {
                setPlaying(false);
                setProgress(next);
                pulseScrubAudio();
              }}
            />
          </div>

          {/* Scene 5 — Race Pace */}
          <RacePaceScene
            laps={driverLaps}
            stints={driverStints}
            sessionMaxLap={sessionMaxLap}
            driverCode={activeDriver?.code ?? '—'}
            teamColor={activeTeamColor}
            selectedLapNumber={selectedLapNumber}
            onSelectLap={handleSelectLapAndScroll}
          />

          {/* Scene 6 — Timing Tower */}
          <TimingTowerScene
            drivers={drivers}
            laps={laps}
            results={results}
            selectedDriver={selectedDriver}
            onSelectDriver={handleSelectDriverFromTable}
          />

          {/* Scene 7 — Strategy */}
          <StrategyScene
            drivers={drivers}
            stints={stints}
            results={results}
            selectedDriver={selectedDriver}
            onSelectDriver={handleSelectDriverFromTable}
          />

          {/* Scene 8 — The Finish */}
          <FinishOrderScene
            drivers={drivers}
            results={results}
            intervals={intervals}
            selectedDriver={selectedDriver}
            onSelectDriver={handleSelectDriverFromTable}
          />
        </>
      )}
    </div>
  );
}
