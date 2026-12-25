import { useCallback, useEffect, useState } from 'react';

/**
 * Quality tiers for the hero stage.
 *
 * The governing rule is that a normal laptop must not stutter: the page starts
 * at `standard`, and only earns `cinematic` after it has *measured* that the
 * machine can hold it. Everything expensive — the composer, soft shadows, the
 * turntable, the sweep — is decided here once and then applied as props.
 *
 * Tiers
 * -----
 * | Tier             | Who gets it                                 | What runs |
 * | ---------------- | ------------------------------------------- | --------- |
 * | `cinematic`      | ≥768 px **and** ≥55 fps measured for 3 s     | half-res bloom + DOF + CA, one scene render, sweep, turntable |
 * | `standard`       | the starting tier above 768 px               | half-res bloom, vignette, SMAA, sweep, turntable |
 * | `reduced`        | phones, or anything the governor demotes     | no composer, no sweep, no turntable, mobile LOD |
 * | `reduced-motion` | `prefers-reduced-motion: reduce`             | static stage, no composer, no intro |
 */

export type QualityTier = 'cinematic' | 'standard' | 'reduced' | 'reduced-motion';

export interface QualityInput {
  /** Viewport width in CSS pixels. */
  width: number;
  /** Device pixel ratio. */
  dpr: number;
  /** `prefers-reduced-motion: reduce`. */
  reducedMotion: boolean;
}

/**
 * Renderer DPR caps. These are the single biggest lever on a fill-rate-bound
 * hero: 2.0 quadruples the pixels of 1.0 for very little visible gain on a
 * 1440 px viewport.
 */
const DPR_CAP: Record<QualityTier, number> = {
  cinematic: 1.25,
  standard: 1,
  reduced: 1,
  'reduced-motion': 1,
};

export interface TierSettings {
  tier: QualityTier;
  /** Renderer pixel-ratio cap. */
  dpr: number;
  /** Mount the `EffectComposer` at all. */
  composer: boolean;
  bloom: boolean;
  /** Resolution multiplier for the bloom pyramid (low-frequency by nature). */
  bloomScale: number;
  depthOfField: boolean;
  /** Resolution multiplier for the bokeh pass. */
  dofScale: number;
  chromaticAberration: boolean;
  vignette: boolean;
  smaa: boolean;
  /** Animated key-light sweep that tracks scroll. */
  sweep: boolean;
  /** Idle museum turntable after ~8 s without input. */
  turntable: boolean;
  shadows: boolean;
  /** drei `<Environment>` PMREM resolution. */
  environmentResolution: number;
}

export const QUALITY_TIERS: readonly QualityTier[] = [
  'cinematic',
  'standard',
  'reduced',
  'reduced-motion',
];

export type QualityPreference = 'auto' | 'cinematic' | 'standard' | 'reduced';

export const QUALITY_PREFERENCES: readonly QualityPreference[] = [
  'auto',
  'cinematic',
  'standard',
  'reduced',
];

export const QUALITY_LABELS: Record<
  QualityPreference,
  { label: string; short: string; detail: string }
> = {
  auto: { label: 'Auto', short: 'Auto', detail: 'Adapts automatically to live FPS' },
  cinematic: { label: 'High', short: 'High', detail: '1.25× DPR · 4K decals · bloom & reflections' },
  standard: { label: 'Medium', short: 'Med', detail: '1× DPR · 4K decals · bloom & reflections' },
  reduced: { label: 'Low', short: 'Low', detail: '1× DPR · fast LOD · no post-FX (max FPS)' },
};

const QUALITY_PREF_KEY = 'pitlane:quality-pref';
const QUALITY_PREF_EVENT = 'pitlane:quality-change';

export function isQualityPreference(value: unknown): value is QualityPreference {
  return (
    value === 'auto' ||
    value === 'cinematic' ||
    value === 'standard' ||
    value === 'reduced'
  );
}

export function readStoredQualityPreference(): QualityPreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(QUALITY_PREF_KEY);
    return isQualityPreference(raw) ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

