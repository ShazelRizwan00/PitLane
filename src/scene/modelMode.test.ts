import { describe, expect, it } from 'vitest';
import {
  CAR_MODEL_CREDIT,
  CAR_MODEL_PATHS,
  CAR_ROSTER,
  DEFAULT_CAR_ID,
  MOBILE_LOD_MAX_WIDTH,
  SHOWROOM_CAR_IDS,
  carModelPath,
  carPathFor,
  isShowroomCarId,
  resolveCarLod,
} from './modelMode';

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

describe('Red Bull Dynasty roster', () => {
  it('exposes the three selectable showroom chassis', () => {
    expect(SHOWROOM_CAR_IDS).toEqual(['rb16b', 'rb19', 'rb22']);
    expect(DEFAULT_CAR_ID).toBe('rb22');
    expect(isShowroomCarId('rb16b')).toBe(true);
    expect(isShowroomCarId('rb19')).toBe(true);
    expect(isShowroomCarId('rb22')).toBe(true);
    expect(isShowroomCarId('unknown')).toBe(false);
  });

  it('gives every showroom car distinct LOD paths and full theme metadata', () => {
    const hex = /^#[0-9a-f]{6}$/i;
    for (const id of SHOWROOM_CAR_IDS) {
      const spec = CAR_ROSTER[id];
      expect(carPathFor(id, 'desktop')).toMatch(/\.glb$/);
      expect(carPathFor(id, 'mobile')).toMatch(/-mobile\.glb$/);
      expect(spec.paths.desktop).not.toBe(spec.paths.mobile);
      expect(spec.accent).toMatch(hex);
      expect(spec.secondary).toMatch(hex);
      expect(spec.tertiary).toMatch(hex);
      expect(spec.beamColors).toHaveLength(3);
      expect(spec.windColors).toHaveLength(2);
      expect(spec.backdropGlyph).toHaveLength(2);
      expect(spec.powerUnit).toBeTruthy();
      expect(spec.stat).toBeTruthy();
    }
  });
});

describe('CAR_MODEL_CREDIT', () => {
  it('carries the metadata for the featured Red Bull dynasty trio', () => {
    expect(CAR_MODEL_CREDIT.title).toContain('RB16B');
    expect(CAR_MODEL_CREDIT.title).toContain('RB19');
    expect(CAR_MODEL_CREDIT.title).toContain('RB22');
    expect(CAR_MODEL_CREDIT.author).toBeTruthy();
  });
});
