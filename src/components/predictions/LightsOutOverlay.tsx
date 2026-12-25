import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { playLightBeep, playLightsOut } from './verdictAudio';

export const LIGHTS_OUT_STORAGE_KEY = 'pitlane:verdict-lights-seen';

interface LightsOutOverlayProps {
  visible: boolean;
  soundEnabled: boolean;
  onDone: () => void;
}

/**
 * Scene 1 — First-visit-only five crimson start lights (< 2 s, non-blocking, skippable).
 * Page data fetches immediately underneath this overlay.
 */
export function LightsOutOverlay({ visible, soundEnabled, onDone }: LightsOutOverlayProps) {
  const [litCount, setLitCount] = useState(0);
  const [blackout, setBlackout] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setLitCount(0);
    setBlackout(false);

    const timers: number[] = [];
    for (let i = 1; i <= 5; i += 1) {
      timers.push(
        window.setTimeout(() => {
          setLitCount(i);
          playLightBeep(soundEnabled);
        }, 120 + (i - 1) * 220)
      );
    }

    // Hold briefly, then cut lights out and dismiss
    timers.push(
      window.setTimeout(() => {
        setBlackout(true);
        playLightsOut(soundEnabled);
      }, 1360)
    );
    timers.push(
      window.setTimeout(() => {
        onDone();
      }, 1680)
    );

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        onDone();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener('keydown', onKey);
    };
  }, [visible, soundEnabled, onDone]);

  return (
    <AnimatePresence>
      {visible ? (
        <motion.div
          key="verdict-lights-out"
          role="dialog"
          aria-modal="false"
          aria-label="Start lights sequence"
          data-testid="verdict-lights-overlay"
          onClick={onDone}
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.34, ease: [0.16, 1, 0.3, 1] } }}
          className="fixed inset-0 z-[72] flex cursor-pointer flex-col items-center justify-center bg-ink"
        >
          <div className="flex items-center gap-3.5 sm:gap-6">
            {Array.from({ length: 5 }).map((_, idx) => {
              const isLit = !blackout && idx < litCount;
              return (
                <div
                  key={idx}
                  className="flex h-24 w-11 flex-col items-center justify-around rounded-[6px] border border-line bg-[#080c16] p-1.5 sm:h-32 sm:w-14"
                >
                  <span
                    className="size-6 rounded-full transition-all duration-100 sm:size-8"
                    style={{
                      backgroundColor: isLit ? '#ff1e32' : '#18131a',
                      boxShadow: isLit ? '0 0 26px rgba(255,30,50,0.75)' : 'none',
                    }}
                  />
                  <span
                    className="size-6 rounded-full transition-all duration-100 sm:size-8"
                    style={{
                      backgroundColor: isLit ? '#ff1e32' : '#18131a',
                      boxShadow: isLit ? '0 0 26px rgba(255,30,50,0.75)' : 'none',
                    }}
                  />
                </div>
              );
            })}
          </div>

          <p className="num mt-8 text-[11px] tracking-[0.22em] text-ash-dim">
            {blackout ? 'LIGHTS OUT' : 'THE VERDICT'}
          </p>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDone();
            }}
            data-testid="skip-lights"
            className="mt-10 rounded-[3px] border border-line-bright px-3.5 py-1.5 text-[11.5px] text-ash transition-colors hover:border-chalk/50 hover:text-chalk"
          >
            Skip
          </button>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
