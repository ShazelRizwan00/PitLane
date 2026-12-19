import type { Transition, Variants } from 'motion/react';

/**
 * Shared motion language.
 *
 * One vocabulary for the whole site: fast snaps for UI feedback, slow glides
 * for cinematic reveals. Everything is spring-based so interruptions feel
 * physical rather than cut off.
 */

export const easeOutExpo = [0.16, 1, 0.3, 1] as const;

export const springs = {
  snap: { type: 'spring', stiffness: 520, damping: 34, mass: 0.7 },
  kinetic: { type: 'spring', stiffness: 420, damping: 28, mass: 0.7 },
  soft: { type: 'spring', stiffness: 300, damping: 30, mass: 0.9 },
  atelier: { type: 'spring', stiffness: 220, damping: 28, mass: 0.9 },
  glide: { type: 'spring', stiffness: 120, damping: 24, mass: 1 },
  drift: { type: 'spring', stiffness: 60, damping: 20, mass: 1.2 },
} satisfies Record<string, Transition>;

export const durations = {
  fast: 0.18,
  base: 0.42,
  slow: 0.9,
  cinematic: 1.4,
} as const;

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 26 },
  visible: { opacity: 1, y: 0, transition: springs.soft },
};

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: durations.base, ease: easeOutExpo } },
};

export const maskUp: Variants = {
  hidden: { opacity: 0, clipPath: 'inset(100% 0% 0% 0%)', y: 18 },
  visible: {
    opacity: 1,
    clipPath: 'inset(0% 0% 0% 0%)',
    y: 0,
    transition: { duration: durations.slow, ease: easeOutExpo },
  },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.94 },
  visible: { opacity: 1, scale: 1, transition: springs.glide },
};

export const staggerContainer = (staggerChildren = 0.07, delayChildren = 0): Variants => ({
  hidden: {},
  visible: { transition: { staggerChildren, delayChildren } },
});

export const rowReveal: Variants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: springs.snap },
};

/**
 * Route change: the incoming page is unmasked upwards instead of fading in.
 * The clip-path wipe is paired with a brand rail sweep in `App.tsx`, so a
 * navigation reads as a title card rather than a page reload.
 */
export const pageTransition: Variants = {
  initial: { opacity: 0, y: 14, clipPath: 'inset(0% 0% 6% 0%)' },
  animate: {
    opacity: 1,
    y: 0,
    clipPath: 'inset(0% 0% 0% 0%)',
    transition: { duration: 0.48, ease: easeOutExpo },
  },
  exit: {
    opacity: 0,
    y: -10,
    clipPath: 'inset(0% 0% 4% 0%)',
    transition: { duration: 0.24, ease: easeOutExpo },
  },
};

/** The hairline that sweeps the top of the viewport on a route change. */
export const brandRail: Variants = {
  initial: { scaleX: 0, opacity: 1 },
  animate: {
    scaleX: 1,
    opacity: 1,
    transition: { duration: 0.55, ease: easeOutExpo },
  },
  exit: { opacity: 0, transition: { duration: 0.35, ease: 'linear' } },
};

/** Number of words to stagger in cinematic headings. */
export const HEADING_STAGGER = 0.055;
