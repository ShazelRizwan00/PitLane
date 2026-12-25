import { Volume2, VolumeX } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Suspense, lazy, useEffect, useState } from 'react';
import type { LiveSession, SessionDriver, TelemetryPoint, Weather } from '@shared/schemas';
import { SEASON } from '@/api/hooks';
import { Tag } from '@/components/ui/kit';
import { formatDateTime } from '@/lib/format';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';
import type { CarId } from '@/scene/modelMode';
import { isRedBullDriver } from './liveUtils';

const TelemetryCarScene = lazy(() => import('@/scene/TelemetryCarScene'));

const REV_LED_COUNT = 15;

/**
 * Scene 1 — Ignition.
 * Opens dark around the untouched 3D car, sweeps 15 rev lights across the top edge
 * (< 1.8s, skippable), reveals "Sample by sample telemetry" with generous descender room,
 * and blends the bottom edge seamlessly into #04060E.
 */
export function IgnitionScene({
  carId,
  carLabel,
  session,
  activeDriver,
  activeTeamColor,
  liveSample,
  weather,
  audioEnabled,
  onToggleAudio,
}: {
  carId: CarId;
  carLabel: string;
  session: LiveSession | undefined;
  activeDriver: SessionDriver | undefined;
  activeTeamColor: string;
  liveSample: TelemetryPoint | null;
  weather: Weather | null;
  audioEnabled: boolean;
  onToggleAudio: () => void;
}) {
  const reduce = useReducedMotion();
  const [introDone, setIntroDone] = useState<boolean>(Boolean(reduce));

  useEffect(() => {
    if (reduce) {
      setIntroDone(true);
      return;
    }
    const timer = window.setTimeout(() => setIntroDone(true), 1_650);
    return () => window.clearTimeout(timer);
  }, [reduce]);

  const showMismatchNote = activeDriver !== undefined && !isRedBullDriver(activeDriver);

  return (
    <section
      id="scene-ignition"
      aria-label="Ignition"
      className="relative overflow-hidden bg-[#04060E] pt-[68px]"
    >
      {/* Top 15-LED Rev Sweep (< 1.8s intro, skippable) */}
      {!reduce && !introDone ? (
        <div
          className="fixed inset-x-0 top-0 z-50 flex items-center justify-between bg-[#04060E]/92 px-4 py-2 backdrop-blur-sm"
          role="status"
          aria-live="polite"
        >
          <div className="flex flex-1 items-center justify-center gap-1.5 sm:gap-2">
            {Array.from({ length: REV_LED_COUNT }).map((_, i) => {
              const color = i < 5 ? '#22c55e' : i < 10 ? '#ff1e32' : '#29b6ff';
              return (
                <motion.span
                  key={i}
                  className="h-2 w-4 rounded-full sm:h-2.5 sm:w-6"
                  style={{ backgroundColor: color, boxShadow: `0 0 12px ${color}` }}
                  initial={{ opacity: 0.12, scaleX: 0.6 }}
                  animate={{ opacity: [0.15, 1, 1, 0], scaleX: [0.7, 1, 1, 1] }}
                  transition={{
                    duration: 1.35,
                    delay: i * 0.042,
                    times: [0, 0.25, 0.72, 1],
                    ease: [0.16, 1, 0.3, 1],
                  }}
                />
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setIntroDone(true)}
            className="num ml-3 shrink-0 rounded-[3px] border border-white/15 px-2.5 py-1 text-[10px] uppercase tracking-[0.14em] text-chalk/80 transition-colors hover:border-chalk hover:text-chalk"
          >
            Skip
          </button>
        </div>
      ) : null}

      <div className="relative h-[clamp(440px,62vh,640px)] w-full">
        {/* Untouched 3D Car Setpiece — strictly wrapped inside absolute inset-0 */}
        <div className="absolute inset-0">
          <ViewportCanvasGate minHeight="440px" className="h-full w-full">
            <Suspense fallback={null}>
              <TelemetryCarScene
                mode="telemetry"
                carId={carId}
                teamColor={activeTeamColor}
                speedKmh={liveSample?.speed ?? 0}
                throttlePct={liveSample?.throttle ?? 0}
                brakeActive={(liveSample?.brake ?? 0) > 0}
                drsActive={false}
                reducedMotion={Boolean(reduce)}
              />
            </Suspense>
          </ViewportCanvasGate>
        </div>

        {/* Darkness shroud that lifts as rev sweep completes */}
        {!reduce ? (
          <motion.div
            className="pointer-events-none absolute inset-0 bg-[#04060E]"
            initial={{ opacity: 0.92 }}
            animate={{ opacity: introDone ? 0 : 0.35 }}
            transition={{ duration: 0.95, ease: [0.16, 1, 0.3, 1] }}
            aria-hidden
          />
        ) : null}

        {/* Seamless top & bottom fades into #04060E (eliminates hard canvas bottom edge) */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-28"
          style={{
            background: 'linear-gradient(to bottom, #04060E 0%, rgba(4,6,14,0.55) 55%, transparent 100%)',
          }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-52"
          style={{
            background:
              'linear-gradient(to bottom, transparent 0%, rgba(4,6,14,0.52) 48%, #04060E 100%)',
          }}
          aria-hidden
        />

        {/* Foreground Typography & Rig Disclosure */}
        <div className="pointer-events-none relative z-10 flex h-full flex-col justify-between py-6 sm:py-8">
          {/* Top metadata row */}
          <div className="shell flex flex-wrap items-start justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-ash">
              <span className="inline-block h-3 w-[2px]" style={{ backgroundColor: activeTeamColor }} aria-hidden />
              <span className="num uppercase tracking-[0.16em] text-chalk/90">
                {session
                  ? `${session.countryName} · ${session.circuitShortName} · ${session.name}`
                  : `${SEASON} OpenF1 Live Timing`}
              </span>
              {session?.isLive ? <Tag tone="live">Live</Tag> : <Tag tone="muted">Replay</Tag>}
              {session ? (
                <span className="num hidden text-ash-dim md:inline">
                  {formatDateTime(session.dateStart)} UTC
                </span>
              ) : null}
              {weather ? (
                <span className="num hidden text-ash-dim lg:inline">
                  Air {weather.airTemperature.toFixed(1)}°C · Track {weather.trackTemperature.toFixed(1)}°C
                </span>
              ) : null}
            </div>

            <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-2">
              <span
                className="num rounded-[3px] border border-white/12 bg-[#04060E]/82 px-2.5 py-1 text-[10px] uppercase tracking-[0.1em] text-ash backdrop-blur-sm"
                title="3D visual chassis rig used to visualize telemetry from any driver"
              >
                Visual rig · {carLabel}
                {showMismatchNote && activeDriver
                  ? ` · displaying ${activeDriver.code} #${activeDriver.number} data`
                  : ''}
              </span>

              <button
                type="button"
                onClick={onToggleAudio}
                aria-pressed={audioEnabled}
                className={`num inline-flex items-center gap-1.5 rounded-[3px] border px-2.5 py-1 text-[10px] uppercase tracking-[0.12em] backdrop-blur-sm transition-colors ${
                  audioEnabled
                    ? 'border-accent/60 bg-accent/18 text-chalk'
                    : 'border-white/12 bg-[#04060E]/82 text-ash hover:border-white/30 hover:text-chalk'
                }`}
              >
                {audioEnabled ? <Volume2 className="size-3.5 text-accent" /> : <VolumeX className="size-3.5" />}
                Engine audio: {audioEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          {/* Bottom title anchor — generous line-height & padding so p/y descenders NEVER clip */}
          <div className="shell flex flex-col gap-2">
            <motion.p
              className="num text-[11px] uppercase tracking-[0.26em] text-ash"
              initial={reduce ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.65, delay: introDone ? 0 : 0.75, ease: [0.16, 1, 0.3, 1] }}
            >
              Onboard telemetry · OpenF1 sample feed
            </motion.p>
            <motion.h1
              className="font-display max-w-[18ch] pb-2 text-[clamp(2.4rem,6.4vw,5.4rem)] font-extrabold uppercase leading-[1.06] tracking-[-0.03em] text-chalk"
              style={{ fontStretch: '74%' }}
              initial={reduce ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.78, delay: introDone ? 0 : 0.88, ease: [0.16, 1, 0.3, 1] }}
            >
              Sample by sample telemetry
            </motion.h1>
          </div>
        </div>
      </div>
    </section>
  );
}
