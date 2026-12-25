import { motion, useReducedMotion } from 'motion/react';
import { useMemo } from 'react';
import type { Race, RaceResult } from '@shared/schemas';
import { formatPoints } from '@/lib/format';
import { TeamChip } from '@/components/ui/kit';
import { formatStartedLabel } from './resultsUtils';

/**
 * Scene 2 — Winner Reveal.
 * Full-bleed winner typography with giant ghost car number behind it,
 * team-colour floodlights, restrained confetti (disabled under reduced motion),
 * and race time, started position ("Started: P4"), points, and laps.
 */
export function WinnerRevealScene({
  race,
  winner,
  replayKey,
}: {
  race: Race;
  winner: RaceResult;
  replayKey: number;
}) {
  const reduce = useReducedMotion();
  const teamColor = winner.constructor.color || '#29b6ff';

  const confetti = useMemo(() => {
    let seed = race.round * 97 + 13;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    return Array.from({ length: 26 }, (_, i) => ({
      id: i,
      left: `${rand() * 100}%`,
      delay: rand() * 1.4,
      dur: 3.6 + rand() * 2.4,
      drift: (rand() - 0.5) * 90,
      rot: rand() * 360,
      light: i % 3 === 0,
    }));
  }, [race.round]);

  return (
    <section
      id="scene-winner"
      aria-label="Race winner reveal"
      className="relative overflow-hidden border-y border-white/10 bg-[#04060E] py-20 sm:py-28"
    >
      {/* Team-colour floodlights from upper corners */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse 65% 60% at 15% 0%, ${teamColor}38, transparent 62%), radial-gradient(ellipse 55% 55% at 88% 8%, ${teamColor}26, transparent 60%)`,
        }}
        aria-hidden
      />

      {/* Restrained drifting confetti (skipped on reduced motion) */}
      {!reduce ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          {confetti.map((piece) => (
            <motion.span
              key={`${replayKey}-${piece.id}`}
              className="absolute -top-4 h-2.5 w-1.5 rounded-[1px]"
              style={{
                left: piece.left,
                backgroundColor: piece.light ? '#f3efe6' : teamColor,
                opacity: piece.light ? 0.55 : 0.7,
              }}
              initial={{ y: -20, x: 0, rotate: piece.rot, opacity: 0 }}
              animate={{
                y: '115vh',
                x: piece.drift,
                rotate: piece.rot + 280,
                opacity: [0, piece.light ? 0.5 : 0.72, 0],
              }}
              transition={{
                duration: piece.dur,
                delay: piece.delay,
                ease: 'linear',
              }}
            />
          ))}
        </div>
      ) : null}

      {/* Giant ghost car number watermark behind winner name */}
      {winner.driver.number !== null ? (
        <div
          className="pointer-events-none absolute inset-y-0 right-4 flex items-center select-none sm:right-12"
          aria-hidden
        >
          <span
            className="num font-display text-[clamp(11rem,34vw,26rem)] font-extrabold leading-none tracking-[-0.06em]"
            style={{
              color: teamColor,
              opacity: 0.14,
              fontStretch: '72%',
            }}
          >
            {winner.driver.number}
          </span>
        </div>
      ) : null}

      <div className="shell relative z-10 space-y-8">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="num text-[11px] uppercase tracking-[0.26em] text-gold">
              Grand Prix Winner
            </span>
            <TeamChip color={teamColor} label={winner.constructor.name} />
          </div>

          <motion.h2
            key={`winner-${replayKey}`}
            initial={reduce ? false : { opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.62, ease: [0.16, 1, 0.3, 1] }}
            className="font-display max-w-[14ch] pb-2 text-[clamp(2.8rem,8.6vw,7.4rem)] font-extrabold uppercase leading-[0.94] tracking-[-0.035em] text-chalk"
            style={{ fontStretch: '72%' }}
          >
            {winner.driver.fullName}
          </motion.h2>
        </div>

        {/* 4 Key Winner Stats */}
        <div className="grid grid-cols-2 gap-6 border-t border-white/12 pt-7 sm:grid-cols-4">
          <div>
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Race time</p>
            <p className="num mt-1.5 text-[clamp(1.2rem,2.4vw,1.8rem)] font-semibold text-chalk">
              {winner.timeFormatted ?? winner.status}
            </p>
          </div>
          <div>
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Started</p>
            <p className="num mt-1.5 text-[clamp(1.2rem,2.4vw,1.8rem)] font-semibold text-chalk">
              {formatStartedLabel(winner.grid)}
            </p>
          </div>
          <div>
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Points</p>
            <p className="num mt-1.5 text-[clamp(1.2rem,2.4vw,1.8rem)] font-semibold text-gold">
              +{formatPoints(winner.points)}
            </p>
          </div>
          <div>
            <p className="num text-[10px] uppercase tracking-[0.18em] text-ash-dim">Laps</p>
            <p className="num mt-1.5 text-[clamp(1.2rem,2.4vw,1.8rem)] font-semibold text-chalk">
              {winner.laps}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