export function useQualityPreference(): {
  preference: QualityPreference;
  setPreference: (next: QualityPreference) => void;
} {
  const [preference, setPreferenceState] = useState<QualityPreference>(readStoredQualityPreference);

  useEffect(() => {
    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<unknown>).detail;
      if (isQualityPreference(next)) setPreferenceState(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === QUALITY_PREF_KEY && isQualityPreference(event.newValue)) {
        setPreferenceState(event.newValue);
      }
    };
    window.addEventListener(QUALITY_PREF_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(QUALITY_PREF_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setPreference = useCallback((next: QualityPreference) => {
    setPreferenceState(next);
    try {
      window.localStorage.setItem(QUALITY_PREF_KEY, next);
    } catch {
      // Storage unavailable (private browsing / sandboxed iframe).
    }
    window.dispatchEvent(new CustomEvent(QUALITY_PREF_EVENT, { detail: next }));
  }, []);

  return { preference, setPreference };
}

/**
 * Starting tier. Reduced motion wins outright: it is a stated preference, not a
 * performance guess. Nothing starts at `cinematic` — see `shouldPromote`.
 */
export function resolveQualityTier({ width, dpr, reducedMotion }: QualityInput): QualityTier {
  if (reducedMotion) return 'reduced-motion';
  // DPR below 1 means a scaled-down display: no point paying for effects.
  if (width >= 768 && dpr >= 1) return 'standard';
  return 'reduced';
}

export function tierSettings(tier: QualityTier): TierSettings {
  const composer = tier === 'cinematic' || tier === 'standard';
  return {
    tier,
    dpr: DPR_CAP[tier],
    composer,
    bloom: composer,
    bloomScale: 0.5,
    depthOfField: false,
    dofScale: 0.5,
    chromaticAberration: false,
    vignette: composer,
    smaa: false,
    sweep: composer,
    turntable: composer,
    shadows: composer,
    environmentResolution: tier === 'reduced' || tier === 'reduced-motion' ? 128 : 256,
  };
}

/** One step down the ladder. `reduced-motion` is terminal (it is a preference). */
export function downgradeTier(tier: QualityTier, steps = 1): QualityTier {
  const ladder: QualityTier[] = ['cinematic', 'standard', 'reduced'];
  if (tier === 'reduced-motion') return tier;
  const index = ladder.indexOf(tier);
  const next = Math.min(ladder.length - 1, Math.max(0, index) + steps);
  return ladder[next] ?? 'reduced';
}

/** One step up. Only `standard` may be promoted, and only to `cinematic`. */
export function promoteTier(tier: QualityTier): QualityTier {
  return tier === 'standard' ? 'cinematic' : tier;
}

/** Mean frames per second for a measurement window. */
export function sampleFps(frames: number, elapsedMs: number): number {
  if (frames <= 0 || elapsedMs <= 0) return 0;
  return (frames / elapsedMs) * 1000;
}

/** Measurement window before the governor is allowed to act. */
export const FPS_WINDOW_MS = 2000;
/** How long a machine must hold `PROMOTE_FPS` before it earns `cinematic`. */
export const PROMOTE_WINDOW_MS = 3000;
/** Frame rate required for promotion. */
export const PROMOTE_FPS = 55;

/**
 * Debug/audit override: `?quality=cinematic` pins a tier and disables the
 * governor. Used by `npm run audit:hero` so headless software rendering can
 * still capture the composed frame, and handy when tuning by hand.
 */
export function parseQualityOverride(search: string): QualityTier | null {
  const match = /[?&]quality=(cinematic|standard|reduced|reduced-motion)(?:&|$)/.exec(search);
  return (match?.[1] as QualityTier | undefined) ?? null;
}

/**
 * How far to drop for a measured frame rate.
 *
 * Below 40 fps the scene is not interactive, so skip straight past `standard`.
 * Between 40 and 50 fps drop one step. `reduced` and `reduced-motion` are floors.
 */
export function governorStep(tier: QualityTier, fps: number): QualityTier {
  if (tier === 'reduced' || tier === 'reduced-motion') return tier;
  if (fps <= 0) return tier;
  if (fps < 40) return downgradeTier(tier, 2);
  if (fps < 50) return downgradeTier(tier, 1);
  return tier;
}

/** True when this tier is allowed to climb (only `standard` → `cinematic`). */
export function shouldPromote(tier: QualityTier, fps: number): boolean {
  return tier === 'standard' && fps >= PROMOTE_FPS;
}

/** Everything the audit and DevTools need to know about the live stage. */
export interface StageStats {
  tier: QualityTier;
  /** Rolling measured frame rate. */
  fps: number;
  /** No reveal, camera damping, sweep or turntable work left. */
  settled: boolean;
  /** Frames rendered since mount. Stops growing when the stage is idle. */
  frames: number;
  /** Pixel ratio the renderer is actually using. */
  dpr: number;
}

declare global {
  interface Window {
    /** Live tier, read by the hero audit. */
    __PITLANE_QUALITY__?: QualityTier;
    /** Live measurements, read by the hero audit. */
    __PITLANE_STATS__?: StageStats;
  }
}
