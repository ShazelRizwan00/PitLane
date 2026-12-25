import { motion, useReducedMotion } from 'motion/react';
import { ArrowDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Race } from '@shared/schemas';
import { SEASON } from '@/api/hooks';
import { Tag } from '@/components/ui/kit';
import { formatDateTime } from '@/lib/format';

const COLS = 12;
const ROWS = 5;

/**
 * Scene 1 — Chequered Flag.
 * A chequered flag made of light ripples across the screen and tears away (< 1.8s, skippable)
 * to reveal "Every finisher, every gap" with generous descender room.
 */
export function ChequeredFlagScene({
  race,
  dataSource,
  isStale,
  onJumpToTable,
}: {
  race: Race | undefined;
  dataSource: string;
  isStale: boolean;
  onJumpToTable: () => void;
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

  return (
    <section id="scene-flag" aria-label="Chequered flag intro" className="relative bg-[#04060E] pt-24 pb-12 sm:pt-28 sm:pb-16">
      {/* Rippling Light Chequered Flag Overlay (< 1.8s, skippable) */}
      {!reduce && !introDone ? (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#04060E]"
          role="status"
          aria-live="polite"
        >
          <div className="grid h-full w-full grid-cols-12 grid-rows-5 gap-0 overflow-hidden">
            {Array.from({ length: COLS * ROWS }).map((_, i) => {
              const col = i % COLS;
              const row = Math.floor(i / COLS);
              const isLight = (col + row) % 2 === 0;
              const delay = (col * 0.045 + row * 0.032);
              return (
                <motion.div
                  key={i}
                  style={{
                    backgroundColor: isLight ? '#f3efe6' : '#080c18',
                  }}
                  initial={{ opacity: isLight ? 0.92 : 0.96, scaleY: 1, skewX: 0 }}
                  animate={{
                    opacity: [isLight ? 0.92 : 0.96, isLight ? 1 : 0.4, 0],
                    scaleY: [1, 0.85, 0],
                    x: [0, 14, 60],
                  }}
                  transition={{
                    duration: 0.95,
                    delay,
                    times: [0, 0.38, 1],
                    ease: [0.16, 1, 0.3, 1],
                  }}
                />
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setIntroDone(true)}
            className="num fixed right-5 top-5 z-50 rounded-[3px] border border-white/30 bg-[#04060E]/85 px-3 py-1.5 text-[10.5px] uppercase tracking-[0.14em] text-chalk transition-colors hover:border-chalk"
          >
            Skip
          </button>
        </div>
      ) : null}

      <div className="shell flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="num text-[11px] uppercase tracking-[0.22em] text-ash">
              {SEASON} {race ? `· Round ${String(race.round).padStart(2, '0')} · ${race.name}` : 'Race Results'}
            </span>
            {race?.hasSprint ? <Tag tone="gold">Sprint weekend</Tag> : null}
            {isStale ? <Tag tone="muted">Served stale</Tag> : null}
          </div>

          <h1
            className="font-display pb-2 text-[clamp(2.5rem,6.4vw,5.2rem)] font-extrabold uppercase leading-[1.06] tracking-[-0.03em] text-chalk"
            style={{ fontStretch: '72%' }}
          >
            Every finisher, every gap
          </h1>

          <p className="num text-[11px] uppercase tracking-[0.16em] text-ash-dim">
            Source: {dataSource} · Unofficial fan project
            {race ? `  ·  ${formatDateTime(race.isoDateTime)} UTC` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={onJumpToTable}
          className="num inline-flex w-fit items-center gap-2 rounded-[3px] border border-white/20 bg-white/[0.04] px-3.5 py-2 text-[11px] uppercase tracking-[0.14em] text-chalk transition-colors hover:border-chalk hover:bg-white/10"
        >
          Jump to full classification
          <ArrowDown className="size-3.5" />
        </button>
      </div>
    </section>
  );
}
