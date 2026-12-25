import { useCallback, useEffect, useState } from 'react';
import type { QualityTier } from './quality';

/**
 * Where the hero car comes from.
 *
 * - `procedural` – built from code geometry in `F1Car.tsx` (fallback)
 * - `glb`        – one of the optimised Red Bull Dynasty GLBs at desktop/mobile LOD
 *
 * `VITE_CAR_MODEL` forces a mode; `auto` (default) probes for the GLB once and
 * falls back to the procedural car, so deleting the asset never breaks the hero.
 */
export type CarModelMode = 'procedural' | 'glb';

/** Selectable chassis IDs in the PitLane showroom. */
export type CarId = 'rb16b' | 'rb19' | 'rb22' | 'w17';

/** The three Red Bull Dynasty cars featured in the main 3D setpiece. */
export const SHOWROOM_CAR_IDS = ['rb16b', 'rb19', 'rb22'] as const;
export type ShowroomCarId = (typeof SHOWROOM_CAR_IDS)[number];

export const DEFAULT_CAR_ID: ShowroomCarId = 'rb22';

/** Level of detail for the shipped car. */
export type CarLod = 'desktop' | 'mobile';

export const CAR_MODEL_PATHS = {
  desktop: '/models/rb22.glb',
  mobile: '/models/rb22-mobile.glb',
} as const;

export interface CarSpec {
  id: CarId;
  shortName: string;
  title: string;
  team: string;
  year: string;
  eraTag: string;
  powerUnit: string;
  stat: string;
  headline: string;
  /** Primary rim / active UI accent. */
  accent: string;
  /** Secondary highlight / calibration tick & badge accent. */
  secondary: string;
  /** Cool/warm counter-fill accent. */
  tertiary: string;
  /** Key spotlight tint. */
  keyColor: string;
  /** Three volumetric spotlight shaft colors [key, fill, rim]. */
  beamColors: [string, string, string];
  /** Wind-tunnel streamline gradient [nose, tail]. */
  windColors: [string, string];
  /** Giant architectural backdrop glyph behind the launch plinth. */
  backdropGlyph: string;
  /** Explicit forward-axis override when automated wing-span detection guesses wrong. */
  frontFacing?: 'auto' | 'plusZ' | 'minusZ';
  paths: { desktop: string; mobile: string };
}

export const CAR_ROSTER: Record<CarId, CarSpec> = {
  rb16b: {
    id: 'rb16b',
    shortName: 'RB16B',
    title: '2021 Red Bull Racing RB16B',
    team: 'Red Bull Racing Honda',
    year: '2021',
    eraTag: 'The Challenger',
    powerUnit: 'Honda RA621H',
    stat: '10 wins · WDC',
    headline: 'High-rake precision sculpted for the fiercest title fight in modern Formula 1.',
    accent: '#e10600',
    secondary: '#ffb800',
    tertiary: '#58b4ff',
    keyColor: '#fff0d4',
    beamColors: ['#ffcf70', '#58b4ff', '#e10600'],
    windColors: ['#ffcf70', '#e10600'],
    backdropGlyph: '21',
    frontFacing: 'plusZ',
    paths: { desktop: '/models/rb16b.glb', mobile: '/models/rb16b-mobile.glb' },
  },
  rb19: {
    id: 'rb19',
    shortName: 'RB19',
    title: '2023 Oracle Red Bull Racing RB19',
    team: 'Oracle Red Bull Racing',
    year: '2023',
    eraTag: 'The Apex',
    powerUnit: 'Honda RBPTH001',
    stat: '21 / 22 wins',
    headline: 'Ground-effect perfection. Twenty-one victories in a single unstoppable season.',
    accent: '#ffd000',
    secondary: '#1ec8ff',
    tertiary: '#385eff',
    keyColor: '#f8fbff',
    beamColors: ['#ffe89e', '#1ec8ff', '#ffd000'],
    windColors: ['#1ec8ff', '#ffd000'],
    backdropGlyph: '23',
    paths: { desktop: '/models/rb19.glb', mobile: '/models/rb19-mobile.glb' },
  },
  rb22: {
    id: 'rb22',
    shortName: 'RB22',
    title: '2026 Oracle Red Bull Racing RB22',
    team: 'Oracle Red Bull Racing',
    year: '2026',
    eraTag: 'The Next Era',
    powerUnit: 'RBPT-Ford DM01',
    stat: 'Active aero regs',
    headline: 'Next-generation active aerodynamics built around the 2026 hybrid power unit.',
    accent: '#ff1e32',
    secondary: '#ffd000',
    tertiary: '#1ec8ff',
    keyColor: '#fff6e0',
    beamColors: ['#ffe8a3', '#1ec8ff', '#ff1e32'],
    windColors: ['#1ec8ff', '#ff1e32'],
    backdropGlyph: '26',
    paths: { desktop: '/models/rb22.glb', mobile: '/models/rb22-mobile.glb' },
  },
  w17: {
    id: 'w17',
    shortName: 'W17',
    title: '2026 Mercedes-AMG F1 W17',
    team: 'Mercedes-AMG Petronas',
    year: '2026',
    eraTag: 'Silver Arrow',
    powerUnit: 'Mercedes-AMG M17',
    stat: '2026 challenger',
    headline: 'Silver Arrow aerodynamic study for the 2026 regulatory reset.',
    accent: '#00e0be',
    secondary: '#e6c37a',
    tertiary: '#5ea8ff',
    keyColor: '#f4f9ff',
    beamColors: ['#d8f4ff', '#00e0be', '#e6c37a'],
    windColors: ['#00e0be', '#e6c37a'],
    backdropGlyph: '17',
    paths: { desktop: '/models/f1.glb', mobile: '/models/f1-mobile.glb' },
  },
};

