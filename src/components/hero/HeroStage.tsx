import { AnimatePresence, motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { ArrowUpRight, Layers, ScanLine, Wind } from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DriverStanding, Race } from '@shared/schemas';
import { getTeamColor } from '@shared/teamColors';
import { Words } from '@/motion/Reveal';
import { formatPoints } from '@/lib/format';
import type { CalloutDatum } from './CarCallouts';
import { useCarModel } from '@/scene/modelMode';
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

function LightsOutIntro({ onDone }: { onDone: () => void }) {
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
        RB22 telemetry online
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

const CAMERA_PRESETS: { id: HeroCameraPreset; label: string }[] = [
  { id: 'scroll', label: 'Scroll' },
  { id: 'establishing', label: 'Studio' },
  { id: 'nose', label: 'Nose' },
  { id: 'cockpit', label: 'Cockpit' },
  { id: 'rear', label: 'Diffuser' },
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
  const [active, setActive] = useState(true);
  const [phase, setPhase] = useState<Phase>('loading');
  const [chapter, setChapter] = useState(0);
  const [cameraPreset, setCameraPreset] = useState<HeroCameraPreset>('scroll');
  const [aeroFlow, setAeroFlow] = useState(false);
  const [xray, setXray] = useState(false);
  const [aiScan, setAiScan] = useState(false);
  const [scanTrigger, setScanTrigger] = useState(0);

  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end end'] });
  const copyOpacity = useTransform(scrollYProgress, [0, 0.05, 0.16], [1, 1, 0]);
  const copyY = useTransform(scrollYProgress, [0, 0.16], [0, -28]);
  const railScale = useTransform(scrollYProgress, [0, 1], [1, 0.35]);

  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    const progress = typeof value === 'number' ? value : 0;
    setChapter(Math.min(4, Math.max(0, Math.round(progress * 4))));
  });

  useEffect(() => {
    (window as unknown as { __PITLANE_CHAPTER__?: number }).__PITLANE_CHAPTER__ = chapter;
  }, [chapter]);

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
      { rootMargin: '120px' }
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
        kicker: 'Launch studio',
        title: '2026 Red Bull Racing RB22',
        body:
          model.mode === 'glb'
            ? 'Drag to orbit the RB22, switch camera angles, or inspect internal X-Ray and aerodynamic flow.'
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
  }, [model.mode, topPrediction, leader, runnerUp, fastestLap, titleMargin, gap, mostWins, racesCompleted, racesScheduled, season]);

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

  return (
    <section ref={sectionRef} className="relative h-[300vh]" aria-label="Interactive 2026 RB22">
      <div className="sticky top-0 h-screen overflow-hidden">
        <div ref={canvasHostRef} className="absolute inset-0">
          <div className="absolute inset-0 bg-[radial-gradient(62%_52%_at_58%_52%,#0a1228_0%,#05070d_76%)]" />
          <Suspense
            fallback={
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-56 space-y-3">
                  <span className="text-[12px] font-medium text-gold">Preparing RB22 stage</span>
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
              livery={livery}
              progress={scrollYProgress}
              active={active}
              reducedMotion={Boolean(reduce)}
              model={model}
              intro={live}
              chapter={chapter}
              callouts={callouts}
              cameraPreset={cameraPreset}
              aeroFlow={aeroFlow}
              xray={xray}
              aiScan={aiScan}
              scanTrigger={scanTrigger}
            />
          </Suspense>
        </div>

        {/* Letterbox rails */}
        <motion.div className="letterbox-rail top-0" style={{ scaleY: railScale, transformOrigin: 'top' }} />
        <motion.div className="letterbox-rail bottom-0" style={{ scaleY: railScale, transformOrigin: 'bottom' }} />

        {/* Foreground Editorial Overlay — leaves the RB22 silhouette completely unobstructed */}
        <div className="pointer-events-none relative z-10 flex h-full flex-col justify-between pt-24 sm:pt-28">
          <div className="shell flex items-start justify-between gap-6">
            <motion.div
              className="max-w-[34rem]"
              style={reduce ? undefined : { opacity: copyOpacity, y: copyY }}
            >
              <div className="inline-flex items-center gap-2 rounded-[3px] border border-line bg-ink/80 px-2.5 py-1 text-[11px] font-medium text-ash">
                <span className="size-1.5 rounded-full bg-accent" />
                <span>2026 Red Bull Racing RB22</span>
              </div>
              <h1 className="display-xl mt-3.5 text-[clamp(2.5rem,6.4vw,5.6rem)] text-chalk">
                <Words text="Predictive race craft." />
              </h1>
              <p className="mt-3 max-w-[27rem] text-[13.5px] leading-relaxed text-ash">
                AI race-outcome forecasting and live OpenF1 telemetry built around the 2026 RB22 chassis.
              </p>
            </motion.div>

            {/* Right: Clean Championship & AI Readout */}
            <motion.div
              className="hidden flex-col items-end gap-4 lg:flex"
              style={reduce ? undefined : { opacity: copyOpacity, y: copyY }}
            >
              {leader ? (
                <div className="border-r-2 border-accent pr-3.5 text-right">
                  <p className="text-[11px] text-ash-dim">Championship leader</p>
                  <p className="display-sm mt-0.5 text-[1.25rem] text-chalk">{leader.driver.fullName}</p>
                  <p className="num mt-0.5 text-[11.5px] text-cyan">
                    {formatPoints(leader.points)} pts (+{gap})
                  </p>
                </div>
              ) : null}
              {topPrediction ? (
                <div className="border-r-2 border-gold pr-3.5 text-right">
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
                    key={activeChapter.id}
                    className="surface-console border-l-2 border-l-accent px-4 py-3"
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

          {/* Bottom Pit-Wall Console Bar — houses RB22 Camera/Effects Dock cleanly below the car */}
          <div className="pointer-events-auto bg-gradient-to-t from-ink via-ink/95 to-transparent pb-5 pt-6 sm:pb-7">
            <div className="shell space-y-3.5">
              {/* Docked RB22 Camera & Inspection Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="surface-console inline-flex flex-wrap items-center gap-1 p-1">
                  {CAMERA_PRESETS.map((preset) => {
                    const selected = cameraPreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setCameraPreset(preset.id)}
                        className={`relative hidden rounded-[3px] px-2.5 py-1 text-[11.5px] font-medium transition-colors sm:inline-block ${
                          selected ? 'text-white' : 'text-ash hover:text-chalk'
                        }`}
                      >
                        {selected ? (
                          <motion.span
                            layoutId="hero-camera-pill"
                            className="absolute inset-0 rounded-[3px] bg-accent"
                            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                          />
                        ) : null}
                        <span className="relative z-10">{preset.label}</span>
                      </button>
                    );
                  })}
                  <span className="mx-1 hidden h-4 w-px bg-line sm:inline-block" aria-hidden />
                  <motion.button
                    type="button"
                    whileTap={reduce ? undefined : { scale: 0.95 }}
                    onClick={() => setXray((value) => !value)}
                    aria-pressed={xray}
                    data-testid="toggle-xray"
                    className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                      xray
                        ? 'border-cyan/60 bg-cyan/18 text-cyan'
                        : 'border-transparent text-ash hover:text-chalk'
                    }`}
                  >
                    <Layers className="size-3.5" />
                    X-Ray
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={reduce ? undefined : { scale: 0.95 }}
                    onClick={() => setAeroFlow((value) => !value)}
                    aria-pressed={aeroFlow}
                    data-testid="toggle-wind"
                    className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                      aeroFlow
                        ? 'border-gold/60 bg-gold/18 text-gold'
                        : 'border-transparent text-ash hover:text-chalk'
                    }`}
                  >
                    <Wind className="size-3.5" />
                    Wind
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={reduce ? undefined : { scale: 0.95 }}
                    onClick={() => {
                      setAiScan((value) => !value);
                      setScanTrigger((count) => count + 1);
                    }}
                    aria-pressed={aiScan}
                    className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                      aiScan
                        ? 'border-accent/60 bg-accent/18 text-accent'
                        : 'border-transparent text-ash hover:text-chalk'
                    }`}
                  >
                    <ScanLine className="size-3.5" />
                    Scan
                  </motion.button>
                </div>

                <span className="hidden text-[11px] text-ash-dim md:inline">
                  Drag to orbit, scroll to advance telemetry chapters
                </span>
              </div>

              {/* Bottom Status & Action Bar */}
              <div className="flex flex-col gap-4 border-t border-line/80 pt-3.5 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                  <div>
                    <p className="text-[11px] text-ash-dim">{nextRace ? 'Next Grand Prix' : 'Season status'}</p>
                    <p className="display-sm mt-0.5 text-chalk">
                      {nextRace
                        ? `R${String(nextRace.round).padStart(2, '0')} ${nextRace.name}`
                        : `${season} Champion: ${leader?.driver.familyName ?? 'TBC'}`}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-ash-dim">
                      {nextRace ? `${nextRace.circuit.locality}, ${nextRace.circuit.country}` : 'All rounds classified'}
                    </p>
                  </div>

                  {nextRace ? (
                    <div className="hidden sm:block">
                      <p className="text-[11px] text-ash-dim">{countdown.label}</p>
                      <div className="mt-0.5 flex items-baseline gap-2.5">
                        {countdown.parts.length > 0 ? (
                          countdown.parts.map((part) => (
                            <span key={part.unit} className="num text-[17px] font-medium text-chalk">
                              {part.value}
                              <span className="ml-0.5 text-[11px] text-ash-dim">{part.unit}</span>
                            </span>
                          ))
                        ) : (
                          <span className="num text-[16px] font-medium text-accent">{countdown.label}</span>
                        )}
                      </div>
                    </div>
                  ) : null}

                  <div className="hidden min-w-[140px] sm:block">
                    <p className="text-[11px] text-ash-dim">Season progress</p>
                    <div className="mt-2 flex items-center gap-3">
                      <div className="h-[2px] w-full bg-line">
                        <motion.div
                          className="h-full bg-accent"
                          initial={reduce ? undefined : { width: 0 }}
                          animate={{ width: `${progressPercent}%` }}
                          transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
                        />
                      </div>
                      <span className="num text-[11.5px] text-ash">
                        {racesCompleted}/{racesScheduled || '—'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    to="/live"
                    className="inline-flex items-center gap-2 rounded-[4px] border border-line bg-ink-raised px-4 py-2 text-[12px] font-medium text-chalk transition-colors hover:border-line-bright"
                  >
                    Live timing
                  </Link>
                  <Link
                    to="/predictions"
                    className="inline-flex items-center gap-1.5 rounded-[4px] bg-accent px-4 py-2 text-[12px] font-semibold text-white transition-colors hover:bg-accent-deep"
                  >
                    AI Predictions
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Chapter Rail */}
        <div
          className="pointer-events-none absolute right-[clamp(0.9rem,2.6vw,2.2rem)] top-1/2 z-10 hidden -translate-y-1/2 lg:block"
          aria-hidden
        >
          <div className="relative flex flex-col items-end gap-5 pl-6">
            <span className="absolute right-0 top-0 h-full w-px bg-line" />
            <motion.span
              className="absolute right-0 top-0 w-px origin-top bg-accent"
              style={{ height: '100%', scaleY: scrollYProgress }}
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
                    index === chapter ? 'w-6 bg-accent' : 'w-2.5 bg-line-bright'
                  }`}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      <AnimatePresence>
        {phase === 'loading' ? (
          <Suspense key="preloader" fallback={<div className="fixed inset-0 z-[75] bg-ink" aria-hidden />}>
            <Preloader onDone={() => setPhase(reduce === true ? 'live' : 'lights')} />
          </Suspense>
        ) : null}
        {phase === 'lights' ? <LightsOutIntro key="intro" onDone={dismissIntro} /> : null}
      </AnimatePresence>
    </section>
  );
}
