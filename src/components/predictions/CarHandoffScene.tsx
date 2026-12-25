import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { Layers, Volume2, VolumeX } from 'lucide-react';
import { Suspense, lazy, useRef } from 'react';
import type { Race } from '@shared/schemas';
import { formatDateTime } from '@/lib/format';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';
import type { CarId } from '@/scene/modelMode';
import type { ProviderStatusKind } from './pitWallUtils';

const AiChamberScene = lazy(() => import('@/scene/AiChamberScene'));

interface CarHandoffSceneProps {
  carId: CarId;
  accentColor: string;
  scanTrigger: number;
  round: number | null;
  selectedRound: Race | undefined;
  xray: boolean;
  onToggleXray: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  statusInfo: { kind: ProviderStatusKind; label: string } | null;
  modelVersion: string | null;
  generatedAt: string | null;
  afterRace: boolean;
}

/**
 * Scene 2 — The Car (pool of light).
 * Wraps the UNTOUCHED AiChamberScene with zero hard bottom border and
 * darkens the surroundings on scroll to hand off to "Predictive race intelligence".
 */
export function CarHandoffScene({
  carId,
  accentColor,
  scanTrigger,
  round,
  selectedRound,
  xray,
  onToggleXray,
  soundEnabled,
  onToggleSound,
  statusInfo,
  modelVersion,
  generatedAt,
  afterRace,
}: CarHandoffSceneProps) {
  const reduce = useReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ['start start', 'end start'],
  });

  // Smooth surrounding darken on scroll — leaves 3D camera/lights/GLBs completely untouched
  const darkenOpacity = useTransform(scrollYProgress, [0.18, 0.85], [0, 0.72]);
  const titleY = useTransform(scrollYProgress, [0, 0.9], [0, -22]);

  return (
    <section
      ref={sectionRef}
      aria-label="Predictive race intelligence hero"
      className="relative overflow-hidden bg-ink pt-16"
    >
      <div className="relative min-h-[580px] w-full sm:min-h-[620px]">
        {/* Untouched 3D Car Setpiece sitting in the only pool of light */}
        <div className="absolute inset-0">
          <ViewportCanvasGate minHeight="580px" className="h-full w-full">
            <Suspense fallback={null}>
              <AiChamberScene
                carId={carId}
                accentColor={accentColor}
                scanTrigger={scanTrigger + (round ?? 0)}
                xray={xray}
                reducedMotion={Boolean(reduce)}
              />
            </Suspense>
          </ViewportCanvasGate>
        </div>

        {/* Scroll-driven darkness handoff veil */}
        <motion.div
          className="pointer-events-none absolute inset-0 bg-ink"
          style={reduce ? undefined : { opacity: darkenOpacity }}
          aria-hidden
        />

        {/* Soft top/radial/bottom mattes — completely eliminates any hard bottom edge */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-ink/90 to-transparent"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(62%_56%_at_50%_46%,rgba(4,6,14,0.02)_0%,rgba(4,6,14,0.62)_72%,#04060e_100%)]"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-ink via-ink/92 to-transparent"
          aria-hidden
        />

        {/* Foreground overlays */}
        <div className="pointer-events-none relative z-10 flex min-h-[580px] flex-col justify-between py-8 sm:min-h-[620px] sm:py-10">
          {/* Top honest status & controls row */}
          <div className="shell flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5 text-[12.5px] text-ash">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                {statusInfo ? (
                  <span className="inline-flex items-center gap-2 text-chalk">
                    <span
                      className="size-1.5 rounded-full"
                      style={{
                        backgroundColor:
                          statusInfo.kind === 'live'
                            ? '#27f4d2'
                            : statusInfo.kind === 'archived'
                              ? '#949db0'
                              : '#ffd000',
                      }}
                    />
                    {statusInfo.label}
                  </span>
                ) : (
                  <span>The Verdict</span>
                )}
                {modelVersion ? (
                  <>
                    <span className="text-ash-dim">·</span>
                    <span className="num text-ash">{modelVersion}</span>
                  </>
                ) : null}
                {generatedAt ? (
                  <>
                    <span className="text-ash-dim">·</span>
                    <span className="num text-ash">Generated {formatDateTime(generatedAt)}</span>
                  </>
                ) : null}
              </div>

              {afterRace ? (
                <p
                  data-testid="post-race-notice"
                  className="inline-block rounded-[2px] border border-line-bright bg-ink/88 px-2.5 py-1 text-[11.5px] text-chalk"
                >
                  Post-race model run — generated after the race; archived inputs included Round{' '}
                  {round ?? '—'} results.
                </p>
              ) : null}
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              {!reduce ? (
                <button
                  type="button"
                  onClick={onToggleSound}
                  aria-pressed={soundEnabled}
                  data-testid="sound-toggle"
                  className={`inline-flex items-center gap-1.5 rounded-[3px] border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                    soundEnabled
                      ? 'border-chalk/70 bg-chalk/12 text-chalk'
                      : 'border-line-bright bg-ink/80 text-ash hover:border-chalk/45 hover:text-chalk'
                  }`}
                >
                  {soundEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                  {soundEnabled ? 'Sound on' : 'Sound off'}
                </button>
              ) : null}

              <button
                type="button"
                onClick={onToggleXray}
                aria-pressed={xray}
                data-testid="chamber-xray-toggle"
                className={`inline-flex items-center gap-1.5 rounded-[3px] border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                  xray
                    ? 'border-chalk/70 bg-chalk/12 text-chalk'
                    : 'border-line-bright bg-ink/80 text-ash hover:border-chalk/45 hover:text-chalk'
                }`}
              >
                <Layers className="size-3.5" />
                {xray ? 'X-Ray active' : 'X-Ray view'}
              </button>
            </div>
          </div>

          {/* Lower headline handoff */}
          <motion.div
            style={reduce ? undefined : { y: titleY }}
            className="shell pb-4"
          >
            <h1 className="display-cut max-w-[16ch] text-[clamp(2.8rem,7vw,6.2rem)] text-chalk">
              Predictive race intelligence
            </h1>
            <p className="mt-3 max-w-[56ch] text-[14.5px] text-ash">
              {selectedRound
                ? `Round ${selectedRound.round} · ${selectedRound.name} · ${selectedRound.circuit.name}, ${selectedRound.circuit.locality}`
                : 'What did the model put at the front, and was it right?'}
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
