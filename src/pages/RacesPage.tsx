import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowDown, ArrowUpRight, LayoutGrid, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { SEASON, useCalendar, useSeasonResults } from '@/api/hooks';
import { CalendarGridView } from '@/components/calendar/CalendarGridView';
import { FlatWorldMap } from '@/components/calendar/FlatWorldMap';
import { SeasonRail } from '@/components/calendar/SeasonRail';
import { TrackReveal } from '@/components/calendar/TrackReveal';
import {
  detectWebGLSupport,
  formatInTimeMode,
  getRoundPodium,
  haversineKm,
  shouldUseFlatMap,
  totalSeasonDistanceKm,
  type TimeMode,
} from '@/components/calendar/calendarUtils';
import { playArrivalChime, playFlightSwoosh } from '@/components/calendar/tourAudio';
import { ActionButton, LoadingBlock, Segmented, StateBlock, Tag } from '@/components/ui/kit';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';
import { useQualityPreference } from '@/scene/quality';

const WorldTourGlobe = lazy(() => import('@/components/calendar/WorldTourGlobe'));

type TourPhase = 'liftoff' | 'journey' | 'finale';

function useViewportWidth(): number {
  const [width, setWidth] = useState(() => (typeof window === 'undefined' ? 1440 : window.innerWidth));
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}

function useCountdown(iso: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!iso) return;
    const id = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [iso]);
  if (!iso) return null;
  const diff = new Date(iso).getTime() - now;
  if (Number.isNaN(diff) || diff <= 0) return null;
  return {
    days: String(Math.floor(diff / 86_400_000)).padStart(2, '0'),
    hours: String(Math.floor((diff % 86_400_000) / 3_600_000)).padStart(2, '0'),
    minutes: String(Math.floor((diff % 3_600_000) / 60_000)).padStart(2, '0'),
    seconds: String(Math.floor((diff % 60_000) / 1_000)).padStart(2, '0'),
  };
}

