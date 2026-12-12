import { AnimatePresence, motion, useReducedMotion, useScroll, useMotionValueEvent, useTransform } from 'motion/react';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { DriverStanding, Race } from '@shared/schemas';
import { getTeamColor } from '@shared/teamColors';
import { Words } from '@/motion/Reveal';
import { formatPoints } from '@/lib/format';
import type { CalloutDatum } from './CarCallouts';
import { CAR_MODEL_CREDIT, useCarModel } from '@/scene/modelMode';
import type { LiverySpec } from '@/scene/livery';

const HeroScene = lazy(() => import('@/scene/HeroScene'));
const Preloader = lazy(() => import('./Preloader'));

const INTRO_KEY = 'pitlane:intro-seen';

interface Chapter {
  id: string;
  kicker: string;
  title: string;
  body: string;
}

/** Phase handoff: preloader → lights out → the stage owns the frame. */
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
    label: 'TO LIGHTS OUT',
    parts: [
      { value: String(days).padStart(2, '0'), unit: 'D' },
      { value: String(hours).padStart(2, '0'), unit: 'H' },
      { value: String(minutes).padStart(2, '0'), unit: 'M' },
      { value: String(seconds).padStart(2, '0'), unit: 'S' },
    ],
  };
}

/* -------------------------------------------------------------------------- */
/* Lights out handoff                                                         */
/* -------------------------------------------------------------------------- */

function LightsOutIntro({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const finish = () => onDone();
    const timer = window.setTimeout(finish, 2_400);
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
      exit={{ opacity: 0, transition: { duration: 0.9, ease: [0.16, 1, 0.3, 1] } }}
    >
      <div className="flex items-end gap-3 sm:gap-5">
        {Array.from({ length: 5 }).map((_, index) => (
          <motion.span
            key={index}
            className="w-8 rounded-full sm:w-11"
            style={{ height: 'clamp(2.6rem, 7vw, 4.2rem)', backgroundColor: '#ff2d1c' }}
            initial={{ opacity: 0, scaleY: 0.2, filter: 'brightness(0.3)' }}
            animate={{ opacity: 1, scaleY: 1, filter: 'brightness(1)' }}
            transition={{ delay: 0.25 + index * 0.32, type: 'spring', stiffness: 260, damping: 18 }}
          />
        ))}
      </div>
      <motion.p
        className="eyebrow mt-10"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.9, duration: 0.5 }}
      >
        Lights out
      </motion.p>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/* Hero                                                                       */
