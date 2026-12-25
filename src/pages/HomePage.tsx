import { useMemo } from 'react';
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
import { HeroStage } from '@/components/hero/HeroStage';
import { ChampionScene } from '@/components/home/ChampionScene';
import { ConstructorsScene } from '@/components/home/ConstructorsScene';
import { LastRaceScene } from '@/components/home/LastRaceScene';
import { SeasonFinaleScene } from '@/components/home/SeasonFinaleScene';
import { TitleFightScene } from '@/components/home/TitleFightScene';
import { useSelectedCar } from '@/scene/modelMode';

export function HomePage() {
  const { carId } = useSelectedCar();
  const calendar = useCalendar();
  const drivers = useDriverStandings();
  const constructors = useConstructorStandings();
  const stats = useSeasonStats();
  const seasonResults = useSeasonResults();
  const sessions = useSessions();

  const rounds = calendar.data?.rounds ?? [];
  const standings = drivers.data?.standings ?? [];
  const leader = standings[0];
  const runnerUp = standings[1];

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
  const topPredicted = prediction.data?.prediction?.entries[0];

  const heroPredictionTeaser = useMemo(() => {
    if (!prediction.data?.prediction || !topPredicted) return null;
    return {
      driverCode: topPredicted.code,
      winPct: topPredicted.winProbability * 100,
      modelVersion: prediction.data.prediction.modelVersion,
      isMock: prediction.data.provider.isMock,
    };
  }, [prediction.data, topPredicted]);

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
    <div className="bg-ink">
      {/* OPENING: Existing 3D Car Setpiece (untouched) with continuous handoff overlays */}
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

      {/* SCENE 1: Season Finale — Abu Dhabi Grand Prix (Forecast vs Actual) */}
      <SeasonFinaleScene
        carId={carId}
        race={targetRace}
        roundNumber={targetRound}
        results={lastRound?.results ?? []}
        standings={standings}
        prediction={prediction.data}
        predictionLoading={prediction.isLoading}
        predictionError={prediction.isError}
      />

      {/* SCENE 2: The Champion */}
      <ChampionScene
        standings={standings}
        racesCompleted={stats.data?.stats.racesCompleted ?? 0}
        racesScheduled={stats.data?.stats.racesScheduled ?? rounds.length}
        titleMargin={stats.data?.stats.driverTitleMargin ?? 0}
        loading={drivers.isLoading}
        error={drivers.isError}
        onRetry={() => void drivers.refetch()}
      />

      {/* SCENE 3: The Title Fight (Pinned Scroll-Scrubbed Chart) */}
      <TitleFightScene
        standings={standings}
        rounds={seasonResults.data?.rounds ?? []}
        calendar={rounds}
        loading={drivers.isLoading || seasonResults.isLoading}
      />

      {/* SCENE 4: The Last Race (Podium, Classification & Replays) */}
      <LastRaceScene
        race={lastRound?.race}
        roundNumber={lastRound?.round ?? targetRound}
        raceName={lastRound?.raceName ?? targetRace?.name ?? 'Abu Dhabi Grand Prix'}
        results={lastRound?.results ?? []}
        sessions={sessions.data?.sessions ?? []}
        sessionsLoading={sessions.isLoading}
      />

      {/* SCENE 5: Constructors' Championship (Full-Width Comparison) */}
      <ConstructorsScene
        standings={constructors.data?.standings ?? []}
        titleMargin={stats.data?.stats.constructorTitleMargin ?? 0}
        loading={constructors.isLoading}
      />
    </div>
  );
}