export function RacesPage() {
  const reduce = useReducedMotion();
  const { preference: qualityPref } = useQualityPreference();
  const width = useViewportWidth();
  const webglAvailable = useMemo(() => detectWebGLSupport(), []);
  const useFlatMap = shouldUseFlatMap(width, qualityPref) || !webglAvailable;

  const calendar = useCalendar(SEASON);
  const seasonResults = useSeasonResults(SEASON);
  const rounds = calendar.data?.rounds ?? [];
  const resultsList = seasonResults.data?.rounds;

  // With reduced motion or no WebGL, open directly in Grid View.
  const canOpenTour = !reduce && (webglAvailable || width < 768);
  const [viewMode, setViewMode] = useState<'tour' | 'grid'>(() =>
    reduce || (!webglAvailable && width >= 768) ? 'grid' : 'tour'
  );
  const [timeMode, setTimeMode] = useState<TimeMode>('track');
  const [soundEnabled, setSoundEnabled] = useState(false);

  const [phase, setPhase] = useState<TourPhase>('liftoff');
  const [activeRound, setActiveRound] = useState<number>(1);
  const [arrivalFlashToken, setArrivalFlashToken] = useState(0);
  const [longHaulBlurToken, setLongHaulBlurToken] = useState(0);

  const prevRoundRef = useRef<number>(1);
  const stopRefs = useRef<Map<number, HTMLElement>>(new Map());
  const liftoffRef = useRef<HTMLElement>(null);
  const finaleRef = useRef<HTMLElement>(null);
  const autoJumpedNextRef = useRef(false);

  const upcomingRounds = useMemo(() => {
    const now = Date.now();
    return rounds
      .filter((r) => new Date(r.isoDateTime).getTime() > now)
      .sort((a, b) => a.isoDateTime.localeCompare(b.isoDateTime));
  }, [rounds]);
  const nextRace = upcomingRounds[0];
  const countdown = useCountdown(nextRace?.isoDateTime);

  const sprintCount = useMemo(() => rounds.filter((r) => r.hasSprint).length, [rounds]);
  const completedCount = useMemo(
    () => rounds.filter((r) => getRoundPodium(r.round, resultsList) !== null || r.isCompleted).length,
    [rounds, resultsList]
  );
  const totalKm = useMemo(() => totalSeasonDistanceKm(rounds), [rounds]);

  const activeRace = useMemo(
    () => rounds.find((r) => r.round === activeRound) ?? rounds[0],
    [rounds, activeRound]
  );
  const activePodium = activeRace ? getRoundPodium(activeRace.round, resultsList) : null;
  const activeAccent = activePodium?.winner.teamColor ?? '#29b6ff';

  const jumpToRound = useCallback(
    (roundNum: number) => {
      const clamped = Math.max(1, Math.min(rounds.length || 1, roundNum));
      setActiveRound(clamped);
      setPhase('journey');
      const el = stopRefs.current.get(clamped);
      if (el) {
        el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      }
    },
    [rounds.length, reduce]
  );

  // If the season is NOT complete, jump straight to the next race once loaded.
  useEffect(() => {
    if (viewMode !== 'tour' || autoJumpedNextRef.current || !nextRace) return;
    autoJumpedNextRef.current = true;
    setActiveRound(nextRace.round);
    window.setTimeout(() => jumpToRound(nextRace.round), 250);
  }, [viewMode, nextRace, jumpToRound]);

  // Trigger subtle arrival flash, long-haul motion blur, and optional sound on round change.
  useEffect(() => {
    if (viewMode !== 'tour' || rounds.length === 0) return;
    const prevNum = prevRoundRef.current;
    if (prevNum === activeRound) return;
    prevRoundRef.current = activeRound;

    const prevRace = rounds.find((r) => r.round === prevNum);
    const currRace = rounds.find((r) => r.round === activeRound);
    let isLongHaul = false;
    if (prevRace && currRace) {
      const km = haversineKm(
        { lat: prevRace.circuit.lat, lng: prevRace.circuit.long },
        { lat: currRace.circuit.lat, lng: currRace.circuit.long }
      );
      isLongHaul = km > 3_500;
    }

    setArrivalFlashToken((t) => t + 1);
    if (isLongHaul && !reduce) setLongHaulBlurToken((t) => t + 1);
    if (soundEnabled) {
      playFlightSwoosh(true, isLongHaul);
      window.setTimeout(() => playArrivalChime(true), isLongHaul ? 340 : 180);
    }
  }, [activeRound, viewMode, rounds, reduce, soundEnabled]);

  // Observe Liftoff, all 23 Journey stops, and Finale naturally (zero scroll hijacking!).
  useEffect(() => {
    if (viewMode !== 'tour' || rounds.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = entry.target.getAttribute('data-tour-stop');
          if (id === 'liftoff') {
            setPhase('liftoff');
          } else if (id === 'finale') {
            setPhase('finale');
          } else if (id) {
            const num = Number(id);
            if (Number.isFinite(num) && num > 0) {
              setPhase('journey');
              setActiveRound(num);
            }
          }
        }
      },
      { rootMargin: '-38% 0px -38% 0px', threshold: 0.01 }
    );

    if (liftoffRef.current) observer.observe(liftoffRef.current);
    if (finaleRef.current) observer.observe(finaleRef.current);
    for (const el of stopRefs.current.values()) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, [viewMode, rounds.length]);

  // Keyboard shortcuts: Left/Right fly between rounds, G toggles Grid View.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'g' || e.key === 'G') {
        setViewMode((m) => (m === 'tour' ? 'grid' : canOpenTour ? 'tour' : 'grid'));
      } else if (viewMode === 'tour' && e.key === 'ArrowRight') {
        e.preventDefault();
        jumpToRound(activeRound + 1);
      } else if (viewMode === 'tour' && e.key === 'ArrowLeft') {
        e.preventDefault();
        jumpToRound(activeRound - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, activeRound, jumpToRound, canOpenTour]);

  if (viewMode === 'grid') {
    return (
      <CalendarGridView
        rounds={rounds}
        seasonResults={resultsList}
        isLoading={calendar.isLoading}
        isError={calendar.isError}
        onRetry={() => void calendar.refetch()}
        timeMode={timeMode}
        onTimeModeChange={setTimeMode}
        canOpenTour={canOpenTour}
        onOpenTour={() => {
          setViewMode('tour');
          setPhase('liftoff');
          window.scrollTo({ top: 0, behavior: 'instant' });
        }}
      />
    );
  }

  const timeFormatted = activeRace
    ? formatInTimeMode(activeRace.isoDateTime, activeRace.circuit.id, timeMode)
    : null;

  return (
    <div className="relative bg-[#04060E] text-chalk overflow-x-clip">
      {/* Subtle film grain across the World Tour */}
      <div className="film-grain pointer-events-none fixed inset-0 z-30 opacity-50" aria-hidden />

      {/* Long-haul flight horizontal motion blur sweep */}
      <AnimatePresence>
        {longHaulBlurToken > 0 && !reduce ? (
          <motion.div
            key={`blur-${longHaulBlurToken}`}
            className="pointer-events-none fixed inset-0 z-30"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(243,239,230,0.06) 35%, rgba(243,239,230,0.14) 50%, rgba(243,239,230,0.06) 65%, transparent 100%)',
              backdropFilter: 'blur(3px)',
            }}
            initial={{ opacity: 0, x: '-45vw' }}
            animate={{ opacity: [0, 0.9, 0], x: '45vw' }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            aria-hidden
          />
        ) : null}
      </AnimatePresence>

      {/* Brief team-colour arrival light flash */}
      <AnimatePresence>
        {arrivalFlashToken > 0 && !reduce ? (
          <motion.div
            key={`flash-${arrivalFlashToken}`}
            className="pointer-events-none fixed inset-0 z-30"
            style={{
              background: `radial-gradient(ellipse 68% 60% at 50% 45%, ${activeAccent}38, transparent 70%)`,
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, 0.85, 0] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: 'easeOut' }}
            aria-hidden
          />
        ) : null}
      </AnimatePresence>

      {/* Top Floating Tour Controls */}
      <div className="pointer-events-none fixed inset-x-0 top-[76px] z-40">
        <div className="shell flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-2">
            <span className="num rounded-[3px] border border-white/12 bg-[#04060E]/82 px-2.5 py-1 text-[10px] uppercase tracking-[0.16em] text-ash backdrop-blur-md">
              {SEASON} World Tour · {rounds.length || '—'} stops
            </span>
          </div>

          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <div className="hidden sm:block">
              <Segmented
                ariaLabel="Time zone display mode"
                value={timeMode}
                onChange={setTimeMode}
                options={[
                  { value: 'track', label: 'Track' },
                  { value: 'local', label: 'Local' },
                  { value: 'utc', label: 'UTC' },
                ]}
              />
            </div>

            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              aria-pressed={soundEnabled}
              className={`num inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 text-[10px] uppercase tracking-[0.12em] backdrop-blur-md transition-colors ${
                soundEnabled
                  ? 'border-chalk bg-white/15 text-chalk'
                  : 'border-white/15 bg-[#04060E]/82 text-ash hover:border-white/40 hover:text-chalk'
              }`}
            >
              {soundEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
              Sound: {soundEnabled ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className="num inline-flex items-center gap-1.5 rounded-[3px] border border-white/25 bg-[#04060E]/88 px-3 py-1.5 text-[10px] uppercase tracking-[0.12em] text-chalk backdrop-blur-md transition-colors hover:border-chalk hover:bg-white/15"
            >
              <LayoutGrid className="size-3.5" />
              Skip to grid view
            </button>
          </div>
        </div>
      </div>

      {/* Loading / Error State */}
      {calendar.isLoading && rounds.length === 0 ? (
        <div className="shell flex min-h-screen items-center py-28">
          <LoadingBlock label="Charting world tour" rows={6} />
        </div>
      ) : calendar.isError && rounds.length === 0 ? (
        <div className="shell flex min-h-screen items-center py-28">
          <StateBlock
            tone="error"
            title="Calendar unavailable"
            message="Could not reach the classification service."
            action={<ActionButton onClick={() => void calendar.refetch()}>Retry</ActionButton>}
          />
        </div>
      ) : (
        <>
          {/* PINNED FULL-SCREEN GLOBE / FLAT MAP STAGE (lives behind Liftoff, Journey, and Finale) */}
          <div className="sticky top-0 h-screen w-full overflow-hidden">
            <div className="absolute inset-0">
              {useFlatMap ? (
                <FlatWorldMap
                  rounds={rounds}
                  activeRound={activeRound}
                  accentColor={activeAccent}
                  phase={phase}
                />
              ) : (
                <ViewportCanvasGate minHeight="100vh" className="h-full w-full">
                  <Suspense fallback={null}>
                    <WorldTourGlobe
                      rounds={rounds}
                      activeRound={activeRound}
                      accentColor={activeAccent}
                      phase={phase}
                    />
                  </Suspense>
                </ViewportCanvasGate>
              )}
            </div>

            {/* Subtle vignette so foreground typography always reads crisply */}
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse 80% 70% at 52% 48%, transparent 32%, rgba(4,6,14,0.82) 100%)',
              }}
              aria-hidden
            />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-52"
              style={{
                background: 'linear-gradient(to bottom, transparent 0%, rgba(4,6,14,0.88) 78%, #04060E 100%)',
              }}
              aria-hidden
            />

            {/* Foreground Journey Overlay (visible during Scene 2 + Scene 3) */}
            <AnimatePresence mode="wait">
              {phase === 'journey' && activeRace ? (
                <motion.div
                  key={`stop-${activeRace.round}`}
                  initial={reduce ? false : { opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
                  transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-none absolute inset-x-0 bottom-20 z-20 sm:bottom-24"
                >
                  <div className="shell flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                    <div className="pointer-events-auto max-w-[600px] space-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <span
                          className="num font-display text-[clamp(3.2rem,8vw,6.4rem)] font-extrabold leading-[0.82] tracking-[-0.04em]"
                          style={{ color: activeAccent, fontStretch: '72%' }}
                        >
                          {String(activeRace.round).padStart(2, '0')}
                        </span>
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {activeRace.hasSprint ? <Tag tone="gold">Sprint weekend</Tag> : null}
                            <span className="num text-[11px] uppercase tracking-[0.16em] text-ash">
                              {timeFormatted?.date} · {timeFormatted?.time} {timeFormatted?.zoneLabel}
                            </span>
                          </div>
                          <p className="text-[13px] text-ash">
                            {activeRace.circuit.name} · {activeRace.circuit.locality}, {activeRace.circuit.country}
                          </p>
                        </div>
                      </div>

                      <h2
                        className="font-display text-[clamp(2rem,5vw,3.9rem)] font-extrabold uppercase leading-[0.95] tracking-[-0.03em] text-chalk"
                        style={{ fontStretch: '72%' }}
                      >
                        {activeRace.name}
                      </h2>

                      {activePodium ? (
                        <div className="space-y-1.5 border-l-2 pl-4" style={{ borderColor: activeAccent }}>
                          <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Winner</p>
                          <p className="font-display text-[clamp(1.25rem,2.4vw,1.7rem)] font-bold text-chalk">
                            {activePodium.winner.fullName}{' '}
                            <span className="text-[0.72em] font-medium text-ash">
                              · {activePodium.winner.teamName}
                            </span>
                          </p>
                          {activePodium.podium.length > 1 ? (
                            <p className="num text-[12px] text-ash">
                              P2 {activePodium.podium[1]?.shortName}
                              {activePodium.podium[2] ? `  ·  P3 ${activePodium.podium[2].shortName}` : ''}
                            </p>
                          ) : null}
                        </div>
                      ) : countdown && nextRace?.round === activeRace.round ? (
                        <div className="num flex items-baseline gap-4 border-l-2 border-accent pl-4">
                          <span className="text-xl font-semibold text-chalk">
                            {countdown.days}d {countdown.hours}h {countdown.minutes}m {countdown.seconds}s
                          </span>
                          <span className="text-[11px] uppercase tracking-[0.14em] text-ash">to lights out</span>
                        </div>
                      ) : null}

                      <div className="pt-1">
                        {activePodium ? (
                          <Link
                            to={`/results?round=${activeRace.round}`}
                            className="num inline-flex items-center gap-1.5 rounded-[3px] border border-white/25 bg-[#04060E]/82 px-3.5 py-2 text-[11px] uppercase tracking-[0.14em] text-chalk transition-colors hover:border-chalk hover:bg-white/12"
                          >
                            Full race result
                            <ArrowUpRight className="size-3.5" />
                          </Link>
                        ) : (
                          <Link
                            to={`/predictions?round=${activeRace.round}`}
                            className="num inline-flex items-center gap-1.5 rounded-[3px] bg-accent px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white transition-colors hover:bg-accent-deep"
                          >
                            AI race forecast
                            <ArrowUpRight className="size-3.5" />
                          </Link>
                        )}
                      </div>
                    </div>

                    {/* Scene 3 — Real OpenF1 Track Reveal (omits cleanly when no real data exists) */}
                    <div className="hidden sm:block">
                      <TrackReveal
                        date={activeRace.date}
                        country={activeRace.circuit.country}
                        teamColor={activeAccent}
                        roundKey={activeRace.round}
                      />
                    </div>
                  </div>
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          {/* NATURAL-FLOW SCROLL OVERLAY TRACK (negative margin pulls over sticky stage; ZERO scroll hijacking!) */}
          <div className="relative z-10 -mt-[100vh]">
            {/* Scene 1 — Liftoff */}
            <section
              ref={liftoffRef}
              data-tour-stop="liftoff"
              id="scene-liftoff"
              className="flex min-h-screen flex-col justify-end pb-28 pt-32"
            >
              <div className="shell flex flex-col gap-5">
                <motion.p
                  className="num text-[11px] uppercase tracking-[0.26em] text-ash"
                  initial={reduce ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                >
                  {SEASON} World Tour · {rounds.length} venues · {sprintCount} sprint weekends
                </motion.p>

                <motion.h1
                  className="font-display text-[clamp(3rem,8.4vw,7.4rem)] font-extrabold uppercase leading-[0.94] tracking-[-0.035em] text-chalk"
                  style={{ fontStretch: '72%', textWrap: 'balance' }}
                  initial={reduce ? false : { opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.78, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
                >
                  The calendar,
                  <br />
                  round by round
                </motion.h1>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <button
                    type="button"
                    onClick={() => jumpToRound(1)}
                    className="num inline-flex items-center gap-2 rounded-[3px] bg-chalk px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#04060E] transition-opacity hover:opacity-90"
                  >
                    Start tour
                    <ArrowDown className="size-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className="num inline-flex items-center gap-2 rounded-[3px] border border-white/25 bg-[#04060E]/65 px-4 py-2.5 text-[11px] uppercase tracking-[0.14em] text-chalk backdrop-blur-sm transition-colors hover:border-chalk"
                  >
                    <LayoutGrid className="size-3.5" />
                    Skip to grid view
                  </button>
                </div>
              </div>
            </section>

            {/* Scene 2 — 23 Natural-Scroll Journey Stops */}
            {rounds.map((race) => (
              <section
                key={race.round}
                id={`tour-round-${race.round}`}
                data-tour-stop={String(race.round)}
                ref={(el) => {
                  if (el) stopRefs.current.set(race.round, el);
                  else stopRefs.current.delete(race.round);
                }}
                aria-label={`Round ${race.round}: ${race.name}`}
                className="h-[68vh] min-h-[420px]"
              />
            ))}

            {/* Scene 6 — Finale Pullback */}
            <section
              ref={finaleRef}
              data-tour-stop="finale"
              id="scene-finale"
              className="flex min-h-screen flex-col items-center justify-center pb-28 pt-24 text-center"
            >
              <div className="shell flex flex-col items-center gap-10">
                <p className="num text-[11px] uppercase tracking-[0.28em] text-ash">
                  {SEASON} World Tour Complete
                </p>

                <div className="grid w-full max-w-4xl grid-cols-1 gap-8 border-y border-white/15 py-10 sm:grid-cols-3">
                  <div>
                    <p
                      className="num font-display text-[clamp(3.2rem,7vw,5.4rem)] font-extrabold leading-none text-chalk"
                      style={{ fontStretch: '72%' }}
                    >
                      {completedCount}
                    </p>
                    <p className="num mt-2 text-[11px] uppercase tracking-[0.18em] text-ash-dim">
                      Rounds completed
                    </p>
                  </div>
                  <div>
                    <p
                      className="num font-display text-[clamp(3.2rem,7vw,5.4rem)] font-extrabold leading-none text-gold"
                      style={{ fontStretch: '72%' }}
                    >
                      {sprintCount}
                    </p>
                    <p className="num mt-2 text-[11px] uppercase tracking-[0.18em] text-ash-dim">
                      Sprint weekends
                    </p>
                  </div>
                  <div>
                    <p
                      className="num font-display text-[clamp(2.4rem,5.4vw,4.4rem)] font-extrabold leading-none text-chalk"
                      style={{ fontStretch: '72%' }}
                    >
                      {totalKm.toLocaleString()}
                    </p>
                    <p className="num mt-2 text-[11px] uppercase tracking-[0.18em] text-ash-dim">
                      Km flown (great circle)
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className="num inline-flex items-center gap-2 rounded-[3px] bg-chalk px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#04060E] transition-opacity hover:opacity-90"
                  >
                    <LayoutGrid className="size-3.5" />
                    Explore grid view
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToRound(1)}
                    className="num inline-flex items-center gap-2 rounded-[3px] border border-white/25 bg-[#04060E]/70 px-5 py-2.5 text-[11px] uppercase tracking-[0.14em] text-chalk transition-colors hover:border-chalk"
                  >
                    <RotateCcw className="size-3.5" />
                    Replay from Round 1
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Scene 4 — Persistent Season Rail */}
          <SeasonRail
            rounds={rounds}
            seasonResults={resultsList}
            activeRound={activeRound}
            onSelectRound={jumpToRound}
            onPrev={() => jumpToRound(activeRound - 1)}
            onNext={() => jumpToRound(activeRound + 1)}
            onOpenGrid={() => setViewMode('grid')}
          />
        </>
      )}
    </div>
  );
}
