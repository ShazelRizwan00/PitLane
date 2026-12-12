import { describe, expect, it } from 'vitest';
import { CAR_MODEL_CREDIT, CAR_MODEL_PATHS, carModelPath, MOBILE_LOD_MAX_WIDTH, resolveCarLod } from './modelMode';

describe('resolveCarLod', () => {
  it('sends a phone the mobile cut', () => {
    expect(resolveCarLod({ width: 390 })).toBe('mobile');
  });

  it('sends a desktop the full geometry', () => {
    expect(resolveCarLod({ width: 1440 })).toBe('desktop');
  });

  it('switches exactly at the documented breakpoint', () => {
    expect(resolveCarLod({ width: MOBILE_LOD_MAX_WIDTH })).toBe('mobile');
    expect(resolveCarLod({ width: MOBILE_LOD_MAX_WIDTH + 1 })).toBe('desktop');
  });

  it('gives weak tiers the cheap car at any width', () => {
    expect(resolveCarLod({ width: 1440, tier: 'reduced' })).toBe('mobile');
    expect(resolveCarLod({ width: 1440, tier: 'reduced-motion' })).toBe('mobile');
    expect(resolveCarLod({ width: 1440, tier: 'standard' })).toBe('desktop');
    expect(resolveCarLod({ width: 390, tier: 'cinematic' })).toBe('mobile');
  });
});

describe('carModelPath', () => {
  it('maps each LOD to its own file', () => {
    expect(carModelPath('desktop')).toBe(CAR_MODEL_PATHS.desktop);
    expect(carModelPath('mobile')).toBe(CAR_MODEL_PATHS.mobile);
    expect(CAR_MODEL_PATHS.desktop).not.toBe(CAR_MODEL_PATHS.mobile);
  });
});

describe('CAR_MODEL_CREDIT', () => {
  it('carries the CC BY 4.0 attribution for the shipped W17', () => {
    expect(CAR_MODEL_CREDIT.title).toContain('W17');
    expect(CAR_MODEL_CREDIT.license).toBe('CC BY 4.0');
    expect(CAR_MODEL_CREDIT.source).toContain('sketchfab.com');
  });
});
