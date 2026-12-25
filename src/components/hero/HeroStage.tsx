import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { ArrowUpRight, Eye, EyeOff, Film, Flame, Layers, ScanLine, Thermometer } from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DriverStanding, Race } from '@shared/schemas';
import { getTeamColor } from '@shared/teamColors';
import { Words } from '@/motion/Reveal';
import { formatPoints } from '@/lib/format';
import type { CalloutDatum } from './CarCallouts';
import { preloadCar, type CarFxMode } from '@/scene/carAsset';
import {
  CAR_ROSTER,
  SHOWROOM_CAR_IDS,
  resolveCarLod,
  useCarModel,
  useSelectedCar,
  type ShowroomCarId,
} from '@/scene/modelMode';
import type { LiverySpec } from '@/scene/livery';
import type { HeroCameraPreset } from '@/scene/HeroScene';

const HeroScene = lazy(() => import('@/scene/HeroScene'));
const Preloader = lazy(() => import('./Preloader'));

const INTRO_KEY = 'pitlane:intro-seen';

interface Chapter {
  id: string;
  kicker: string;
  title: string;
  body: string;
}

type Phase = 'loading' | 'lights' | 'live';

function useCountdown(target: string | undefined): { label: string; parts: { value: string; unit: string }[] } {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!target) return { label: 'TBC', parts: [] };
  const distance = new Date(target).getTime() - now;
  if (Number.isNaN(distance) || distance <= 0) return { label: 'LIVE NOW', parts: [] };

  const days = Math.floor(distance / 86_400_000);
  const hours = Math.floor((distance % 86_400_000) / 3_600_000);
  const minutes = Math.floor((distance % 3_600_000) / 60_000);
  const seconds = Math.floor((distance % 60_000) / 1_000);

  return {
    label: 'To lights out',
    parts: [
      { value: String(days).padStart(2, '0'), unit: 'd' },
      { value: String(hours).padStart(2, '0'), unit: 'h' },
      { value: String(minutes).padStart(2, '0'), unit: 'm' },
      { value: String(seconds).padStart(2, '0'), unit: 's' },
    ],
  };
}

function LightsOutIntro({ carName, onDone }: { carName: string; onDone: () => void }) {
  useEffect(() => {
    const finish = () => onDone();
    const timer = window.setTimeout(finish, 2_200);
    window.addEventListener('keydown', finish, { once: true });
    window.addEventListener('pointerdown', finish, { once: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', finish);
      window.removeEventListener('pointerdown', finish);
    };
  }, [onDone]);

  return (
    <motion.div
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-ink"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.85, ease: [0.16, 1, 0.3, 1] } }}
    >
      <div className="flex items-end gap-3 sm:gap-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <motion.span
            key={index}
            className="glow-crimson w-8 rounded-full sm:w-11"
            style={{ height: 'clamp(2.6rem, 7vw, 4.2rem)', backgroundColor: '#ff1e32' }}
            initial={{ opacity: 0, scaleY: 0.2, filter: 'brightness(0.3)' }}
            animate={{ opacity: 1, scaleY: 1, filter: 'brightness(1)' }}
            transition={{ delay: 0.2 + index * 0.28, type: 'spring', stiffness: 260, damping: 18 }}
          />
        ))}
      </div>
      <motion.p
        className="mt-10 text-[12px] font-medium tracking-[0.08em] text-gold"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.65, duration: 0.5 }}
      >
        {carName} wind tunnel online
      </motion.p>
    </motion.div>
  );
}

export interface HeroPredictionTeaser {
  driverCode: string;
  winPct: number;
  modelVersion: string;
  isMock: boolean;
}

interface HeroStageProps {
  leader: DriverStanding | undefined;
  runnerUp: DriverStanding | undefined;
  nextRace: Race | undefined;
  season: number;
  racesCompleted: number;
  racesScheduled: number;
  fastestLap: { code: string; time: string | null } | null;
  titleMargin: number;
  mostWins: { name: string; wins: number } | null;
  topPrediction?: HeroPredictionTeaser | null;
}

const CAMERA_PRESETS: { id: HeroCameraPreset; label: string; icon?: typeof Film }[] = [
  { id: 'scroll', label: 'Scroll' },
  { id: 'reel', label: 'Reel', icon: Film },
  { id: 'establishing', label: 'Studio' },
  { id: 'nose', label: 'Nose' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'rear', label: 'Rear' },
  { id: 'overhead', label: 'Plan' },
];

