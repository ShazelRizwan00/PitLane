import { useEffect, useState } from 'react';
import type { QualityTier } from './quality';

/**
 * Where the hero car comes from.
 *
 * - `procedural` – built from code geometry in `F1Car.tsx` (fallback)
 * - `glb`        – the optimised 2026 Mercedes W17 at one of the LOD paths below
 *
 * `VITE_CAR_MODEL` forces a mode; `auto` (default) probes for the GLB once and
 * falls back to the procedural car, so deleting the asset never breaks the hero.
 */
export type CarModelMode = 'procedural' | 'glb';

/** Selectable 2026 chassis in the PitLane showroom. */
export type CarId = 'w17' | 'rb22';

/** Level of detail for the shipped car. */
export type CarLod = 'desktop' | 'mobile';

export const CAR_MODEL_PATHS = {
  desktop: '/models/rb22.glb',
  mobile: '/models/rb22-mobile.glb',
} as const;

export const CAR_ROSTER: Record<
  CarId,
  {
    id: CarId;
    shortName: string;
    title: string;
    team: string;
    accent: string;
    secondary: string;
    paths: { desktop: string; mobile: string };
  }
> = {
  w17: {
    id: 'w17',
    shortName: 'W17',
    title: '2026 Mercedes-AMG F1 W17',
    team: 'Mercedes-AMG Petronas',
    accent: '#00e0be',
    secondary: '#e6c37a',
    paths: { desktop: '/models/f1.glb', mobile: '/models/f1-mobile.glb' },
  },
  rb22: {
    id: 'rb22',
    shortName: 'RB22',
    title: '2026 Oracle Red Bull Racing RB22',
    team: 'Oracle Red Bull Racing',
    accent: '#ff2e24',
    secondary: '#ffd000',
    paths: { desktop: '/models/rb22.glb', mobile: '/models/rb22-mobile.glb' },
  },
};

export function carPathFor(car: CarId, lod: CarLod): string {
  return CAR_ROSTER[car].paths[lod];
}

/**
 * Viewports narrower than this get the simplified 59k-triangle LOD regardless of
 * the tier: a phone cannot resolve the extra wing detail in a 390 px frame.
 */
export const MOBILE_LOD_MAX_WIDTH = 768;

export interface CarLodInput {
  /** Viewport width in CSS pixels. */
  width: number;
  /** Live quality tier. Weak tiers get the cheap car at any width. */
  tier?: QualityTier;
}

/** Pure so the choice is unit-testable and reported in diagnostics. */
export function resolveCarLod({ width, tier }: CarLodInput): CarLod {
  if (width <= MOBILE_LOD_MAX_WIDTH) return 'mobile';
  if (tier === 'reduced' || tier === 'reduced-motion') return 'mobile';
  return 'desktop';
}

export function carModelPath(lod: CarLod): string {
  return CAR_MODEL_PATHS[lod];
}

const preference = import.meta.env.VITE_CAR_MODEL ?? 'auto';

const probes = new Map<string, Promise<boolean>>();

function probeModel(path: string): Promise<boolean> {
  const cached = probes.get(path);
  if (cached) return cached;
  const pending = fetch(path, { method: 'HEAD' })
    .then((response) => {
      const type = response.headers.get('content-type') ?? '';
      return response.ok && !type.includes('text/html');
    })
    .catch(() => false);
  probes.set(path, pending);
  return pending;
}

export function useViewportWidth(): number {
  const [width, setWidth] = useState(() =>
    typeof window === 'undefined' ? 1440 : window.innerWidth
  );

  useEffect(() => {
    let frame = 0;
    const onResize = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setWidth(window.innerWidth));
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return width;
}

export interface CarModelState {
  mode: CarModelMode;
  lod: CarLod;
  path: string;
  /** Viewport width the LOD was resolved from. */
  width: number;
}

export function useCarModel(): CarModelState {
  const width = useViewportWidth();
  const lod = resolveCarLod({ width });
  const path = carModelPath(lod);
  const [available, setAvailable] = useState(preference === 'glb');

  useEffect(() => {
    if (preference !== 'auto') return;
    let cancelled = false;
    setAvailable(false);
    void probeModel(path).then((found) => {
      if (!cancelled) setAvailable(found);
    });
    return () => {
      cancelled = true;
    };
  }, [path]);

  if (preference === 'glb') return { mode: 'glb', lod, path, width };
  if (preference === 'procedural') return { mode: 'procedural', lod, path, width };
  return { mode: available ? 'glb' : 'procedural', lod, path, width };
}

export const CAR_MODEL_CREDIT = {
  title: '2026 Oracle Red Bull Racing RB22',
  author: 'PitLane 3D Showcase',
  license: 'Custom 2026 RB22 Asset',
  licenseUrl: 'https://www.redbullracing.com/',
  source: 'https://www.redbullracing.com/',
} as const;