export function carPathFor(car: CarId, lod: CarLod): string {
  return CAR_ROSTER[car].paths[lod];
}

export function isShowroomCarId(value: string | null | undefined): value is ShowroomCarId {
  return Boolean(value && (SHOWROOM_CAR_IDS as readonly string[]).includes(value));
}

const SELECTED_CAR_KEY = 'pitlane:selected-car';
const SELECTED_CAR_EVENT = 'pitlane:car-change';

function readStoredCar(): ShowroomCarId {
  if (typeof window === 'undefined') return DEFAULT_CAR_ID;
  try {
    const raw = window.localStorage.getItem(SELECTED_CAR_KEY);
    return isShowroomCarId(raw) ? raw : DEFAULT_CAR_ID;
  } catch {
    return DEFAULT_CAR_ID;
  }
}

/**
 * Shared selected chassis across the hero, AI chamber, live telemetry tunnel,
 * and constructor garage. Persists to `localStorage` and broadcasts changes
 * to any other mounted hook instances without a global state library.
 */
export function useSelectedCar(): {
  carId: ShowroomCarId;
  spec: CarSpec;
  setCarId: (next: ShowroomCarId) => void;
} {
  const [carId, setCarState] = useState<ShowroomCarId>(readStoredCar);

  useEffect(() => {
    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<string>).detail;
      if (isShowroomCarId(next)) setCarState(next);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === SELECTED_CAR_KEY && isShowroomCarId(event.newValue)) {
        setCarState(event.newValue);
      }
    };
    window.addEventListener(SELECTED_CAR_EVENT, onCustom);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SELECTED_CAR_EVENT, onCustom);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const setCarId = useCallback((next: ShowroomCarId) => {
    setCarState(next);
    try {
      window.localStorage.setItem(SELECTED_CAR_KEY, next);
    } catch {
      // Storage unavailable (private browsing / sandboxed iframe).
    }
    window.dispatchEvent(new CustomEvent(SELECTED_CAR_EVENT, { detail: next }));
  }, []);

  return { carId, spec: CAR_ROSTER[carId], setCarId };
}

/**
 * Viewports narrower than this get the simplified mobile LOD regardless of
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
  title: 'Red Bull Dynasty Showcase (RB16B · RB19 · RB22)',
  author: 'PitLane 3D Showcase',
  license: 'Custom Multi-Era GLB Assets',
  licenseUrl: 'https://www.redbullracing.com/',
  source: 'https://www.redbullracing.com/',
} as const;
