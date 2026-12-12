import { describe, expect, it } from 'vitest';
import {
  downgradeTier,
  governorStep,
  parseQualityOverride,
  promoteTier,
  resolveQualityTier,
  sampleFps,
  shouldPromote,
  tierSettings,
} from './quality';

const base = { width: 1440, dpr: 2, reducedMotion: false };

describe('resolveQualityTier', () => {
  it('starts a desktop on standard, not cinematic', () => {
    expect(resolveQualityTier(base)).toBe('standard');
  });

  it('treats a phone as reduced', () => {
    expect(resolveQualityTier({ width: 390, dpr: 3, reducedMotion: false })).toBe('reduced');
  });

  it('never elevates a low-DPR display', () => {
    expect(resolveQualityTier({ width: 1440, dpr: 0.8, reducedMotion: false })).toBe('reduced');
  });

  it('lets prefers-reduced-motion win outright', () => {
    expect(resolveQualityTier({ ...base, reducedMotion: true })).toBe('reduced-motion');
    expect(resolveQualityTier({ width: 390, dpr: 3, reducedMotion: true })).toBe('reduced-motion');
  });
});

describe('governorStep', () => {
  it('drops one tier between 40 and 50 fps', () => {
    expect(governorStep('cinematic', 45)).toBe('standard');
    expect(governorStep('standard', 44)).toBe('reduced');
  });

  it('skips past standard below 40 fps', () => {
    expect(governorStep('cinematic', 35)).toBe('reduced');
  });

  it('never upgrades, and reduced is a floor', () => {
    expect(governorStep('cinematic', 120)).toBe('cinematic');
    expect(governorStep('reduced', 10)).toBe('reduced');
  });

  it('leaves reduced-motion alone', () => {
    expect(governorStep('reduced-motion', 12)).toBe('reduced-motion');
  });

  it('ignores an unmeasurable window', () => {
    expect(governorStep('cinematic', 0)).toBe('cinematic');
  });
});

describe('promotion', () => {
  it('only promotes standard to cinematic', () => {
    expect(promoteTier('standard')).toBe('cinematic');
    expect(promoteTier('cinematic')).toBe('cinematic');
    expect(promoteTier('reduced')).toBe('reduced');
    expect(promoteTier('reduced-motion')).toBe('reduced-motion');
  });

  it('requires a measured 55 fps', () => {
    expect(shouldPromote('standard', 58)).toBe(true);
    expect(shouldPromote('standard', 54)).toBe(false);
    expect(shouldPromote('reduced', 120)).toBe(false);
  });
});

describe('downgradeTier', () => {
  it('walks down the ladder and stops at reduced', () => {
    expect(downgradeTier('cinematic')).toBe('standard');
    expect(downgradeTier('standard')).toBe('reduced');
    expect(downgradeTier('reduced')).toBe('reduced');
    expect(downgradeTier('cinematic', 2)).toBe('reduced');
  });
});

describe('sampleFps', () => {
  it('converts a frame window to fps', () => {
    expect(sampleFps(120, 2000)).toBeCloseTo(60, 5);
    expect(sampleFps(0, 2000)).toBe(0);
    expect(sampleFps(10, 0)).toBe(0);
  });
});

describe('parseQualityOverride', () => {
  it('reads a pinned tier from the query string', () => {
    expect(parseQualityOverride('?quality=cinematic')).toBe('cinematic');
    expect(parseQualityOverride('?foo=1&quality=reduced')).toBe('reduced');
    expect(parseQualityOverride('?quality=ultra')).toBeNull();
    expect(parseQualityOverride('')).toBeNull();
  });
});

describe('tierSettings', () => {
  it('mounts the composer from standard upwards only', () => {
    expect(tierSettings('cinematic').composer).toBe(true);
    expect(tierSettings('standard').composer).toBe(true);
    expect(tierSettings('reduced').composer).toBe(false);
    expect(tierSettings('reduced-motion').composer).toBe(false);
  });

  it('caps DPR below 2 on every tier', () => {
    expect(tierSettings('cinematic').dpr).toBe(1.5);
    expect(tierSettings('standard').dpr).toBe(1.25);
    expect(tierSettings('reduced').dpr).toBe(1);
    expect(tierSettings('reduced-motion').dpr).toBe(1);
  });

  it('renders bloom and DOF at half resolution', () => {
    expect(tierSettings('cinematic').bloomScale).toBe(0.5);
    expect(tierSettings('cinematic').dofScale).toBe(0.5);
  });

  it('skips SMAA where DPR is already dense', () => {
    expect(tierSettings('cinematic').smaa).toBe(false);
    expect(tierSettings('standard').smaa).toBe(true);
    expect(tierSettings('reduced').smaa).toBe(false);
  });

  it('switches off motion effects below the composer tiers', () => {
    expect(tierSettings('reduced').sweep).toBe(false);
    expect(tierSettings('reduced').turntable).toBe(false);
    expect(tierSettings('reduced-motion').sweep).toBe(false);
    expect(tierSettings('cinematic').turntable).toBe(true);
  });
});
