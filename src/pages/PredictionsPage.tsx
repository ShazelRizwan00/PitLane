import { useQueryClient } from '@tanstack/react-query';
import { useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  PredictionApiResponseSchema,
  type PredictionTarget,
} from '@shared/prediction';
import type { RaceResult } from '@shared/schemas';
import {
  SEASON,
  queryKeys,
  useCalendar,
  useDriverStandings,
  usePrediction,
  useSeasonResults,
} from '@/api/hooks';
import { apiGet } from '@/api/http';
import { CarHandoffScene } from '@/components/predictions/CarHandoffScene';
import { FavouriteScene } from '@/components/predictions/FavouriteScene';
import { FullGridScene } from '@/components/predictions/FullGridScene';
import {
  LIGHTS_OUT_STORAGE_KEY,
  LightsOutOverlay,
} from '@/components/predictions/LightsOutOverlay';
import { RoundTimelineScene } from '@/components/predictions/RoundTimelineScene';
import { UnderHoodScene } from '@/components/predictions/UnderHoodScene';
import { VerdictDuelScene } from '@/components/predictions/VerdictDuelScene';
import {
  classifyProviderStatus,
  isGeneratedAfterRace,
} from '@/components/predictions/pitWallUtils';
import { playWipeSwoosh } from '@/components/predictions/verdictAudio';
import { useSelectedCar } from '@/scene/modelMode';

/**
 * AI Predictions — "The Verdict".
 * Seven calm, high-contrast documentary scenes answering:
 * "What did the model predict, and was it right?"
 * Note: AiChamberScene stays 100% untouched.
 */
