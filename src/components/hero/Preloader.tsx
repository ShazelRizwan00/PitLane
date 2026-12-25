import { useProgress } from '@react-three/drei';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { useSelectedCar } from '@/scene/modelMode';

interface PreloaderProps {
  onDone: () => void;
}

const FALLBACK_MS = 12_000;

/**
 * Dynamic GLB download preloader for the selected Red Bull Dynasty chassis.
 */
export default function Preloader({ onDone }: PreloaderProps) {
  const { progress, active } = useProgress();
  const { spec } = useSelectedCar();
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
      aria-label={`Loading ${spec.title}`}
    >
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-3">
          <span
            className="inline-block h-3.5 w-[2.5px]"
            style={{ backgroundColor: spec.accent }}
            aria-hidden
          />
          <p className="eyebrow text-chalk">PitLane AI · {spec.year}</p>
        </div>
        <p className="num text-[10px] uppercase tracking-[0.24em] text-cyan">
          {timedOut ? 'Proceeding' : 'Initializing wind tunnel'}
        </p>
      </div>

      <div className="mx-auto w-full max-w-2xl">
        <div className="flex items-end justify-between gap-6">
          <div>
            <p className="eyebrow mb-3 text-gold">Milton Keynes Wind-Tunnel Cathedral</p>
            <p className="display text-[clamp(2rem,5.5vw,3.8rem)] text-chalk">
              {spec.year} Red Bull{' '}
              <span style={{ color: spec.accent }}>{spec.shortName}</span>
            </p>
          </div>
          <p className="num text-[clamp(1.8rem,4.2vw,2.8rem)] leading-none text-gold tabular-nums">
            {String(shown).padStart(2, '0')}
            <span className="text-[0.48em] text-ash-dim">%</span>
          </p>
        </div>

        <div className="mt-8 h-[2.5px] w-full bg-line">
          <motion.div
            className="h-full bg-gradient-to-r from-accent via-gold to-cyan"
            initial={{ width: '0%' }}
            animate={{ width: `${shown}%` }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>

        <div className="num mt-4 flex items-center justify-between text-[9px] uppercase tracking-[0.24em] text-ash-dim">
          <span>
            Wet obsidian floor · {spec.powerUnit} · {spec.shortName} mesh
          </span>
          <span>{timedOut ? 'Timeout' : '4K liveries & cinema shaders'}</span>
        </div>
      </div>

      <div className="flex items-end justify-between">
        <p className="num max-w-xs text-[9px] uppercase leading-relaxed tracking-[0.18em] text-ash-dim">
          {spec.title}
        </p>
        <p className="eyebrow text-ash-dim">Cathedral ready</p>
      </div>
    </motion.div>
  );
}
