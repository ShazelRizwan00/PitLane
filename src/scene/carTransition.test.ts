import { describe, expect, it } from 'vitest';
import {
  ENTER_DURATION,
  EXIT_DURATION,
  IMPACT_TIME,
  MIN_HOLD_DURATION,
  REST_BRAKE_HEAT,
  REST_REAR_FLARE,
  createIdleTransitionFrame,
  evaluateTransitionFrame,
} from './carTransition';

describe('carTransition choreography', () => {
  it('returns exact resting values when idle', () => {
    const frame = createIdleTransitionFrame();
    frame.carZ = 9;
    frame.lightScale = 0.2;
    const result = evaluateTransitionFrame('idle', 0.4, frame);

    expect(result).toEqual({ done: true, impactCrossed: false });
    expect(frame.active).toBe(false);
    expect(frame.phase).toBe('idle');
    expect(frame.carZ).toBe(0);
    expect(frame.carY).toBe(0);
    expect(frame.carPitch).toBe(0);
    expect(frame.shadowOpacity).toBe(1);
    expect(frame.lightScale).toBe(1);
    expect(frame.beamScale).toBe(1);
    expect(frame.cathedralLevels).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(frame.ringSpinSpeed).toBe(0);
    expect(frame.ringPulse).toBe(1);
    expect(frame.brakeHeat).toBe(REST_BRAKE_HEAT);
    expect(frame.rearFlare).toBe(REST_REAR_FLARE);
    expect(frame.windBurst).toBe(0);
    expect(frame.camAzimuthOffset).toBe(0);
    expect(frame.camPolarOffset).toBe(0);
    expect(frame.camZoomOffset).toBe(0);
  });

  it('launches forward, dims lights, and cascades cathedral ribs front-to-back while exiting', () => {
    const frame = createIdleTransitionFrame();
    const mid = evaluateTransitionFrame('exiting', EXIT_DURATION * 0.42, frame);
    expect(mid.done).toBe(false);
    expect(frame.active).toBe(true);
    expect(frame.carZ).toBeGreaterThan(0.5);
    expect(frame.rearFlare).toBeGreaterThan(REST_REAR_FLARE);
    // Front rib (6) starts dimming before rear rib (0)
    expect(frame.cathedralLevels[6]).toBeLessThan(frame.cathedralLevels[0]);

    const end = evaluateTransitionFrame('exiting', EXIT_DURATION, frame);
    expect(end.done).toBe(true);
    expect(end.impactCrossed).toBe(false);
    expect(frame.carZ).toBeGreaterThanOrEqual(14);
    expect(frame.lightScale).toBeLessThanOrEqual(0.25);
    expect(frame.shadowOpacity).toBe(0);
  });

  it('keeps outgoing car off-screen and compass rings spinning while holding', () => {
    const frame = createIdleTransitionFrame();
    const early = evaluateTransitionFrame('holding', 0.05, frame);
    expect(early.done).toBe(false);
    expect(frame.carZ).toBeLessThanOrEqual(-14);
    expect(frame.shadowOpacity).toBe(0);
    expect(frame.ringSpinSpeed).toBeGreaterThan(1);

    const ready = evaluateTransitionFrame('holding', MIN_HOLD_DURATION, frame);
    expect(ready.done).toBe(true);
    expect(frame.carZ).toBeLessThanOrEqual(-14);
  });

  it('glides in with glowing brakes, nose-dive pitch, impact trigger, and exact rest settle', () => {
    const frame = createIdleTransitionFrame();

    const preImpact = evaluateTransitionFrame('entering', IMPACT_TIME * 0.85, frame);
    expect(preImpact.done).toBe(false);
    expect(preImpact.impactCrossed).toBe(false);
    expect(frame.carZ).toBeLessThan(0);
    expect(frame.brakeHeat).toBeGreaterThan(7);
    expect(frame.carPitch).toBeGreaterThan(0.01);
    expect(frame.lightScale).toBeGreaterThan(1);

    const atImpact = evaluateTransitionFrame('entering', IMPACT_TIME, frame);
    expect(atImpact.done).toBe(false);
    expect(atImpact.impactCrossed).toBe(true);
    expect(frame.carZ).toBe(0);
    expect(frame.shadowOpacity).toBeCloseTo(1, 3);

    // Damped rebound crosses negative or settles cleanly back toward zero
    evaluateTransitionFrame('entering', IMPACT_TIME + 0.22, frame);
    expect(Math.abs(frame.carPitch)).toBeLessThan(0.022);

    const end = evaluateTransitionFrame('entering', ENTER_DURATION, frame);
    expect(end.done).toBe(true);
    expect(end.impactCrossed).toBe(true);
    expect(frame.active).toBe(false);
    expect(frame.phase).toBe('idle');
    expect(frame.carZ).toBe(0);
    expect(frame.carY).toBe(0);
    expect(frame.carPitch).toBe(0);
    expect(frame.lightScale).toBe(1);
    expect(frame.beamScale).toBe(1);
    expect(frame.brakeHeat).toBe(REST_BRAKE_HEAT);
    expect(frame.windBurst).toBe(0);
    expect(frame.camAzimuthOffset).toBe(0);
    expect(frame.camPolarOffset).toBe(0);
    expect(frame.camZoomOffset).toBe(0);
  });
});