export function HeroStage({
  leader,
  runnerUp,
  nextRace,
  season,
  racesCompleted,
  racesScheduled,
  fastestLap,
  titleMargin,
  mostWins,
  topPrediction,
}: HeroStageProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const reduce = useReducedMotion();
  const model = useCarModel();
  const { carId, spec: activeCar, setCarId } = useSelectedCar();
  const [active, setActive] = useState(true);
  const [phase, setPhase] = useState<Phase>('loading');
  const [chapter, setChapter] = useState(0);
  const [cameraPreset, setCameraPreset] = useState<HeroCameraPreset>('scroll');
  const [velocityMode, setVelocityMode] = useState(false);
  const [fxMode, setFxMode] = useState<CarFxMode>('studio');
  const [aiScan, setAiScan] = useState(false);
  const [scanTrigger, setScanTrigger] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);

  const activeLod = resolveCarLod({ width: model.width });

  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end end'] });
  const copyOpacity = useTransform(scrollYProgress, [0, 0.05, 0.16], [1, 1, 0]);
  const copyY = useTransform(scrollYProgress, [0, 0.16], [0, -28]);
  // Subtle end-of-hero handoff overlays (outside the 3D canvas — camera/lights/GLBs untouched)
  const handoffHudOpacity = useTransform(scrollYProgress, [0.82, 0.92], [1, 0]);
  const handoffMatteOpacity = useTransform(scrollYProgress, [0.86, 0.995], [0, 1]);
  const streakX = useTransform(scrollYProgress, [0.9, 1.0], ['-110%', '120%']);
  const streakOpacity = useTransform(scrollYProgress, [0.9, 0.94, 0.985, 1.0], [0, 0.9, 0.65, 0]);

  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    const progress = typeof value === 'number' ? value : 0;
    setChapter(Math.min(4, Math.max(0, Math.round(progress * 4))));
  });

  useEffect(() => {
    (window as unknown as { __PITLANE_CHAPTER__?: number }).__PITLANE_CHAPTER__ = chapter;
  }, [chapter]);

  // Keyboard shortcuts: 1 / 2 / 3 jump between RB16B, RB19, RB22; H toggles Hide HUD
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === '1') setCarId(SHOWROOM_CAR_IDS[0]);
      else if (event.key === '2') setCarId(SHOWROOM_CAR_IDS[1]);
      else if (event.key === '3') setCarId(SHOWROOM_CAR_IDS[2]);
      else if (event.key === 'h' || event.key === 'H') setHudHidden((v) => !v);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCarId]);

  useEffect(() => {
    if (reduce === true) {
      setPhase('live');
      return;
    }
    if (window.sessionStorage.getItem(INTRO_KEY)) setPhase('live');
  }, [reduce]);

  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const observer = new IntersectionObserver(
      ([entry]) => setActive(Boolean(entry?.isIntersecting)),
      { rootMargin: '20px' }
    );
    observer.observe(host);
    const onVisibility = () => setActive(!document.hidden);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const livery = useMemo<LiverySpec>(() => {
    const primary = getTeamColor(leader?.constructor.id);
    return {
      primary,
      secondary: '#05070d',
      accent: primary,
      number:
        leader?.driver.number !== null && leader?.driver.number !== undefined
          ? String(leader.driver.number).padStart(2, '0')
          : '01',
      code: leader?.driver.code ?? 'PIT',
      teamName: leader?.constructor.shortName ?? 'PitLane concept',
    };
  }, [leader]);

  const countdown = useCountdown(nextRace?.isoDateTime);
  const gap = leader && runnerUp ? Math.round((leader.points - runnerUp.points) * 10) / 10 : 0;
  const progressPercent = racesScheduled > 0 ? Math.round((racesCompleted / racesScheduled) * 100) : 0;

  const chapters = useMemo<Chapter[]>(() => {
    const leaderLine = leader
      ? `${leader.driver.fullName} with ${formatPoints(leader.points)} points`
      : 'Awaiting classification';
    return [
      {
        id: '01',
        kicker: `${activeCar.year} · ${activeCar.eraTag}`,
        title: activeCar.title,
        body:
          model.mode === 'glb'
            ? `Drag to orbit the ${activeCar.shortName}, press 1–3 to switch eras, or H for pure cinema view.`
            : 'Drag to orbit or scroll to travel the car.',
      },
      {
        id: '02',
        kicker: 'AI race intelligence',
        title: topPrediction
          ? `${topPrediction.driverCode} at ${topPrediction.winPct.toFixed(1)}% win odds`
          : 'Predictive race craft',
        body: topPrediction
          ? `Model ${topPrediction.modelVersion} ranks ${topPrediction.driverCode} P1 for the upcoming Grand Prix.`
          : 'Real-time race outcome forecasting coupled directly to OpenF1 telemetry and Jolpica classification.',
      },
      {
        id: '03',
        kicker: 'Championship leader',
        title: leader?.driver.familyName ? leader.driver.familyName : 'Undecided',
        body: `${leaderLine}. ${racesCompleted} of ${racesScheduled || '—'} rounds classified.`,
      },
      {
        id: '04',
        kicker: 'Fastest lap',
        title: fastestLap ? fastestLap.time ?? 'Recorded' : 'Not yet set',
        body: fastestLap
          ? `${fastestLap.code} holds the quickest lap of the ${season} season so far.`
          : `No lap has been classified in ${season} yet.`,
      },
      {
        id: '05',
        kicker: 'Title margin',
        title: mostWins ? `${mostWins.name} (${mostWins.wins} wins)` : `${formatPoints(titleMargin || gap)} pt`,
        body:
          leader && runnerUp
            ? `${leader.driver.familyName} leads ${runnerUp.driver.familyName} by ${formatPoints(gap)} points across ${season}.`
            : 'Every figure on this site is served by the PitLane API.',
      },
    ];
  }, [
    activeCar,
    model.mode,
    topPrediction,
    leader,
    runnerUp,
    fastestLap,
    titleMargin,
    gap,
    mostWins,
    racesCompleted,
    racesScheduled,
    season,
  ]);

  const callouts = useMemo<CalloutDatum[]>(
    () => [
      {
        id: 'ai-leader',
        anchor: [0, 0.36, 2.15],
        label: 'AI Top Pick',
        value: topPrediction ? `${topPrediction.driverCode} · ${topPrediction.winPct.toFixed(1)}%` : 'Ready',
        detail: topPrediction?.modelVersion ?? 'Prediction gateway',
        fromChapter: 1,
      },
      {
        id: 'leader',
        anchor: [0.05, 0.95, 0.2],
        label: 'WDC Leader',
        value: leader ? `${leader.driver.code} · ${formatPoints(leader.points)}` : '—',
        detail: leader?.constructor.shortName,
        fromChapter: 2,
      },
      {
        id: 'margin',
        anchor: [0, 1.02, -2.5],
        label: 'Title margin',
        value: titleMargin ? `${formatPoints(titleMargin)} pt` : '—',
        detail: leader && runnerUp ? `${leader.driver.code} / ${runnerUp.driver.code}` : undefined,
        fromChapter: 3,
      },
      {
        id: 'wins',
        anchor: [1.02, 0.55, 0.35],
        label: 'Most wins',
        value: mostWins ? `${mostWins.wins}` : '—',
        detail: mostWins?.name,
        fromChapter: 4,
      },
    ],
    [topPrediction, leader, runnerUp, titleMargin, mostWins]
  );

  const live = phase === 'live';
  const dismissIntro = () => {
    window.sessionStorage.setItem(INTRO_KEY, '1');
    setPhase('live');
  };

  const activeChapter = chapters[chapter] ?? chapters[0]!;

  const handleSelectCar = (next: ShowroomCarId) => {
    if (next === carId) {
      setScanTrigger((count) => count + 1);
      return;
    }
    setCarId(next);
  };

  const toggleFxMode = (mode: CarFxMode) => {
    setFxMode((current) => (current === mode ? 'studio' : mode));
  };

  return (
    <section
      ref={sectionRef}
      className="relative h-[300vh]"
      aria-label={`Interactive Red Bull Dynasty — ${activeCar.title}`}
    >
      <div className="sticky top-0 h-screen overflow-hidden">
        <div ref={canvasHostRef} className="absolute inset-0">
          <div
            className="absolute inset-0 transition-colors duration-700"
            style={{
              background: `radial-gradient(64% 52% at 56% 52%, ${activeCar.accent}1f 0%, #091124 38%, #04060e 78%)`,
            }}
          />
          <Suspense
            fallback={
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-56 space-y-3">
                  <span className="text-[12px] font-medium text-gold">
                    Preparing {activeCar.shortName} cathedral
                  </span>
                  <div className="h-[2px] w-full overflow-hidden bg-line">
                    <motion.div
                      className="h-full w-1/3 bg-accent"
                      animate={{ x: ['-100%', '300%'] }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
                    />
                  </div>
                </div>
              </div>
            }
          >
            <HeroScene
              carId={carId}
              livery={livery}
              progress={scrollYProgress}
              active={active}
              reducedMotion={Boolean(reduce)}
              model={model}
              intro={live}
              chapter={chapter}
              callouts={callouts}
              cameraPreset={cameraPreset}
              fxMode={fxMode}
              velocityMode={velocityMode}
              aiScan={aiScan}
              scanTrigger={scanTrigger}
              hudHidden={hudHidden}
              onTransitioningChange={setIsTransitioning}
            />
          </Suspense>
        </div>

        {/* Full-bleed #04060E matte closing seamlessly into Scene 1 (outside 3D canvas) */}
        <motion.div
          className="pointer-events-none absolute inset-0 z-[18] bg-ink"
          style={{ opacity: handoffMatteOpacity }}
          aria-hidden
        />

        {/* Passing-car warm-ivory light streak sweeping into Scene 1 */}
        {reduce ? null : (
          <motion.div
            className="pointer-events-none absolute inset-x-0 top-1/2 z-[19] -translate-y-1/2 overflow-hidden"
            style={{ opacity: streakOpacity }}
            aria-hidden
          >
            <motion.div
              className="h-[2px] w-[70vw] max-w-[920px]"
              style={{
                x: streakX,
                background:
                  'linear-gradient(90deg, rgba(243,239,230,0) 0%, rgba(243,239,230,0.45) 45%, rgba(243,239,230,0.95) 82%, rgba(243,239,230,0) 100%)',
                boxShadow: '0 0 28px 2px rgba(243,239,230,0.22)',
              }}
            />
          </motion.div>
        )}

        {/* Discreet floating restore button when HUD is hidden for pure cinema view */}
        <AnimatePresence>
          {hudHidden ? (
            <motion.button
              key="show-hud"
              type="button"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 10 }}
              onClick={() => setHudHidden(false)}
              className="fixed bottom-6 right-6 z-30 inline-flex items-center gap-2 rounded-[4px] border border-line-bright bg-ink/80 px-3.5 py-2 text-[11.5px] font-medium text-chalk backdrop-blur-md transition-colors hover:border-chalk/60"
            >
              <Eye className="size-3.5" />
              Show HUD
              <span className="num rounded-[2px] border border-line px-1 py-0.5 text-[9.5px] text-ash-dim">
                H
              </span>
            </motion.button>
          ) : null}
        </AnimatePresence>

        {/* Foreground Editorial Overlay — leaves 85%+ of the cathedral unobstructed */}
        <motion.div
          className="pointer-events-none relative z-10 h-full"
          style={{ opacity: handoffHudOpacity }}
        >
          <motion.div
            className="flex h-full flex-col justify-between pt-20 sm:pt-24"
            animate={{ opacity: hudHidden ? 0 : 1 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          >
          <div className="shell flex items-start justify-between gap-6">
            <motion.div
              className="max-w-[34rem]"
              style={reduce ? undefined : { opacity: copyOpacity, y: copyY }}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={activeCar.id}
                  initial={reduce ? undefined : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="inline-flex items-center gap-2 rounded-[3px] border border-line bg-ink/75 px-2.5 py-1 text-[11px] font-medium text-ash backdrop-blur-sm"
                >
                  <span
                    className="size-1.5 rounded-full transition-colors duration-300"
                    style={{ backgroundColor: activeCar.accent, boxShadow: `0 0 8px ${activeCar.accent}` }}
                  />
                  <span className="num text-chalk">{activeCar.year}</span>
                  <span className="text-ash-dim">/</span>
                  <span>{activeCar.shortName}</span>
                  <span className="hidden text-ash-dim sm:inline">/</span>
                  <span className="hidden text-ash sm:inline">{activeCar.powerUnit}</span>
                </motion.div>
              </AnimatePresence>

              <h1 className="display-xl mt-3 text-[clamp(2.35rem,5.8vw,5.1rem)] text-chalk">
                <Words text="Predictive race craft." />
              </h1>

              <AnimatePresence mode="wait" initial={false}>
                <motion.p
                  key={activeCar.id}
                  initial={reduce ? undefined : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduce ? undefined : { opacity: 0, y: -4 }}
                  transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
                  className="mt-2.5 max-w-[27rem] text-[13px] leading-relaxed text-ash"
                >
                  {activeCar.headline}
                </motion.p>
              </AnimatePresence>
            </motion.div>

            {/* Right: Clean Championship & AI Readout */}
            <motion.div
              className="hidden flex-col items-end gap-3.5 lg:flex"
              style={reduce ? undefined : { opacity: copyOpacity, y: copyY }}
            >
              {leader ? (
                <div
                  className="border-r-2 pr-3.5 text-right transition-colors duration-500"
                  style={{ borderColor: activeCar.accent }}
                >
                  <p className="text-[11px] text-ash-dim">Championship leader</p>
                  <p className="display-sm mt-0.5 text-[1.2rem] text-chalk">{leader.driver.fullName}</p>
                  <p className="num mt-0.5 text-[11.5px] text-cyan">
                    {formatPoints(leader.points)} pts (+{gap})
                  </p>
                </div>
              ) : null}
              {topPrediction ? (
                <div
                  className="border-r-2 pr-3.5 text-right transition-colors duration-500"
                  style={{ borderColor: activeCar.secondary }}
                >
                  <p className="text-[11px] text-ash-dim">AI race favorite</p>
                  <p className="num mt-0.5 text-[14px] font-medium text-gold">
                    {topPrediction.driverCode} · {topPrediction.winPct.toFixed(1)}%
                  </p>
                </div>
              ) : null}
            </motion.div>
          </div>

          {/* Middle Row: Scroll Chapter Card (only shown when scrolling chapters) */}
          <div className="shell flex flex-col items-start justify-end pb-3">
            {chapter > 0 ? (
              <div className="w-full max-w-[25rem]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={`${activeChapter.id}-${activeCar.id}`}
                    className="surface-console border-l-2 px-4 py-3"
                    style={{ borderLeftColor: activeCar.accent }}
                    initial={reduce ? undefined : { opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? undefined : { opacity: 0, y: -8 }}
                    transition={{ duration: reduce ? 0 : 0.3, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="num text-[11px] font-medium text-gold">{activeChapter.id}</span>
                      <span className="text-[11.5px] font-medium text-cyan">{activeChapter.kicker}</span>
                    </div>
                    <p className="display-sm mt-1 text-chalk">{activeChapter.title}</p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-ash">{activeChapter.body}</p>
                  </motion.div>
                </AnimatePresence>
              </div>
            ) : null}
          </div>

          {/* Unified Single-Row Floating Command Deck + Compact Status Strip */}
          <div
            className={`bg-gradient-to-t from-ink via-ink/90 to-transparent pb-10 pt-3 sm:pb-11 ${
              hudHidden ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            <div className="shell space-y-2.5">
              {/* Unified Command Deck */}
              <div className="surface-console flex flex-wrap items-center justify-between gap-2 p-1.5 backdrop-blur-md">
                {/* Era Selector */}
                <div
                  role="tablist"
                  aria-label="Select Red Bull chassis"
                  className="inline-flex items-center gap-1"
                >
                  {SHOWROOM_CAR_IDS.map((id, idx) => {
                    const item = CAR_ROSTER[id];
                    const selected = id === carId;
                    const isLightAccent = id === 'rb19';
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        data-testid={`car-select-${id}`}
                        onClick={() => handleSelectCar(id)}
                        onPointerEnter={() => preloadCar(id, activeLod)}
                        onFocus={() => preloadCar(id, activeLod)}
                        className={`relative inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                          selected
                            ? isLightAccent
                              ? 'text-ink'
                              : 'text-white'
                            : 'text-ash hover:text-chalk'
                        }`}
                      >
                        {selected ? (
                          <motion.span
                            layoutId="hero-car-pill"
                            className="absolute inset-0 overflow-hidden rounded-[3px]"
                            style={{
                              backgroundColor: item.accent,
                              boxShadow: `0 0 18px ${item.accent}55`,
                            }}
                            transition={{ type: 'spring', stiffness: 440, damping: 32 }}
                          >
                            {isTransitioning ? (
                              <motion.span
                                className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-white/85"
                                initial={{ scaleX: 0 }}
                                animate={{ scaleX: [0, 0.72, 1] }}
                                transition={{ duration: 1.45, ease: [0.22, 1, 0.36, 1] }}
                              />
                            ) : null}
                          </motion.span>
                        ) : null}
                        <span
                          className={`num relative z-10 text-[10px] ${
                            selected
                              ? isLightAccent
                                ? 'text-ink/75'
                                : 'text-white/75'
                              : 'text-ash-dim'
                          }`}
                        >
                          {item.year}
                        </span>
                        <span className="relative z-10">{item.shortName}</span>
                        <span
                          className={`num relative z-10 hidden text-[9.5px] opacity-55 sm:inline ${
                            selected
                              ? isLightAccent
                                ? 'text-ink'
                                : 'text-white'
                              : 'text-ash-dim'
                          }`}
                        >
                          {idx + 1}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <span className="hidden h-5 w-px bg-line lg:inline-block" aria-hidden />

                {/* Cinema FX Controls */}
                <div className="inline-flex flex-wrap items-center gap-1">
                  <motion.button
                    type="button"
                    whileTap={reduce ? undefined : { scale: 0.95 }}
                    onClick={() => setVelocityMode((v) => !v)}
                    aria-pressed={velocityMode}
                    data-testid="toggle-velocity"
                    className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      velocityMode
                        ? 'border-gold/70 bg-gold/18 text-gold'
                        : 'border-transparent text-ash hover:text-chalk'
                    }`}
                  >
                    <Flame className="size-3.5" />
                    <span className="num">330</span>
                    <span className="hidden sm:inline">km/h</span>
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={reduce ? undefined : { scale: 0.95 }}
                    onClick={() => toggleFxMode('thermal')}
                    aria-pressed={fxMode === 'thermal'}
                    data-testid="toggle-cfd"
                    className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      fxMode === 'thermal'
                        ? 'border-accent/70 bg-accent/18 text-accent'
                        : 'border-transparent text-ash hover:text-chalk'
                    }`}
                  >
                    <Thermometer className="size-3.5" />
                    CFD
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={reduce ? undefined : { scale: 0.95 }}
                    onClick={() => toggleFxMode('xray')}
                    aria-pressed={fxMode === 'xray'}
                    data-testid="toggle-xray"
                    className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      fxMode === 'xray'
                        ? 'border-cyan/70 bg-cyan/18 text-cyan'
                        : 'border-transparent text-ash hover:text-chalk'
                    }`}
                  >
                    <Layers className="size-3.5" />
                    X-Ray
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={reduce ? undefined : { scale: 0.95 }}
                    onClick={() => {
                      setAiScan((v) => !v);
                      setScanTrigger((c) => c + 1);
                    }}
                    aria-pressed={aiScan}
                    data-testid="toggle-scan"
                    className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                      aiScan
                        ? 'border-cyan/60 bg-cyan/15 text-cyan'
                        : 'border-transparent text-ash hover:text-chalk'
                    }`}
                  >
                    <ScanLine className="size-3.5" />
                    Scan
                  </motion.button>
                </div>

                <span className="hidden h-5 w-px bg-line xl:inline-block" aria-hidden />

                {/* Camera Presets + Hide HUD */}
                <div className="hidden items-center gap-0.5 md:inline-flex">
                  {CAMERA_PRESETS.map((preset) => {
                    const selected = cameraPreset === preset.id;
                    const Icon = preset.icon;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setCameraPreset(preset.id)}
                        data-testid={`cam-${preset.id}`}
                        className={`relative inline-flex items-center gap-1 rounded-[3px] px-2 py-1.5 text-[11px] font-medium transition-colors ${
                          selected ? 'text-white' : 'text-ash hover:text-chalk'
                        }`}
                      >
                        {selected ? (
                          <motion.span
                            layoutId="hero-camera-pill"
                            className="absolute inset-0 rounded-[3px] bg-line-bright"
                            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                          />
                        ) : null}
                        {Icon ? <Icon className="relative z-10 size-3" /> : null}
                        <span className="relative z-10">{preset.label}</span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setHudHidden(true)}
                    title="Hide HUD (H)"
                    aria-label="Hide HUD"
                    data-testid="hide-hud"
                    className="ml-1 inline-flex items-center rounded-[3px] border border-transparent p-1.5 text-ash transition-colors hover:border-line-bright hover:text-chalk"
                  >
                    <EyeOff className="size-3.5" />
                  </button>
                </div>
              </div>

              {/* Compact Bottom Status & Action Bar */}
              <div className="flex flex-col gap-3 border-t border-line/80 pt-3 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-wrap items-center gap-x-8 gap-y-2.5">
                  <div>
                    <p className="text-[10.5px] text-ash-dim">{nextRace ? 'Next Grand Prix' : 'Season status'}</p>
                    <p className="display-sm mt-0.5 text-chalk">
                      {nextRace
                        ? `R${String(nextRace.round).padStart(2, '0')} ${nextRace.name}`
                        : `${season} Champion: ${leader?.driver.familyName ?? 'TBC'}`}
                    </p>
                  </div>

                  {nextRace ? (
                    <div className="hidden sm:block">
                      <p className="text-[10.5px] text-ash-dim">{countdown.label}</p>
                      <div className="mt-0.5 flex items-baseline gap-2">
                        {countdown.parts.length > 0 ? (
                          countdown.parts.map((part) => (
                            <span key={part.unit} className="num text-[16px] font-medium text-chalk">
                              {part.value}
                              <span className="ml-0.5 text-[10.5px] text-ash-dim">{part.unit}</span>
                            </span>
                          ))
                        ) : (
                          <span className="num text-[15px] font-medium text-accent">{countdown.label}</span>
                        )}
                      </div>
                    </div>
                  ) : null}

                  <div className="hidden min-w-[130px] sm:block">
                    <p className="text-[10.5px] text-ash-dim">Season progress</p>
                    <div className="mt-1.5 flex items-center gap-2.5">
                      <div className="h-[2px] w-full bg-line">
                        <motion.div
                          className="h-full transition-colors duration-500"
                          style={{ backgroundColor: activeCar.accent }}
                          initial={reduce ? undefined : { width: 0 }}
                          animate={{ width: `${progressPercent}%` }}
                          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
                        />
                      </div>
                      <span className="num text-[11px] text-ash">
                        {racesCompleted}/{racesScheduled || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="mr-1 hidden text-[11px] text-ash-dim xl:inline">
                    {activeCar.stat} · Keys 1–3, H
                  </span>
                  <Link
                    to="/live"
                    className="inline-flex items-center gap-2 rounded-[4px] border border-line bg-ink-raised px-3.5 py-2 text-[12px] font-medium text-chalk transition-colors hover:border-line-bright"
                  >
                    Live timing
                  </Link>
                  <Link
                    to="/predictions"
                    className="inline-flex items-center gap-1.5 rounded-[4px] bg-accent px-3.5 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-accent-deep"
                  >
                    AI Predictions
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
          </motion.div>
        </motion.div>

        {/* Right Chapter Rail */}
        <motion.div
          className={`pointer-events-none absolute right-[clamp(0.9rem,2.6vw,2.2rem)] top-1/2 z-10 hidden -translate-y-1/2 transition-opacity duration-300 lg:block ${
            hudHidden ? 'opacity-0' : 'opacity-100'
          }`}
          style={{ opacity: handoffHudOpacity }}
          aria-hidden
        >
          <div className="relative flex flex-col items-end gap-5 pl-6">
            <span className="absolute right-0 top-0 h-full w-px bg-line" />
            <motion.span
              className="absolute right-0 top-0 w-px origin-top transition-colors duration-500"
              style={{ height: '100%', scaleY: scrollYProgress, backgroundColor: activeCar.accent }}
            />
            {chapters.map((item, index) => (
              <div key={item.id} className="relative flex items-center gap-3">
                <span
                  className={`num text-[10px] transition-colors duration-300 ${
                    index === chapter ? 'text-chalk' : 'text-ash-dim'
                  }`}
                >
                  {item.id}
                </span>
                <span
                  className={`block h-px transition-all duration-300 ${
                    index === chapter ? 'w-6' : 'w-2.5 bg-line-bright'
                  }`}
                  style={index === chapter ? { backgroundColor: activeCar.accent } : undefined}
                />
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      <AnimatePresence>
        {phase === 'loading' ? (
          <Suspense key="preloader" fallback={<div className="fixed inset-0 z-[75] bg-ink" aria-hidden />}>
            <Preloader onDone={() => setPhase(reduce === true ? 'live' : 'lights')} />
          </Suspense>
        ) : null}
        {phase === 'lights' ? (
          <LightsOutIntro key="intro" carName={activeCar.shortName} onDone={dismissIntro} />
        ) : null}
      </AnimatePresence>
    </section>
  );
}
