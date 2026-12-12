import { useProgress } from '@react-three/drei';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';

interface PreloaderProps {
  onDone: () => void;
}

/** If the asset never reports back, stop waiting for it. */
const FALLBACK_MS = 12_000;

/**
 * Real preloader.
 *
 * `useProgress` reads three.js' `DefaultLoadingManager`, which is where the GLB
 * request actually lives — so the percentage is the download, not a timer
 * dressed up as one. Slow connections get a number that moves; cached visits cut
 * straight through.
 *
 * Loaded lazily by `HeroStage` so drei never enters the entry chunk.
 */
export default function Preloader({ onDone }: PreloaderProps) {
  const { progress, active } = useProgress();
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setTimedOut(true), FALLBACK_MS);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const finished = timedOut || (progress >= 100 && !active);
    if (!finished) return;
    const timer = window.setTimeout(onDone, 380);
    return () => window.clearTimeout(timer);
  }, [progress, active, timedOut, onDone]);

  const shown = Math.max(4, Math.round(progress));

  return (
    <motion.div
      className="fixed inset-0 z-[75] flex flex-col justify-between bg-ink px-[clamp(1.1rem,4vw,4cm)] py-10"
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] } }}
      aria-live="polite"
      aria-label="Loading the 2026 car"
    >
      <div className="flex items-start justify-between">
        <p className="eyebrow">PitLane · 2026</p>
        <p className="num text-[10px] uppercase tracking-[0.24em] text-ash-dim">
          {timedOut ? 'Proceeding' : 'Loading car'}
        </p>
      </div>

      <div className="mx-auto w-full max-w-2xl">
        <div className="flex items-end justify-between gap-6">
          <p className="display text-[clamp(2.2rem,6vw,4rem)] text-chalk">
            2026 Mercedes-AMG <span className="text-ash-dim">W17</span>
          </p>
          <p className="num text-[clamp(1.6rem,4vw,2.6rem)] leading-none text-chalk tabular-nums">
            {String(shown).padStart(2, '0')}
            <span className="text-[0.5em] text-ash-dim">%</span>
          </p>
        </div>

        <div className="mt-8 h-[3px] w-full bg-line">
          <motion.div
            className="h-full bg-accent"
            initial={{ width: '0%' }}
            animate={{ width: `${shown}%` }}
            transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>

        <div className="num mt-4 flex items-center justify-between text-[9px] uppercase tracking-[0.24em] text-ash-dim">
          <span>Studio environment · motion · telemetry</span>
          <span>{timedOut ? 'Timeout' : 'Mesh + materials'}</span>
        </div>
      </div>

      <div className="flex items-end justify-between">
        <p className="num max-w-xs text-[9px] uppercase leading-relaxed tracking-[0.18em] text-ash-dim">
          Model · Dave Love · CC BY 4.0
        </p>
        <p className="eyebrow">Lights out</p>
      </div>
    </motion.div>
  );
}
