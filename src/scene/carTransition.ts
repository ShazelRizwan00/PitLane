export type TransitionPhase = 'idle' | 'exiting' | 'holding' | 'entering';

/** Duration of Act I — launch squat & high-speed forward exit into mist. */
export const EXIT_DURATION = 0.52;
/** Minimum duration of Act II — vault blackout / era ignition beat. */
export const MIN_HOLD_DURATION = 0.18;
/** Duration of Act III — braking glide-in + suspension dive & damped rebound. */
export const ENTER_DURATION = 1.05;
/** Seconds into `'entering'` when the incoming car locks onto its mark (fires shockwaves + scan). */
export const IMPACT_TIME = 0.6;

export const REST_BRAKE_HEAT = 2.4;
export const REST_REAR_FLARE = 6.0;

export type CathedralLevels = [number, number, number, number, number, number, number];

export interface TransitionFrame {
  active: boolean;
  phase: TransitionPhase;
  carZ: number;
  carY: number;
  carPitch: number;
  carYaw: number;
  shadowOpacity: number;
  lightScale: number;
  beamScale: number;
  cathedralLevels: CathedralLevels;
  ringSpinSpeed: number;
  ringPulse: number;
  brakeHeat: number;
  rearFlare: number;
  windBurst: number;
  camAzimuthOffset: number;
  camPolarOffset: number;
  camZoomOffset: number;
}

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoothstep = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
const easeInCubic = (t: number): number => {
  const c = clamp01(t);
  return c * c * c;
};
const easeOutQuint = (t: number): number => {
  const c = clamp01(t);
  return 1 - (1 - c) ** 5;
};

export function createIdleTransitionFrame(): TransitionFrame {
  return {
    active: false,
    phase: 'idle',
    carZ: 0,
    carY: 0,
    carPitch: 0,
    carYaw: 0,
    shadowOpacity: 1,
    lightScale: 1,
    beamScale: 1,
    cathedralLevels: [1, 1, 1, 1, 1, 1, 1],
    ringSpinSpeed: 0,
    ringPulse: 1,
    brakeHeat: REST_BRAKE_HEAT,
    rearFlare: REST_REAR_FLARE,
    windBurst: 0,
    camAzimuthOffset: 0,
    camPolarOffset: 0,
    camZoomOffset: 0,
  };
}

function resetToIdle(out: TransitionFrame): void {
  out.active = false;
  out.phase = 'idle';
  out.carZ = 0;
  out.carY = 0;
  out.carPitch = 0;
  out.carYaw = 0;
  out.shadowOpacity = 1;
  out.lightScale = 1;
  out.beamScale = 1;
  for (let i = 0; i < 7; i += 1) {
    out.cathedralLevels[i] = 1;
  }
  out.ringSpinSpeed = 0;
  out.ringPulse = 1;
  out.brakeHeat = REST_BRAKE_HEAT;
  out.rearFlare = REST_REAR_FLARE;
  out.windBurst = 0;
  out.camAzimuthOffset = 0;
  out.camPolarOffset = 0;
  out.camZoomOffset = 0;
}

/**
 * Pure, allocation-free evaluator for the "Pit-Lane Launch & Braking Arrival"
 * 3-act choreography. Mutates `out` in place inside `useFrame` so switching cars
 * creates zero GC pressure and zero React re-renders.
 */
