import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import type { DriverStanding } from '@shared/schemas';
import { SEASON } from '@/api/hooks';
import { TeamChip } from '@/components/ui/kit';
import { computeChampionMargin } from './driversUtils';

function useCountUp(target: number, enabled: boolean, durationMs = 1100): number {
  const [value, setValue] = useState<number>(enabled ? 0 : target);
  useEffect(() => {
    if (!enabled) {
      setValue(target);
      return;
    }
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(Math.round(target * eased));
      if (t < 1) rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, enabled, durationMs]);
  return value;
}

/**
 * Scene 2 — The Champion.
 * Full-bleed stage with giant car number watermark, sweeping team-colour floodlights,
 * restrained confetti (disabled under reduced motion), and counting figures.
 */
export function ChampionBannerScene({
  standings,
}: {
  standings: DriverStanding[];
}) {
  const reduce = useReducedMotion();
  const champion = standings[0];
  const margin = useMemo(() => computeChampionMargin(standings), [standings]);

  const ptsCount = useCountUp(Math.round(champion?.points ?? 0), !reduce);
  const winsCount = useCountUp(champion?.wins ?? 0, !reduce);
  const podiumsCount = useCountUp(champion?.podiums ?? 0, !reduce);
  const marginCount = useCountUp(Math.round(margin), !reduce);

  const confetti = useMemo(() => {
    let seed = 2026;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    return Array.from({ length: 28 }, (_, i) => ({
      id: i,
      left: `${rand() * 100}%`,
      delay: rand() * 1.8,
      dur: 4.0 + rand() * 2.5,
      drift: (rand() - 0.5) * 100,
      rot: rand() * 360,
      ivory: i % 3 === 0,
    }));
  }, []);

  if (!champion) return null;
  const color = champion.constructor.color || '#27F4D2';

  return (
    <section
      id="scene-champion"
      aria-label="Championship leader"
      className="relative overflow-hidden border-y border-white/10 bg-[#04060E] py-20 sm:py-28"
    >
      {/* Sweeping Team-Colour Floodlights */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 68% 62% at 14% 0%, ${color}38, transparent 62%), radial-gradient(ellipse 58% 58% at 86% 6%, ${color}24, transparent 60%)`,
        }}
        aria-hidden
      />

      {/* Restrained Confetti */}
      {!reduce ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          {confetti.map((p) => (
            <motion.span
              key={p.id}
              className="absolute -top-4 h-2.5 w-1.5 rounded-[1px]"
              style={{
                left: p.left,
                backgroundColor: p.ivory ? '#f3efe6' : color,
                opacity: p.ivory ? 0.55 : 0.72,
              }}
              initial={{ y: -20, x: 0, rotate: p.rot, opacity: 0 }}
              animate={{
                y: '110vh',
                x: p.drift,
                rotate: p.rot + 300,
                opacity: [0, p.ivory ? 0.55 : 0.72, 0],
              }}
              transition={{ duration: p.dur, delay: p.delay, ease: 'linear' }}
            />
          ))}
        </div>
      ) : null}

      {/* Giant Ghost Car Number */}
      {champion.driver.number !== null ? (
        <div
          className="pointer-events-none absolute inset-y-0 right-4 flex items-center select-none sm:right-12"
          aria-hidden
        >
          <span
            className="num font-display text-[clamp(12rem,36vw,28rem)] font-extrabold leading-none tracking-[-0.06em]"
            style={{ color, opacity: 0.14, fontStretch: '72%' }}
          >
            {champion.driver.number}
          </span>
        </div>
      ) : null}

      <div className="shell relative z-10 space-y-8">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="num text-[11px] uppercase tracking-[0.26em] text-gold">
              {SEASON} World Champion
            </span>
            <TeamChip color={color} label={champion.constructor.name} />
          </div>

          <motion.h2
            initial={reduce ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
            className="font-display max-w-[14ch] pb-2 text-[clamp(2.8rem,8.4vw,7.4rem)] font-extrabold uppercase leading-[0.94] tracking-[-0.035em] text-chalk"
            style={{ fontStretch: '72%' }}
          >
            {champion.driver.fullName}
          </motion.h2>
        </div>

        <div className="grid grid-cols-2 gap-6 border-t border-white/12 pt-7 sm:grid-cols-4">
          <div>
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Points</p>
            <p className="num mt-1.5 font-display text-[clamp(2rem,4vw,3.2rem)] font-extrabold leading-none text-chalk" style={{ fontStretch: '74%' }}>
              {ptsCount}
            </p>
          </div>
          <div>
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Wins</p>
            <p className="num mt-1.5 font-display text-[clamp(2rem,4vw,3.2rem)] font-extrabold leading-none text-chalk" style={{ fontStretch: '74%' }}>
              {winsCount}
            </p>
          </div>
          <div>
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Podiums</p>
            <p className="num mt-1.5 font-display text-[clamp(2rem,4vw,3.2rem)] font-extrabold leading-none text-chalk" style={{ fontStretch: '74%' }}>
              {podiumsCount}
            </p>
          </div>
          <div>
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Winning margin</p>
            <p className="num mt-1.5 font-display text-[clamp(2rem,4vw,3.2rem)] font-extrabold leading-none text-gold" style={{ fontStretch: '74%' }}>
              +{marginCount}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