export function PredictionsPage() {
  const reduce = useReducedMotion();
  const queryClient = useQueryClient();
  const { carId } = useSelectedCar();
  const [searchParams, setSearchParams] = useSearchParams();

  const calendar = useCalendar();
  const standings = useDriverStandings();
  const seasonResults = useSeasonResults();

  const [target, setTarget] = useState<PredictionTarget>('race');
  const [scanTrigger, setScanTrigger] = useState(0);
  const [chamberXray, setChamberXray] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [wipeEpoch, setWipeEpoch] = useState(0);
  const [rerunning, setRerunning] = useState(false);
  const [rerunNotice, setRerunNotice] = useState<string | null>(null);

  // Scene 1 — Lights out (first visit per session, skipped under reduced motion, or ?lights=1)
  const [showLights, setShowLights] = useState(() => {
    if (typeof window === 'undefined') return false;
    const forceLights = new URLSearchParams(window.location.search).get('lights') === '1';
    if (forceLights) return true;
    try {
      return window.sessionStorage.getItem(LIGHTS_OUT_STORAGE_KEY) !== '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (reduce === true && showLights) {
      setShowLights(false);
    }
  }, [reduce, showLights]);

  const dismissLights = useCallback(() => {
    setShowLights(false);
    try {
      window.sessionStorage.setItem(LIGHTS_OUT_STORAGE_KEY, '1');
    } catch {
      // Storage unavailable.
    }
  }, []);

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
  const pred = data?.prediction ?? null;
  const entries = pred?.entries ?? [];
  const selectedRound = rounds.find((race) => race.round === round);

  const actualResults = useMemo<RaceResult[]>(() => {
    if (!round) return [];
    const match = seasonResults.data?.rounds.find((r) => r.round === round);
    return match?.results ?? [];
  }, [seasonResults.data, round]);

  const actualByKey = useMemo(() => {
    const map = new Map<string, RaceResult>();
    for (const r of actualResults) {
      map.set(r.driver.id, r);
      map.set(r.driver.code, r);
    }
    return map;
  }, [actualResults]);

  const driverList = standings.data?.standings ?? [];
  const metaForDriver = useCallback(
    (driverId: string, code: string) => {
      const actual = actualByKey.get(driverId) ?? actualByKey.get(code);
      const standing = driverList.find((s) => s.driver.id === driverId || s.driver.code === code);
      return {
        fullName: actual?.driver.fullName ?? standing?.driver.fullName ?? code,
        familyName: actual?.driver.familyName ?? standing?.driver.familyName ?? code,
        shortTeam: actual?.constructor.shortName ?? standing?.constructor.shortName ?? '—',
        teamName: actual?.constructor.name ?? standing?.constructor.name ?? 'Constructor',
        color: actual?.constructor.color ?? standing?.constructor.color ?? '#949db0',
        wdcPos: standing?.position ?? null,
        wdcPoints: standing?.points ?? null,
      };
    },
    [actualByKey, driverList]
  );

  const statusInfo = data ? classifyProviderStatus(data) : null;
  const afterRace = isGeneratedAfterRace(pred?.generatedAt, selectedRound?.isoDateTime);
  const topEntry = entries[0];
  const topMeta = topEntry ? metaForDriver(topEntry.driverId, topEntry.code) : null;
  const topColor = topMeta?.color ?? '#27f4d2';

  const driverConfRange = useMemo<[number, number] | null>(() => {
    if (entries.length === 0) return null;
    const vals = entries.map((e) => Math.round(e.confidence * 100));
    return [Math.min(...vals), Math.max(...vals)];
  }, [entries]);

  // Keep live HTTP models pinned to race target
  useEffect(() => {
    if (statusInfo?.kind === 'live' && target !== 'race') setTarget('race');
  }, [statusInfo?.kind, target]);

  const selectRound = (nextRound: number) => {
    if (nextRound === round) return;
    const next = new URLSearchParams(searchParams);
    next.set('round', String(nextRound));
    setSearchParams(next, { replace: true });
    setScanTrigger((c) => c + 1);
    setWipeEpoch((e) => e + 1);
    setRerunNotice(null);
    playWipeSwoosh(soundEnabled);
  };

  const handleRerun = async () => {
    if (!round || rerunning) return;
    setRerunning(true);
    setRerunNotice(null);
    setScanTrigger((count) => count + 1);
    try {
      const fresh = await apiGet(
        `/predictions/${SEASON}/${round}?target=${target}&force=1`,
        PredictionApiResponseSchema
      );
      queryClient.setQueryData(queryKeys.prediction(SEASON, round, target), fresh);
      setRerunNotice(
        fresh.meta.stale
          ? 'Live model offline — showing archived snapshot without altering pre-race history.'
          : 'New inference snapshot saved alongside existing history.'
      );
    } catch (err) {
      setRerunNotice(err instanceof Error ? err.message : 'Unable to reach inference gateway.');
    } finally {
      setRerunning(false);
    }
  };

  // Honest raw overall confidence — NO artificial +40 offset.
  const overallConfidencePct = pred ? Math.round(pred.overallConfidence * 100) : 0;

  return (
    <div className="bg-ink pb-20">
      {/* SCENE 1: Lights Out (first visit only, skippable, non-blocking) */}
      <LightsOutOverlay
        visible={showLights && !reduce}
        soundEnabled={soundEnabled}
        onDone={dismissLights}
      />

      {/* SCENE 2: The Car (untouched AiChamberScene in pool of light → darkens into headline) */}
      <CarHandoffScene
        carId={carId}
        accentColor={topColor}
        scanTrigger={scanTrigger}
        round={round}
        selectedRound={selectedRound}
        xray={chamberXray}
        onToggleXray={() => setChamberXray((v) => !v)}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        statusInfo={statusInfo}
        modelVersion={pred?.modelVersion ?? null}
        generatedAt={pred?.generatedAt ?? null}
        afterRace={afterRace}
      />

      {/* SCENE 3: The Favourite (enormous scale, replaces overlapping gauges) */}
      {topEntry && topMeta && pred ? (
        <FavouriteScene
          familyName={topMeta.familyName}
          fullName={topMeta.fullName}
          teamName={topMeta.teamName}
          teamColor={topMeta.color}
          winPct={topEntry.winProbability * 100}
          expectedPosition={topEntry.expectedPosition}
          podiumPct={topEntry.podiumProbability * 100}
          overallConfidencePct={overallConfidencePct}
          driverConfRange={driverConfRange}
          afterRace={afterRace}
        />
      ) : null}

      {/* SCENE 4: Round Selector (season timeline + team-colour wipe) */}
      <RoundTimelineScene
        rounds={rounds}
        selectedRound={selectedRound}
        round={round}
        target={target}
        isLiveModel={statusInfo?.kind === 'live'}
        wipeColor={topColor}
        wipeEpoch={wipeEpoch}
        loading={calendar.isLoading}
        error={calendar.isError}
        rerunning={rerunning}
        rerunNotice={rerunNotice}
        onSelectRound={selectRound}
        onSelectTarget={setTarget}
        onRerun={() => void handleRerun()}
      />

      {/* Loading / Error / Empty states for Prediction */}
      {prediction.isLoading && !pred ? (
        <div className="shell py-14">
          <p className="text-[13.5px] text-ash">Loading forecast for Round {round}…</p>
          <div className="mt-5 h-32 animate-pulse bg-white/[0.02]" />
        </div>
      ) : null}

      {prediction.isError && !pred ? (
        <div className="shell py-14">
          <div className="border-y border-line py-8">
            <p className="text-[15px] font-medium text-chalk">Forecast unavailable</p>
            <p className="mt-1 text-[13.5px] text-ash">
              {prediction.error instanceof Error
                ? prediction.error.message
                : 'The prediction gateway did not answer.'}
            </p>
            <button
              type="button"
              onClick={() => void prediction.refetch()}
              className="mt-4 rounded-[3px] border border-line-bright px-3.5 py-1.5 text-[12px] font-medium text-chalk hover:border-chalk/60"
            >
              Retry forecast
            </button>
          </div>
        </div>
      ) : null}

      {data && !pred ? (
        <div className="shell py-14">
          <div className="border-y border-line py-8">
            <p className="text-[15px] font-medium text-chalk">No model connected</p>
            <p className="mt-1 text-[13.5px] text-ash">
              {data.message ?? 'Configure a prediction endpoint to generate forecasts.'}
            </p>
          </div>
        </div>
      ) : null}

      {pred && data && statusInfo ? (
        <>
          {/* SCENE 5: Forecast vs Result (Pinned Floodlight Sweep Reveal) */}
          <VerdictDuelScene
            round={round}
            entries={entries}
            actualResults={actualResults}
            afterRace={afterRace}
            soundEnabled={soundEnabled}
            metaForDriver={metaForDriver}
          />

          {/* SCENE 6: Calm, Crisp Full Grid Timing Tower */}
          <FullGridScene
            entries={entries}
            actualResults={actualResults}
            metaForDriver={metaForDriver}
          />

          {/* SCENE 7: Under the Hood (collapsed by default) */}
          <UnderHoodScene
            data={data}
            statusInfo={statusInfo}
            afterRace={afterRace}
            round={round}
          />
        </>
      ) : null}
    </div>
  );
}
