import { describe, expect, it } from 'vitest';
import type { TelemetryPoint } from '@shared/schemas';
import { computeGearboxWhineHz, computeV6AudioParams, detectShiftEvent } from './engineAudio';
import { V6_WORKLET_PROCESSOR_NAME, V6_WORKLET_SOURCE } from './v6WorkletSource';
import { sampleTelemetryAtTime } from './liveUtils';

function makePoint(overrides: Partial<TelemetryPoint> & { t: number }): TelemetryPoint {
  return {
    date: `2026-12-06T13:32:00.000Z`,
    speed: 240,
    throttle: 100,
    brake: 0,
    gear: 6,
    drs: 0,
    rpm: 10_800,
    ...overrides,
  };
}

describe('sampleTelemetryAtTime', () => {
  it('smoothly linearly interpolates speed, throttle, brake, and RPM within the same gear', () => {
    const points = [
      makePoint({ t: 0, speed: 200, throttle: 50, brake: 0, gear: 5, rpm: 10_000 }),
      makePoint({ t: 1, speed: 240, throttle: 100, brake: 0, gear: 5, rpm: 11_000 }),
    ];
    const mid = sampleTelemetryAtTime(points, 0.5);
    expect(mid?.speed).toBeCloseTo(220);
    expect(mid?.throttle).toBeCloseTo(75);
    expect(mid?.rpm).toBeCloseTo(10_500);
    expect(mid?.gear).toBe(5);
  });

  it('preserves crisp RPM step across gear shifts instead of smearing', () => {
    const points = [
      makePoint({ t: 0, gear: 6, rpm: 12_200, speed: 270 }),
      makePoint({ t: 1, gear: 7, rpm: 10_800, speed: 280 }),
    ];
    const before = sampleTelemetryAtTime(points, 0.35);
    const after = sampleTelemetryAtTime(points, 0.65);
    expect(before?.gear).toBe(6);
    expect(before?.rpm).toBe(12_200);
    expect(after?.gear).toBe(7);
    expect(after?.rpm).toBe(10_800);
  });
});

describe('detectShiftEvent', () => {
  it('distinguishes upshifts, downshifts, and ignores neutral', () => {
    expect(detectShiftEvent(5, 6)).toBe('upshift');
    expect(detectShiftEvent(6, 3)).toBe('downshift');
    expect(detectShiftEvent(6, 6)).toBe('none');
    expect(detectShiftEvent(0, 1)).toBe('none');
    expect(detectShiftEvent(2, 0)).toBe('none');
  });
});

describe('computeV6AudioParams', () => {
  it('uses true 4-stroke V6 firing fundamental (3 × RPM / 60)', () => {
    const params = computeV6AudioParams(
      { rpm: 11_500, throttle: 100, speed: 300, brake: 0, gear: 7, active: true },
      0
    );
    expect(params.firingHz).toBeCloseTo(575, 4);
  });

  it('opens saturation and bark formant sharply under full throttle vs lift-off', () => {
    const lift = computeV6AudioParams(
      { rpm: 11_500, throttle: 0, speed: 280, brake: 0, gear: 7, active: true },
      0.5
    );
    const full = computeV6AudioParams(
      { rpm: 11_500, throttle: 100, speed: 280, brake: 0, gear: 7, active: true },
      0.5
    );
    expect(full.shaperDrive).toBeGreaterThan(lift.shaperDrive);
    expect(full.barkGain).toBeGreaterThan(lift.barkGain);
    expect(full.barkHz).toBeGreaterThan(lift.barkHz);
    expect(full.screamGain).toBeGreaterThan(lift.screamGain);
    expect(full.intakeNoiseGain).toBeGreaterThan(lift.intakeNoiseGain);
  });

  it('models smooth first-order turbo spool lag and safely clamps invalid inputs', () => {
    const step1 = computeV6AudioParams(
      { rpm: 11_500, throttle: 104, speed: 310, brake: NaN, gear: 8, active: true, dtSec: 0.05 },
      0
    );
    const step2 = computeV6AudioParams(
      { rpm: 11_500, throttle: 100, speed: 310, brake: 0, gear: 8, active: true, dtSec: 0.05 },
      step1.nextBoost
    );
    expect(step1.throttleRatio).toBe(1);
    expect(step1.brakeActive).toBe(false);
    expect(step1.nextBoost).toBeGreaterThan(0);
    expect(step1.nextBoost).toBeLessThan(1);
    expect(step2.nextBoost).toBeGreaterThan(step1.nextBoost);

    const zeroRpm = computeV6AudioParams(
      { rpm: 0, throttle: 0, speed: 200, brake: 0, gear: 4, active: true },
      0
    );
    expect(zeroRpm.rpm).toBeGreaterThan(3_600);
    expect(Number.isFinite(zeroRpm.firingHz)).toBe(true);
  });
});

describe('computeGearboxWhineHz', () => {
  it('scales monotonically with road speed and responds to gear ratio', () => {
    const slow = computeGearboxWhineHz(80, 3);
    const fast = computeGearboxWhineHz(300, 8);
    expect(fast).toBeGreaterThan(slow);
    expect(computeGearboxWhineHz(200, 4)).toBeGreaterThan(computeGearboxWhineHz(200, 8));
  });
});

describe('v6WorkletSource', () => {
  it('is syntactically valid JavaScript and registers the expected processor name', () => {
    expect(() => new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', V6_WORKLET_SOURCE)).not.toThrow();
    expect(V6_WORKLET_SOURCE).toContain(`registerProcessor('${V6_WORKLET_PROCESSOR_NAME}'`);
  });
});
