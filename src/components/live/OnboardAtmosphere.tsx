import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

/**
 * Atmosphere overlay for ONBOARD:
 * - Subtle film grain across the viewport
 * - Speed-reactive peripheral horizontal motion streaks (> 210 km/h)
 * - Soft peripheral edge vignette that tightens slightly with speed (never blurs text)
 * - Crimson edge flare under braking
 * - Fast team-colour wipe on driver change
 *
 * Completely disabled when prefers-reduced-motion is active.
 */
export function OnboardAtmosphere({
  speedKmh,
  brakePct,
  wipeToken,
  wipeColor,
}: {
  speedKmh: number;
  brakePct: number;
  wipeToken: number;
  wipeColor: string;
}) {
  const reduce = useReducedMotion();
  if (reduce) return null;

  const speedIntensity = Math.min(1, Math.max(0, (speedKmh - 205) / 135));
  const brakeIntensity = brakePct > 0 ? Math.min(1, brakePct / 100) : 0;

  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden>
      {/* Film grain */}
      <div className="film-grain absolute inset-0 opacity-60" />

      {/* Speed-reactive peripheral streaks along left & right edges only */}
      {speedIntensity > 0.04 ? (
        <>
          <div
            className="absolute inset-y-0 left-0 w-[18vw] max-w-[260px] transition-opacity duration-150"
            style={{
              opacity: speedIntensity * 0.55,
              backgroundImage:
                'repeating-linear-gradient(180deg, transparent 0px, transparent 19px, rgba(243,239,230,0.22) 20px, transparent 21px, transparent 43px, rgba(243,239,230,0.12) 44px, transparent 45px)',
              maskImage: 'linear-gradient(90deg, rgba(0,0,0,0.9) 0%, transparent 100%)',
              WebkitMaskImage: 'linear-gradient(90deg, rgba(0,0,0,0.9) 0%, transparent 100%)',
            }}
          />
          <div
            className="absolute inset-y-0 right-0 w-[18vw] max-w-[260px] transition-opacity duration-150"
            style={{
              opacity: speedIntensity * 0.55,
              backgroundImage:
                'repeating-linear-gradient(180deg, transparent 0px, transparent 27px, rgba(243,239,230,0.2) 28px, transparent 29px, transparent 59px, rgba(243,239,230,0.14) 60px, transparent 61px)',
              maskImage: 'linear-gradient(270deg, rgba(0,0,0,0.9) 0%, transparent 100%)',
              WebkitMaskImage: 'linear-gradient(270deg, rgba(0,0,0,0.9) 0%, transparent 100%)',
            }}
          />
          {/* Subtle peripheral vignette/tunneling at extreme speed */}
          <div
            className="absolute inset-0 transition-opacity duration-200"
            style={{
              opacity: speedIntensity * 0.35,
              background:
                'radial-gradient(ellipse 72% 70% at 50% 50%, transparent 56%, rgba(4,6,14,0.85) 100%)',
            }}
          />
        </>
      ) : null}

      {/* Red edge flare under braking */}
      <div
        className="absolute inset-0 transition-opacity duration-100"
        style={{
          opacity: brakeIntensity * 0.42,
          background:
            'radial-gradient(ellipse 88% 82% at 50% 50%, transparent 62%, rgba(255,30,50,0.42) 100%)',
        }}
      />

      {/* Team-colour wipe on driver switch */}
      <AnimatePresence>
        {wipeToken > 0 ? (
          <motion.div
            key={wipeToken}
            className="absolute inset-y-0 w-[62vw]"
            style={{
              background: `linear-gradient(90deg, transparent 0%, ${wipeColor} 45%, rgba(243,239,230,0.85) 50%, ${wipeColor} 55%, transparent 100%)`,
              opacity: 0.24,
            }}
            initial={{ x: '-80vw' }}
            animate={{ x: '130vw' }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
}