export function evaluateTransitionFrame(
  phase: TransitionPhase,
  elapsed: number,
  out: TransitionFrame
): { done: boolean; impactCrossed: boolean } {
  const t = Math.max(0, elapsed);

  if (phase === 'idle') {
    resetToIdle(out);
    return { done: true, impactCrossed: false };
  }

  if (phase === 'exiting') {
    const u = clamp01(t / EXIT_DURATION);
    const done = t >= EXIT_DURATION;

    out.active = true;
    out.phase = 'exiting';

    // Anticipation launch squat (0.00–0.12s) → cubic ease-in launch forward (0.12–0.52s)
    if (t <= 0.12) {
      const sq = smoothstep(t / 0.12);
      out.carZ = lerp(0, 0.35, sq);
      out.carPitch = lerp(0, -0.016, sq);
      out.carY = lerp(0, -0.012, sq);
    } else {
      const driveU = clamp01((t - 0.12) / (EXIT_DURATION - 0.12));
      out.carZ = lerp(0.35, 15.5, easeInCubic(driveU));
      out.carPitch = lerp(-0.016, -0.006, smoothstep(driveU));
      out.carY = lerp(-0.012, 0, smoothstep(driveU));
    }
    out.carYaw = 0;

    // Ground shadow fades smoothly over the first 0.24s as the car leaves the dais
    out.shadowOpacity = 1 - smoothstep(t / 0.24);

    // Spotlights & volumetric shafts dip into dramatic twilight blackout
    const lightU = smoothstep(u);
    out.lightScale = lerp(1, 0.22, lightU);
    out.beamScale = lerp(1, 0.25, lightU);

    // 7 overhead cathedral ribs cascade OFF front-to-back (i = 6 → 0)
    for (let i = 0; i < 7; i += 1) {
      const order = 6 - i;
      const start = order * 0.055;
      const local = smoothstep((t - start) / 0.16);
      out.cathedralLevels[i] = lerp(1, 0.12, local);
    }

    // Dais compass rings unlock and spin up; subtle pulse builds
    out.ringSpinSpeed = lerp(0, 2.4, smoothstep(u));
    out.ringPulse = lerp(1, 1.48, Math.sin(u * Math.PI * 0.5));

    // Rear rain light flares brightly during launch; brakes stay neutral
    out.rearFlare = lerp(REST_REAR_FLARE, 14.0, Math.sin(clamp01(t / 0.34) * Math.PI));
    out.brakeHeat = REST_BRAKE_HEAT;

    // Slipstream wake burst swells as the car rockets past the camera
    out.windBurst = Math.sin(u * Math.PI * 0.65) * 0.95;

    // Subtle recoil pull-back + drop toward low apex angle
    out.camAzimuthOffset = lerp(0, 0.15, smoothstep(u));
    out.camPolarOffset = lerp(0, -0.055, smoothstep(u));
    out.camZoomOffset = lerp(0, 0.1, smoothstep(u));

    return { done, impactCrossed: false };
  }

  if (phase === 'holding') {
    const pulse = 0.5 + 0.5 * Math.sin(t * 9.0);
    const igniteU = clamp01(t / MIN_HOLD_DURATION);

    out.active = true;
    out.phase = 'holding';
    out.carZ = -14.5;
    out.carY = 0;
    out.carPitch = 0.012;
    out.carYaw = 0;
    out.shadowOpacity = 0;
    out.lightScale = 0.22;
    out.beamScale = 0.25;

    // Vault ignition beat: rear ribs begin to flicker awake ahead of the incoming car
    for (let i = 0; i < 7; i += 1) {
      const start = i * 0.032;
      const local = smoothstep((t - start) / 0.12);
      out.cathedralLevels[i] = lerp(0.12, i <= 2 ? 0.85 : 0.22, local * igniteU);
    }

    out.ringSpinSpeed = 2.4;
    out.ringPulse = 1.48 + pulse * 0.32;
    out.brakeHeat = 6.2;
    out.rearFlare = REST_REAR_FLARE;
    out.windBurst = 0.28 + pulse * 0.12;

    // Smoothly swing across the low hero arc while waiting for target GLB if cold
    const swingU = smoothstep(igniteU);
    out.camAzimuthOffset = lerp(0.15, -0.1, swingU);
    out.camPolarOffset = -0.055;
    out.camZoomOffset = 0.1;

    return { done: t >= MIN_HOLD_DURATION, impactCrossed: false };
  }

  // phase === 'entering'
  if (t >= ENTER_DURATION) {
    resetToIdle(out);
    return { done: true, impactCrossed: true };
  }

  const impactCrossed = t >= IMPACT_TIME;
  const glideU = clamp01(t / IMPACT_TIME);
  const settleU = clamp01((t - IMPACT_TIME) / (ENTER_DURATION - IMPACT_TIME));
  const fullU = clamp01(t / ENTER_DURATION);

  out.active = true;
  out.phase = 'entering';

  // Braking glide-in from rear haze (z: -14.5 → 0 with quintic ease-out deceleration)
  if (!impactCrossed) {
    out.carZ = lerp(-14.5, 0, easeOutQuint(glideU));
    // Strong braking nose-dive builds as the car scrubs speed onto the dais
    const diveBuild = smoothstep(clamp01((t - 0.18) / (IMPACT_TIME - 0.18)));
    out.carPitch = lerp(0.008, 0.022, diveBuild);
    out.carY = lerp(0, -0.012, diveBuild);
  } else {
    out.carZ = 0;
    // Damped harmonic suspension rebound returning smoothly to 0
    const decay = Math.exp(-8.0 * settleU);
    const wave = Math.cos(settleU * Math.PI * 2.15);
    const fadeTail = 1 - smoothstep(clamp01((settleU - 0.72) / 0.28));
    out.carPitch = 0.022 * decay * wave * fadeTail;
    out.carY = -0.012 * decay * Math.cos(settleU * Math.PI * 1.4) * fadeTail;
  }
  out.carYaw = 0;

  // ContactShadow fades smoothly in once car enters the dais envelope (|carZ| < 3.0)
  out.shadowOpacity = smoothstep((3.0 - Math.abs(out.carZ)) / 3.0);

  // Spotlights & volumetric shafts swell heroically on arrival then settle to 1.0
  if (!impactCrossed) {
    const swell = smoothstep(glideU);
    out.lightScale = lerp(0.22, 1.38, swell);
    out.beamScale = lerp(0.25, 1.5, swell);
  } else {
    const relax = smoothstep(settleU);
    out.lightScale = lerp(1.38, 1.0, relax);
    out.beamScale = lerp(1.5, 1.0, relax);
  }

  // 7 cathedral ribs cascade ON back-to-front (i = 0 → 6) with a 1.45 ignition peak
  for (let i = 0; i < 7; i += 1) {
    const start = i * 0.06;
    const rise = smoothstep((t - start) / 0.2);
    const fall = smoothstep((t - (start + 0.22)) / 0.34);
    const peaked = lerp(0.22, 1.45, rise);
    out.cathedralLevels[i] = lerp(peaked, 1.0, fall);
  }

  // Compass rings brake smoothly to a stop after impact
  out.ringSpinSpeed = lerp(2.4, 0, easeOutQuint(fullU));
  out.ringPulse = !impactCrossed
    ? lerp(1.5, 1.82, smoothstep(glideU))
    : lerp(1.82, 1.0, smoothstep(settleU));

  // Brake discs glow molten HDR during hard deceleration, then cool down cleanly
  if (!impactCrossed) {
    out.brakeHeat = lerp(6.2, 8.8, smoothstep(clamp01(t / (IMPACT_TIME * 0.75))));
  } else {
    out.brakeHeat = lerp(8.8, REST_BRAKE_HEAT, smoothstep(settleU));
  }
  out.rearFlare = REST_REAR_FLARE;

  // Aerodynamic arrival wake peaks mid-glide and dissipates completely by settle
  if (!impactCrossed) {
    out.windBurst = lerp(0.32, 1.0, Math.sin(glideU * Math.PI * 0.72));
  } else {
    out.windBurst = lerp(0.75, 0, smoothstep(settleU));
  }

  // Smoothly sweep camera back into the composed 3/4 hero frame
  const camRelax = easeOutQuint(fullU);
  out.camAzimuthOffset = lerp(-0.1, 0, camRelax);
  out.camPolarOffset = lerp(-0.055, 0, camRelax);
  out.camZoomOffset = lerp(0.1, 0, camRelax);

  return { done: false, impactCrossed };
}
