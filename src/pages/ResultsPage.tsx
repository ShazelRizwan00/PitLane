import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SEASON, useCalendar, useRaceResults, useSeasonResults } from '@/api/hooks';
import { ChequeredFlagScene } from '@/components/results/ChequeredFlagScene';
import { ClassificationTableScene } from '@/components/results/ClassificationTableScene';
import { GapFieldScene } from '@/components/results/GapFieldScene';
import { GridToFlagScene } from '@/components/results/GridToFlagScene';
import { PodiumStageScene } from '@/components/results/PodiumStageScene';
import { RaceMomentsScene } from '@/components/results/RaceMomentsScene';
import { RoundSelectorRail } from '@/components/results/RoundSelectorRail';
import { WinnerRevealScene } from '@/components/results/WinnerRevealScene';
import { getLeaderLaps } from '@/components/results/resultsUtils';
import { ActionButton, LoadingBlock, Panel, StateBlock } from '@/components/ui/kit';

function sourceLabelFor(provider: string | undefined): string {
  if (!provider) return 'Jolpica F1 API';
  if (provider === 'jolpica') return 'Jolpica F1 API';
  if (provider === 'openf1') return 'OpenF1 API';
  return provider.toUpperCase();
}

export function ResultsPage() {
  const reduce = useReducedMotion();
  const [searchParams, setSearchParams] = useSearchParams();
  const calendar = useCalendar(SEASON);
  const seasonResults = useSeasonResults(SEASON);
  const rounds = calendar.data?.rounds ?? [];

  const completedRounds = useMemo(() => {
    const classified = new Set((seasonResults.data?.rounds ?? []).map((round) => round.round));
    return rounds
      .filter((race) => classified.has(race.round) || race.hasResults)
      .sort((a, b) => a.round - b.round);
  }, [rounds, seasonResults.data]);

  const requestedRound = Number(searchParams.get('round'));
  const selectedRound =
    Number.isFinite(requestedRound) && requestedRound > 0
      ? requestedRound
      : completedRounds[completedRounds.length - 1]?.round ?? null;

  const [replayKey, setReplayKey] = useState(0);
  const [wipeToken, setWipeToken] = useState(0);

  const results = useRaceResults(SEASON, selectedRound);
  const race = results.data?.race;
  const rows = results.data?.results ?? [];
  const winner = rows[0];
  const leaderLaps = useMemo(() => getLeaderLaps(rows), [rows]);
  const dataSource = sourceLabelFor(results.data?.meta.provider);
  const winnerColor = winner?.constructor.color ?? '#29b6ff';

  const handleSelectRound = useCallback(
    (roundNum: number) => {
      if (roundNum === selectedRound) return;
      setWipeToken((t) => t + 1);
      setReplayKey((k) => k + 1);
      setSearchParams({ round: String(roundNum) }, { replace: true });
    },
    [selectedRound, setSearchParams]
  );

  const handleJumpToTable = useCallback(() => {
    document.getElementById('scene-classification')?.scrollIntoView({
      behavior: reduce ? 'auto' : 'smooth',
      block: 'start',
    });
  }, [reduce]);

  // Keyboard navigation across classified rounds
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const idx = completedRounds.findIndex((r) => r.round === selectedRound);
      if (idx < 0) return;
      if (e.key === 'ArrowRight' && idx < completedRounds.length - 1) {
        e.preventDefault();
        handleSelectRound(completedRounds[idx + 1]!.round);
      } else if (e.key === 'ArrowLeft' && idx > 0) {
        e.preventDefault();
        handleSelectRound(completedRounds[idx - 1]!.round);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [completedRounds, selectedRound, handleSelectRound]);

  return (
    <div className="min-h-screen bg-[#04060E] pb-20 text-chalk">
      {/* Fast Team-Colour Wipe on Round Change */}
      <AnimatePresence>
        {wipeToken > 0 && !reduce ? (
          <motion.div
            key={wipeToken}
            className="pointer-events-none fixed inset-y-0 z-40 w-[64vw]"
            style={{
              background: `linear-gradient(90deg, transparent 0%, ${winnerColor} 45%, rgba(243,239,230,0.8) 50%, ${winnerColor} 55%, transparent 100%)`,
              opacity: 0.24,
            }}
            initial={{ x: '-80vw' }}
            animate={{ x: '130vw' }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.44, ease: [0.16, 1, 0.3, 1] }}
            aria-hidden
          />
        ) : null}
      </AnimatePresence>

      {/* Scene 1 — Chequered Flag */}
      <ChequeredFlagScene
        race={race}
        dataSource={dataSource}
        isStale={Boolean(results.data?.meta.stale)}
        onJumpToTable={handleJumpToTable}
      />

      {/* Sticky 23-Round Selector Rail */}
      <RoundSelectorRail
        rounds={completedRounds}
        seasonResults={seasonResults.data?.rounds}
        selectedRound={selectedRound}
        onSelectRound={handleSelectRound}
        onJumpToTable={handleJumpToTable}
      />

      {/* Loading / Error States */}
      {results.isLoading ? (
        <div className="shell py-16">
          <LoadingBlock label="Loading race classification" rows={8} />
        </div>
      ) : null}

      {results.isError ? (
        <div className="shell py-16">
          <Panel>
            <StateBlock
              tone="error"
              title="Classification unavailable"
              message={
                results.error instanceof Error ? results.error.message : 'The API could not load this round.'
              }
              action={<ActionButton onClick={() => void results.refetch()}>Retry</ActionButton>}
            />
          </Panel>
        </div>
      ) : null}

      {race && winner ? (
        <>
          {/* Scene 2 — Winner Reveal */}
          <WinnerRevealScene race={race} winner={winner} replayKey={replayKey} />

          {/* Scene 3 — 3D Podium Plinths (2–1–3) */}
          <PodiumStageScene rows={rows} leaderLaps={leaderLaps} replayKey={replayKey} />

          {/* Scene 4 — Grid to Flag (Start vs Finish) */}
          <GridToFlagScene rows={rows} replayKey={replayKey} />

          {/* Scene 5 — Gap Field (Real Time-Gap Straight) */}
          <GapFieldScene rows={rows} leaderLaps={leaderLaps} />

          {/* Scene 6 — Race Moments (4 Editorial Cards) */}
          <RaceMomentsScene rows={rows} />

          {/* Scene 7 — Full Sortable, Expandable Classification */}
          <ClassificationTableScene
            race={race}
            rows={rows}
            leaderLaps={leaderLaps}
            dataSource={dataSource}
          />
        </>
      ) : null}

      {!results.isLoading && !results.isError && !race ? (
        <div className="shell py-16">
          <Panel>
            <StateBlock
              title="No classification available"
              message="Pick another round, or come back once this Grand Prix has run."
            />
          </Panel>
        </div>
      ) : null}
    </div>
  );
}
