import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useRef } from 'react';

interface FavouriteSceneProps {
  familyName: string;
  fullName: string;
  teamName: string;
  teamColor: string;
  winPct: number;
  expectedPosition: number;
  podiumPct: number;
  overallConfidencePct: number;
  driverConfRange: [number, number] | null;
  afterRace: boolean;
}

/**
 * Scene 3 — The Favourite.
 * Enormous condensed display name + two crisp tabular figures (replaces old gauges).
 */
export function FavouriteScene({
  familyName,
  fullName,
  teamName,
  teamColor,
  winPct,
  expectedPosition,
  podiumPct,
  overallConfidencePct,
  driverConfRange,
  afterRace,
}: FavouriteSceneProps) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });

  const parallaxX = useTransform(scrollYProgress, [0, 1], ['-6%', '6%']);

  return (
    <section
      ref={ref}
      aria-label="Model favourite and confidence"
      className="relative overflow-hidden bg-ink py-20 sm:py-28"
    >
      {/* Subtle oversized background type drifting slowly behind foreground data */}
      <motion.div
        aria-hidden
        style={reduce ? undefined : { x: parallaxX }}
        className="display-monument pointer-events-none absolute -top-4 left-0 select-none whitespace-nowrap text-[clamp(8rem,24vw,22rem)] text-chalk/[0.025]"
      >
        {familyName} {familyName}
      </motion.div>

      <div className="shell relative z-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="h-[2px] w-8" style={{ backgroundColor: teamColor }} aria-hidden />
            <span className="text-[13px] text-ash">
              {afterRace ? 'Top-ranked model output' : 'Model favourite'} · {teamName}
            </span>
          </div>
          {afterRace ? (
            <span className="num text-[11.5px] text-ash-dim">Post-race model run</span>
          ) : null}
        </div>

        <h2 className="display-monument mt-5 text-[clamp(3.2rem,13vw,11.8rem)] text-chalk">
          {familyName}
        </h2>
        <p className="mt-3 text-[15px] text-ash">{fullName}</p>

        {/* Two enormous figures replacing the overlapping radial gauges */}
        <div className="mt-12 grid gap-10 border-y border-line py-9 sm:grid-cols-2 sm:divide-x sm:divide-line">
          <div className="sm:pr-10">
            <p
              className="num text-[clamp(3.2rem,7.2vw,6.2rem)] font-medium leading-none"
              style={{ color: teamColor }}
            >
              {winPct.toFixed(1)}%
            </p>
            <p className="mt-3 text-[14px] text-chalk">Win probability</p>
            <p className="num mt-1 text-[12px] text-ash-dim">
              Expected finish P{Number.isInteger(expectedPosition) ? expectedPosition : expectedPosition.toFixed(1)} · Podium{' '}
              {podiumPct.toFixed(1)}%
            </p>
          </div>

          <div className="sm:pl-10">
            <p
              data-testid="overall-confidence-value"
              className="num text-[clamp(3.2rem,7.2vw,6.2rem)] font-medium leading-none text-chalk"
            >
              {overallConfidencePct}%
            </p>
            <p className="mt-3 text-[14px] text-chalk">Overall model confidence</p>
            <p className="num mt-1 text-[12px] text-ash-dim">
              {driverConfRange
                ? `Raw snapshot value · drivers ${driverConfRange[0]}–${driverConfRange[1]}% (no offset applied)`
                : 'Raw snapshot value (no offset applied)'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