/* -------------------------------------------------------------------------- */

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
}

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
}: HeroStageProps) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const reduce = useReducedMotion();
  const model = useCarModel();
  const [active, setActive] = useState(true);
  const [phase, setPhase] = useState<Phase>('loading');
  const [chapter, setChapter] = useState(0);

  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start start', 'end end'] });
  const overlayY = useTransform(scrollYProgress, [0, 0.35], [0, -48]);
  const copyOpacity = useTransform(scrollYProgress, [0, 0.04, 0.14], [1, 1, 0]);
  const copyY = useTransform(scrollYProgress, [0, 0.14], [0, -32]);
  const railScale = useTransform(scrollYProgress, [0, 1], [1, 0.4]);

  useMotionValueEvent(scrollYProgress, 'change', (value) => {
    const progress = typeof value === 'number' ? value : 0;
    setChapter(Math.min(4, Math.max(0, Math.round(progress * 4))));
  });

  useEffect(() => {
    // Diagnostics: the audit needs to know which chapter is live without
    // guessing from the DOM, and a lagging camera would misreport it.
    (window as unknown as { __PITLANE_CHAPTER__?: number }).__PITLANE_CHAPTER__ = chapter;
  }, [chapter]);

  // Decided after mount so the loader overlay never flashes for people who
  // already watched the sequence, or who asked for less motion.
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
      secondary: '#0a0a0d',
      accent: primary,
      number: leader?.driver.number !== null && leader?.driver.number !== undefined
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
      ? `${leader.driver.fullName} · ${formatPoints(leader.points)} points`
      : 'Awaiting classification';
    return [
      {
        id: '01',
        kicker: 'The car',
        title: '2026 Mercedes-AMG W17',
        body: model.mode === 'glb'
          ? 'A real 2026 contender, lit by a procedural studio and rendered on the same API the rest of this site reads. Drag to orbit — scroll to travel the car.'
          : 'Built from code — primitives, materials and a canvas livery — because no 3D model is installed. Drag to orbit, scroll to travel the car.',
      },
      {
        id: '02',
        kicker: 'Championship leader',
        title: leader?.driver.familyName ? leader.driver.familyName : 'Undecided',
        body: `${leaderLine}. ${racesCompleted} of ${racesScheduled || '—'} rounds classified.`,
      },
      {
        id: '03',
        kicker: 'Fastest lap',
        title: fastestLap ? fastestLap.time ?? 'Recorded' : 'Not yet set',
        body: fastestLap
          ? `${fastestLap.code} holds the quickest lap of the ${season} season so far — measured, not estimated.`
          : `No lap has been classified in ${season} yet.`,
      },
      {
        id: '04',
        kicker: 'Title margin',
        title: `${formatPoints(titleMargin || gap)} pt`,
        body: leader && runnerUp
          ? `${leader.driver.familyName} leads ${runnerUp.driver.familyName} by ${formatPoints(gap)} points with ${racesScheduled - racesCompleted} rounds left.`
          : 'The gap only appears once two drivers are classified.',
      },
      {
        id: '05',
        kicker: 'Pull back',
        title: mostWins ? `${mostWins.name}` : 'The long view',
        body: mostWins
          ? `${mostWins.wins} wins is the most of the season. Every number on this site is served by the PitLane API and labelled when it is cached.`
          : 'Every number on this site is served by the PitLane API and labelled when it is cached.',
      },
    ];
  }, [model.mode, leader, runnerUp, fastestLap, titleMargin, gap, mostWins, racesCompleted, racesScheduled, season]);

  const callouts = useMemo<CalloutDatum[]>(() => {
    const list: CalloutDatum[] = [
      {
        id: 'leader',
        anchor: [0.05, 0.95, 0.2],
        label: 'Leader',
        value: leader ? `${leader.driver.code} · ${formatPoints(leader.points)}` : '—',
        detail: leader?.constructor.shortName,
        fromChapter: 1,
      },
      {
        id: 'fastest-lap',
        anchor: [0, 0.3, 2.3],
        label: 'Fastest lap',
        value: fastestLap?.time ?? '—',
        detail: fastestLap?.code,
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
    ];
    return list;
  }, [leader, runnerUp, fastestLap, titleMargin, mostWins]);

  const live = phase === 'live';
  const dismissIntro = () => {
    window.sessionStorage.setItem(INTRO_KEY, '1');
    setPhase('live');
  };

  return (
    <section ref={sectionRef} className="relative h-[300vh]" aria-label="Interactive 2026 car">
      <div className="sticky top-0 h-screen overflow-hidden">
        <div ref={canvasHostRef} className="absolute inset-0">
          <div className="absolute inset-0 bg-[radial-gradient(62%_52%_at_58%_52%,#101017_0%,#08080a_74%)]" />
          <Suspense
            fallback={
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-56 space-y-3">
                  <span className="eyebrow">Building the car</span>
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
            />
          </Suspense>
        </div>

        {/* Letterbox rails */}
        <motion.div className="letterbox-rail top-0" style={{ scaleY: railScale, transformOrigin: 'top' }} />
        <motion.div className="letterbox-rail bottom-0" style={{ scaleY: railScale, transformOrigin: 'bottom' }} />

        {/* Overlay */}
        <motion.div
          className="relative z-10 flex h-full flex-col justify-between pb-20 pt-20 sm:pb-28 sm:pt-24"
          style={reduce ? undefined : { y: overlayY }}
        >
          <div className="shell flex items-start justify-between gap-8">
            <motion.div style={reduce ? undefined : { opacity: copyOpacity, y: copyY }}>
              <p className="eyebrow">PitLane · {season} FIA Formula One World Championship</p>
              <h1 className="display-xl mt-4 max-w-[12ch] text-[clamp(2.6rem,8.4vw,8rem)] text-chalk">
                <Words text="Every tenth counts" />
              </h1>
            </motion.div>

            <motion.div className="hidden text-right lg:block" style={reduce ? undefined : { opacity: copyOpacity, y: copyY }}>
              <p className="eyebrow">Championship leader</p>
              <p className="display mt-3 text-[clamp(1.6rem,3vw,2.6rem)] text-chalk">
                {leader?.driver.fullName ?? 'Awaiting classification'}
              </p>
              <div className="mt-4 flex items-center justify-end gap-5">
                <div>
                  <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Points</p>
                  <p className="num text-2xl text-chalk">{leader?.points?.toFixed(0) ?? '—'}</p>
                </div>
                <div>
                  <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Lead</p>
                  <p className="num text-2xl text-accent">+{gap || '—'}</p>
                </div>
                <div>
                  <p className="num text-[10px] uppercase tracking-[0.2em] text-ash-dim">Wins</p>
                  <p className="num text-2xl text-chalk">{leader?.wins ?? '—'}</p>
                </div>
              </div>
              {leader ? (
                <p className="num mt-4 text-[10px] uppercase tracking-[0.22em]" style={{ color: leader.constructor.color }}>
                  {leader.constructor.name}
                </p>
              ) : null}
            </motion.div>
          </div>

          {/* Chapter narrative: index, kicker, title and copy cross-fade in place */}
          <div className="shell flex-1 items-end pb-6 lg:flex">
            <div className="mt-auto max-w-[30rem]">
              <div className="relative min-h-[8.5rem] sm:min-h-[7.5rem]">
                <AnimatePresence initial={false}>
                  <motion.div
                    key={chapters[chapter]?.id ?? 'chapter'}
                    className="absolute inset-x-0 bottom-0"
                    initial={reduce ? undefined : { opacity: 0, y: 16 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? undefined : { opacity: 0, y: -12 }}
                    transition={{ duration: reduce ? 0 : 0.38, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <div className="flex items-baseline gap-3">
                      <span className="num text-[11px] tracking-[0.24em] text-accent">
                        {chapters[chapter]?.id}
                      </span>
                      <span className="num h-px w-8 bg-line-bright" aria-hidden />
                      <span className="eyebrow">{chapters[chapter]?.kicker}</span>
                    </div>
                    <p className="display-sm mt-2 text-[clamp(1.15rem,2.2vw,1.65rem)] text-chalk">
                      {chapters[chapter]?.title}
                    </p>
                    <p className="mt-2 line-clamp-3 max-w-[26rem] text-[12.5px] leading-relaxed text-ash sm:line-clamp-none">
                      {chapters[chapter]?.body}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>

          <div className="shell">
            <div className="flex flex-col gap-5 border-t border-line/70 pt-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                <div>
                  <p className="eyebrow">{nextRace ? 'Next round' : 'Season status'}</p>
                  <p className="display-sm mt-1.5 text-chalk">
                    {nextRace
                      ? `R${String(nextRace.round).padStart(2, '0')} · ${nextRace.name}`
                      : `${season} champion · ${leader?.driver.familyName ?? 'TBC'}`}
                  </p>
                  <p className="num mt-1 text-[10px] uppercase tracking-[0.18em] text-ash-dim">
                    {nextRace
                      ? `${nextRace.circuit.locality}, ${nextRace.circuit.country}`
                      : 'All rounds classified'}
                  </p>
                </div>

                {nextRace ? (
                  <div className="hidden sm:block">
                    <p className="eyebrow">{countdown.label}</p>
                    <div className="mt-1.5 flex items-baseline gap-3">
                      {countdown.parts.length > 0 ? (
                        countdown.parts.map((part) => (
                          <span key={part.unit} className="num text-[18px] text-chalk">
                            {part.value}
                            <span className="ml-0.5 text-[10px] text-ash-dim">{part.unit}</span>
                          </span>
                        ))
                      ) : (
                        <span className="num text-[18px] text-accent">{countdown.label}</span>
                      )}
                    </div>
                  </div>
                ) : null}

                <div className="hidden min-w-[160px] sm:block">
                  <p className="eyebrow">Season progress</p>
                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="h-[2px] w-full bg-line">
                      <motion.div
                        className="h-full bg-chalk"
                        initial={reduce ? undefined : { width: 0 }}
                        animate={{ width: `${progressPercent}%` }}
                        transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
                      />
                    </div>
                    <span className="num text-[11px] text-ash">{racesCompleted}/{racesScheduled || '—'}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-5 lg:justify-end">
                {model.mode === 'glb' ? (
                  <a
                    href={CAR_MODEL_CREDIT.source}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="num hidden text-[9px] uppercase leading-relaxed tracking-[0.16em] text-ash-dim transition-colors hover:text-ash lg:block"
                  >
                    Car · {CAR_MODEL_CREDIT.title}
                    <br />
                    {CAR_MODEL_CREDIT.author} · {CAR_MODEL_CREDIT.license}
                  </a>
                ) : null}
                <Link
                  to="/live"
                  className="num inline-flex items-center gap-2 border border-line px-4 py-2 text-[11px] uppercase tracking-[0.2em] text-chalk transition-colors hover:border-accent hover:text-accent"
                >
                  Enter live timing
                  <span aria-hidden>→</span>
                </Link>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Chapter rail: hairline progress with pinned indices */}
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
                  className={`num text-[9px] tracking-[0.22em] transition-colors duration-300 ${
                    index === chapter ? 'text-chalk' : 'text-ash-dim'
                  }`}
                >
                  {item.id}
                </span>
                <span
                  className={`block h-px transition-all duration-300 ${
                    index === chapter ? 'w-7 bg-accent' : 'w-3 bg-line-bright'
                  }`}
                />
              </div>
            ))}
          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-[5.5rem] z-10 hidden justify-center sm:flex">
          <motion.span
            className="num text-[9px] uppercase tracking-[0.4em] text-ash-dim"
            animate={reduce ? undefined : { opacity: [0.35, 1, 0.35] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          >
            scroll to inspect
          </motion.span>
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
