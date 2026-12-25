import { motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import type { DriverStanding } from '@shared/schemas';
import { SEASON } from '@/api/hooks';
import { formatPoints } from '@/lib/format';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';

const DriversHeroScene3D = lazy(() => import('./DriversHeroScene3D'));

function detectWebGL(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Scene 1 — Walkout & "THE HELMET MONOLITH" 3D Setpiece.
 * Sculpted carbon-fibre F1 helmet floating inside an interactive 25-driver
 * Championship Ring where spire heights match real 2026 points.
 * Clicking any driver pill morphs helmet stripes, iridescent visor, ring rotation,
 * volumetric floodlights, and wet-obsidian floor live.
 */
export function WalkoutScene({
  standings,
  round,
  onSelectProfile,
}: {
  standings: DriverStanding[];
  round: number | undefined;
  onSelectProfile?: (standing: DriverStanding) => void;
}) {
  const reduce = useReducedMotion();
  const hasWebGL = useMemo(() => detectWebGL(), []);
  const show3D = !reduce && hasWebGL && standings.length > 0;

  const [introDone, setIntroDone] = useState<boolean>(Boolean(reduce));
  const [spotlightId, setSpotlightId] = useState<string>(standings[0]?.driver.id ?? '');

  useEffect(() => {
    if (!spotlightId && standings[0]) {
      setSpotlightId(standings[0].driver.id);
    }
  }, [standings, spotlightId]);

  useEffect(() => {
    if (reduce) {
      setIntroDone(true);
      return;
    }
    const timer = window.setTimeout(() => setIntroDone(true), 1_550);
    return () => window.clearTimeout(timer);
  }, [reduce]);

  const activeStanding =
    standings.find((s) => s.driver.id === spotlightId) ?? standings[0];
  const activeColor = activeStanding?.constructor.color ?? '#27F4D2';
  const activeNum = String(activeStanding?.driver.number ?? activeStanding?.position ?? '');

  const pins = useMemo(
    () =>
      standings.map((s) => ({
        id: s.driver.id,
        code: s.driver.code,
        number: s.driver.number,
        points: s.points,
        color: s.constructor.color || '#29b6ff',
      })),
    [standings]
  );

  const gridItems = standings.slice(0, 22);

  return (
    <section
      id="scene-walkout"
      aria-label="Drivers 3D helmet monolith setpiece"
      className="relative overflow-hidden bg-[#04060E] pt-[68px]"
    >
      {/* Skippable Ribbon Walkout Overlay (< 1.8s) */}
      {!reduce && !introDone && gridItems.length > 0 ? (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#04060E] px-6"
          role="status"
          aria-live="polite"
        >
          <div className="grid w-full max-w-5xl grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {gridItems.map((s, idx) => (
              <motion.div
                key={s.driver.id}
                className="flex items-center justify-between border-l-2 bg-white/[0.03] px-3 py-2.5"
                style={{ borderLeftColor: s.constructor.color }}
                initial={{
                  opacity: 0,
                  x: idx % 2 === 0 ? -120 : 120,
                  scaleX: 1.4,
                }}
                animate={{ opacity: [0, 1, 1, 0], x: 0, scaleX: 1 }}
                transition={{
                  duration: 1.25,
                  delay: idx * 0.025,
                  times: [0, 0.25, 0.72, 1],
                  ease: [0.16, 1, 0.3, 1],
                }}
              >
                <span className="num text-[12px] font-bold text-chalk">{s.driver.code}</span>
                <span
                  className="num text-[13px] font-extrabold"
                  style={{ color: s.constructor.color }}
                >
                  #{s.driver.number ?? s.position}
                </span>
              </motion.div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setIntroDone(true)}
            className="num fixed right-5 top-5 z-50 rounded-[3px] border border-white/25 bg-[#04060E]/85 px-3 py-1.5 text-[10.5px] uppercase tracking-[0.14em] text-chalk transition-colors hover:border-chalk"
          >
            Skip
          </button>
        </div>
      ) : null}

      <div className="relative h-[clamp(560px,82vh,760px)] w-full">
        {/* Background: 3D Helmet Monolith & Championship Ring (or static crest fallback) */}
        {show3D ? (
          <div className="absolute inset-0">
            <ViewportCanvasGate minHeight="560px" className="h-full w-full">
              <Suspense fallback={null}>
                <DriversHeroScene3D
                  drivers={pins}
                  activeDriverId={activeStanding?.driver.id ?? ''}
                  activeColor={activeColor}
                  activeNumber={activeNum}
                  reducedMotion={Boolean(reduce)}
                />
              </Suspense>
            </ViewportCanvasGate>
          </div>
        ) : (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(ellipse 65% 60% at 50% 35%, ${activeColor}28, transparent 65%)`,
            }}
            aria-hidden
          >
            {activeNum ? (
              <span
                className="num font-display absolute right-10 top-1/2 -translate-y-1/2 text-[clamp(10rem,28vw,22rem)] font-extrabold leading-none opacity-12"
                style={{ color: activeColor, fontStretch: '72%' }}
              >
                {activeNum}
              </span>
            ) : null}
          </div>
        )}

        {/* Seamless top & bottom studio fades into #04060E */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-28"
          style={{ background: 'linear-gradient(to bottom, #04060E 0%, transparent 100%)' }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-56"
          style={{
            background:
              'linear-gradient(to bottom, transparent 0%, rgba(4,6,14,0.58) 46%, #04060E 100%)',
          }}
          aria-hidden
        />

        {/* Foreground Studio HUD */}
        <div className="pointer-events-none relative z-10 flex h-full flex-col justify-between py-6 sm:py-8">
          {/* Top Metadata + Active Driver Profile Button */}
          <div className="shell flex flex-wrap items-start justify-between gap-4">
            <p className="num text-[10.5px] uppercase tracking-[0.2em] text-ash">
              {SEASON} Drivers&apos; Championship · Jolpica F1 API · Unofficial fan project
            </p>

            {activeStanding ? (
              <div className="pointer-events-auto flex flex-wrap items-center gap-2.5">
                <div className="num inline-flex items-center gap-2 rounded-[3px] border border-white/15 bg-[#04060E]/82 px-3 py-1.5 text-[10.5px] uppercase tracking-[0.12em] text-chalk backdrop-blur-md">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: activeColor }}
                    aria-hidden
                  />
                  <span>
                    #{activeNum} {activeStanding.driver.code} · {formatPoints(activeStanding.points)} pts
                  </span>
                </div>

                {onSelectProfile ? (
                  <button
                    type="button"
                    onClick={() => onSelectProfile(activeStanding)}
                    className="num inline-flex items-center gap-1 rounded-[3px] border border-white/25 bg-[#04060E]/82 px-3 py-1.5 text-[10.5px] uppercase tracking-[0.12em] text-chalk backdrop-blur-md transition-colors hover:border-chalk hover:bg-white/12"
                  >
                    Open profile
                    <ArrowUpRight className="size-3.5" />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Bottom Title Lockup + Interactive Spotlight Driver Dock */}
          <div className="shell space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-2">
                <h1
                  className="font-display pb-1 text-[clamp(2.5rem,6.4vw,5.2rem)] font-extrabold uppercase leading-[0.94] tracking-[-0.035em] text-chalk"
                  style={{ fontStretch: '72%', textWrap: 'balance' }}
                >
                  Twenty-two drivers,
                  <br />
                  one table
                </h1>
                {activeStanding ? (
                  <p className="num text-[12px] text-ash">
                    Spotlight:{' '}
                    <strong className="text-chalk">{activeStanding.driver.fullName}</strong> ·{' '}
                    {activeStanding.constructor.shortName} · {activeStanding.wins}W ·{' '}
                    {activeStanding.podiums}P
                  </p>
                ) : null}
              </div>

              <div className="num flex items-baseline gap-6 pb-1">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.16em] text-ash-dim">Classified</p>
                  <p className="text-[1.8rem] font-bold leading-none text-chalk">
                    {standings.length || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.16em] text-ash-dim">After round</p>
                  <p className="text-[1.8rem] font-bold leading-none text-gold">{round ?? '—'}</p>
                </div>
              </div>
            </div>

            {/* Interactive Spotlight Driver Dock — switches helmet, visor, ring & beams live */}
            {standings.length > 0 ? (
              <div
                className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto border-t border-white/10 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                role="tablist"
                aria-label="Spotlight driver on 3D helmet setpiece"
              >
                {standings.slice(0, 12).map((s) => {
                  const isActive = s.driver.id === activeStanding?.driver.id;
                  return (
                    <button
                      key={s.driver.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setSpotlightId(s.driver.id)}
                      className={`num flex shrink-0 items-center gap-1.5 rounded-[3px] border px-2.5 py-1.5 text-[10.5px] uppercase tracking-[0.08em] backdrop-blur-md transition-colors ${
                        isActive
                          ? 'border-chalk bg-white/15 text-chalk font-semibold'
                          : 'border-white/10 bg-[#04060E]/68 text-ash-dim hover:border-white/30 hover:text-chalk'
                      }`}
                    >
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: s.constructor.color }}
                        aria-hidden
                      />
                      <span>
                        #{s.driver.number ?? s.position} {s.driver.code}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
