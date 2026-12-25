import { motion, useReducedMotion } from 'motion/react';
import { Suspense, lazy, useMemo } from 'react';
import type { RaceResult } from '@shared/schemas';
import { ViewportCanvasGate } from '@/scene/ViewportCanvasGate';
import { formatClassificationTime } from './resultsUtils';

const PodiumScene3D = lazy(() => import('./PodiumScene3D'));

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
 * Scene 3 — Podium.
 * Three architectural plinths in 2–1–3 order rising into team-colour spotlights.
 * Pure typography and car numbers — zero invented driver likenesses.
 * Falls back cleanly to a static typographic 2–1–3 podium on reduced motion or no WebGL.
 */
export function PodiumStageScene({
  rows,
  leaderLaps,
  replayKey,
}: {
  rows: RaceResult[];
  leaderLaps: number;
  replayKey: number;
}) {
  const reduce = useReducedMotion();
  const hasWebGL = useMemo(() => detectWebGL(), []);
  const show3D = !reduce && hasWebGL;

  const p1 = rows.find((r) => r.position === 1);
  const p2 = rows.find((r) => r.position === 2);
  const p3 = rows.find((r) => r.position === 3);
  if (!p1) return null;

  const ordered = [
    p2 ? { row: p2, orderIdx: 0, heightCls: 'sm:h-[210px]' } : null,
    { row: p1, orderIdx: 1, heightCls: 'sm:h-[268px]' },
    p3 ? { row: p3, orderIdx: 2, heightCls: 'sm:h-[176px]' } : null,
  ].filter((x): x is { row: RaceResult; orderIdx: number; heightCls: string } => x !== null);

  return (
    <section
      id="scene-podium"
      aria-labelledby="scene-podium-heading"
      className="relative overflow-hidden border-b border-white/10 bg-[#04060E] py-16 sm:py-24"
    >
      <div className="shell space-y-6">
        <div>
          <p className="num text-[10.5px] uppercase tracking-[0.22em] text-ash-dim">
            The podium · 2 – 1 – 3 order
          </p>
          <h2
            id="scene-podium-heading"
            className="font-display mt-1 text-[clamp(1.9rem,4vw,3.1rem)] font-extrabold uppercase leading-[1.02] tracking-[-0.03em] text-chalk"
            style={{ fontStretch: '72%' }}
          >
            Parc Fermé top three
          </h2>
        </div>

        <div className="relative min-h-[360px] w-full overflow-hidden sm:min-h-[420px]">
          {/* Lazy-loaded 3D Plinths Backdrop */}
          {show3D ? (
            <div className="pointer-events-none absolute inset-0 hidden sm:block">
              <ViewportCanvasGate minHeight="420px" className="h-full w-full">
                <Suspense fallback={null}>
                  <PodiumScene3D
                    replayKey={replayKey}
                    specs={ordered.map(({ row }) => ({
                      position: row.position as 1 | 2 | 3,
                      color: row.constructor.color || '#29b6ff',
                    }))}
                  />
                </Suspense>
              </ViewportCanvasGate>
            </div>
          ) : null}

          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-24"
            style={{ background: 'linear-gradient(to top, #04060E, transparent)' }}
            aria-hidden
          />

          {/* Sharp Typographic Podium Cards in 2 – 1 – 3 Order */}
          <div className="relative z-10 grid grid-cols-1 items-end gap-4 pt-12 sm:grid-cols-3 sm:gap-6 sm:pt-28">
            {ordered.map(({ row, orderIdx, heightCls }) => {
              const color = row.constructor.color || '#29b6ff';
              const delay = orderIdx === 0 ? 0.12 : orderIdx === 1 ? 0.38 : 0.64;
              const timeInfo = formatClassificationTime(row, leaderLaps);
              return (
                <motion.div
                  key={`${replayKey}-${row.driver.id}`}
                  initial={reduce ? false : { opacity: 0, y: 36 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.72, delay, ease: [0.16, 1, 0.3, 1] }}
                  className={`flex flex-col justify-between border border-white/12 border-t-2 bg-[#060a14]/84 p-5 backdrop-blur-sm ${heightCls}`}
                  style={{ borderTopColor: color }}
                >
                  <div className="flex items-start justify-between">
                    <span
                      className="num font-display text-[2.4rem] font-extrabold leading-none"
                      style={{ color, fontStretch: '72%' }}
                    >
                      0{row.position}
                    </span>
                    {row.driver.number !== null ? (
                      <span className="num text-[1.1rem] font-bold text-ash-dim">
                        #{row.driver.number}
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-4 space-y-1">
                    <p className="font-display text-[clamp(1.25rem,2.4vw,1.9rem)] font-extrabold uppercase leading-tight text-chalk" style={{ fontStretch: '74%' }}>
                      {row.driver.familyName}
                    </p>
                    <p className="text-[12px] text-ash">{row.constructor.name}</p>
                    <p className="num pt-1 text-[12px] font-medium text-chalk/90">{timeInfo.label}</p>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
