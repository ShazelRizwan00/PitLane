/**
 * Inline 48 kHz physical-modeling AudioWorkletProcessor for a 2026 1.6L V6
 * Turbo-Hybrid Formula 1 power unit, modeled after FOM T-cam onboard audio.
 *
 * Loaded via Blob URL so Vite dev and production bundles work with zero extra
 * static asset configuration or external audio files.
 */
export const V6_WORKLET_PROCESSOR_NAME = 'pitlane-f1-v6-processor';

export const V6_WORKLET_SOURCE = /* js */ `
function clamp(v, lo, hi) {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

class PitlaneF1V6Processor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 4200, minValue: 2500, maxValue: 15000, automationRate: 'k-rate' },
      { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'brake', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'speed', defaultValue: 0, minValue: 0, maxValue: 400, automationRate: 'k-rate' },
      { name: 'gear', defaultValue: 1, minValue: 0, maxValue: 8, automationRate: 'k-rate' },
      { name: 'active', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'shiftCut', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'blip', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  constructor() {
    super();
    this.sr = sampleRate || 48000;

    // Smoothed telemetry state (prevents any zipper artifacts)
    this.sRpm = 4200;
    this.sThrottle = 0;
    this.sBrake = 0;
    this.sSpeed = 0;
    this.sActive = 0;
    this.sBoost = 0;
    this.prevBoost = 0;
    this.prevRawThrottle = 0;

    // True 720-degree 4-stroke 6-cylinder crankshaft & runner tolerances
    this.crankPhase = 0;
    this.cylOffsets = [
      0.0 / 6 - 0.004,
      1.0 / 6 + 0.003,
      2.0 / 6 - 0.002,
      3.0 / 6 + 0.004,
      4.0 / 6 - 0.003,
      5.0 / 6 + 0.002,
    ];
    this.cylGains = [1.0, 0.96, 1.03, 0.97, 1.02, 0.95];
    this.cylEnv = new Float32Array(6); // age in seconds since ignition, -1 if idle
    this.cylAmp = new Float32Array(6);
    this.cylWidth = new Float32Array(6);
    for (let i = 0; i < 6; i += 1) {
      this.cylEnv[i] = -1;
      this.cylAmp[i] = 1;
      this.cylWidth[i] = 1;
    }

    // Continuous firing-order reinforcement bed (phase)
    this.tonalPhase = 0;
    this.subPhase = 0;

    // Physical Inconel exhaust collector feedback delay waveguide (~5.3 ms buffer)
    this.pipeBuf = new Float32Array(256);
    this.pipeIdx = 0;
    this.pipeLp = 0;

    // State-variable bandpass filters (airbox bark + upper metallic scream)
    this.barkLp = 0;
    this.barkBp = 0;
    this.screamLp = 0;
    this.screamBp = 0;

    // Straight-cut sequential gearbox whine phases
    this.gearPhase1 = 0;
    this.gearPhase2 = 0;

    // Turbo spool + lift-off flutter + MGU-K electric whine
    this.turboPhase = 0;
    this.turboNoiseLp = 0;
    this.turboNoiseBp = 0;
    this.flutterPhase = 0;
    this.flutterAmt = 0;
    this.mgukPhase = 0;

    // Exhaust overrun crackle / pop generator
    this.popEnv = 0;
    this.popCooldown = 0;
    this.popLp = 0;

    // Onboard wind rush & broadcast T-cam microphone rolloff
    this.windHpPrev = 0;
    this.windHpOut = 0;
    this.micLp = 0;

    // Fast deterministic PRNG (xorshift32) for zero-allocation stochastic combustion jitter
    this.rng = 0x1a2b3c4d;
  }

  rand() {
    let x = this.rng;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rng = x >>> 0;
    return this.rng / 4294967296;
  }

  randSigned() {
    return this.rand() * 2 - 1;
  }

  process(_inputs, outputs, parameters) {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const ch0 = out[0];
    const ch1 = out.length > 1 ? out[1] : null;
    const len = ch0.length;
    const sr = this.sr;
    const invSr = 1 / sr;

    const pRpm = clamp(parameters.rpm[0], 2500, 15000);
    const pThrottle = clamp(parameters.throttle[0], 0, 1);
    const pBrake = clamp(parameters.brake[0], 0, 1);
    const pSpeed = clamp(parameters.speed[0], 0, 400);
    const pGear = clamp(parameters.gear[0], 0, 8);
    const pActive = clamp(parameters.active[0], 0, 1);
    const pShiftCut = clamp(parameters.shiftCut[0], 0, 1);
    const pBlip = clamp(parameters.blip[0], 0, 1);

    // One-pole smoothing coefficients
    const kRpm = 1 - Math.exp(-invSr / 0.018);
    const kThr = 1 - Math.exp(-invSr / 0.014);
    const kBrk = 1 - Math.exp(-invSr / 0.015);
    const kSpd = 1 - Math.exp(-invSr / 0.025);
    const kAct = 1 - Math.exp(-invSr / 0.032);

    // Detect sharp throttle lift-off for exhaust overrun crackle seeding
    const liftDrop = this.prevRawThrottle - pThrottle;
    this.prevRawThrottle = pThrottle;
    if (liftDrop > 0.25 && this.sRpm > 7200) {
      this.flutterAmt = Math.min(1, this.flutterAmt + liftDrop * 1.4);
      this.popEnv = Math.max(this.popEnv, 0.85);
    }

    const gearMeshScale = 1 + (8 - clamp(pGear, 1, 8)) * 0.045;
    const twoPi = 6.283185307179586;

    for (let i = 0; i < len; i += 1) {
      this.sRpm += (pRpm - this.sRpm) * kRpm;
      this.sThrottle += (pThrottle - this.sThrottle) * kThr;
      this.sBrake += (pBrake - this.sBrake) * kBrk;
      this.sSpeed += (pSpeed - this.sSpeed) * kSpd;
      this.sActive += (pActive - this.sActive) * kAct;

      if (this.sActive < 0.0005 && pActive < 0.0005) {
        ch0[i] = 0;
        if (ch1) ch1[i] = 0;
        continue;
      }

      const effLoad = clamp(this.sThrottle + pBlip * 0.72, 0, 1);
      const rpmNorm = clamp((this.sRpm - 4000) / 8800, 0, 1);
      const speedNorm = clamp(this.sSpeed / 350, 0, 1);

      // Turbo boost lag (260 ms build, 150 ms dump)
      const targetBoost = effLoad * (0.25 + 0.75 * rpmNorm);
      const kBoost = 1 - Math.exp(-invSr / (targetBoost > this.sBoost ? 0.26 : 0.15));
      this.prevBoost = this.sBoost;
      this.sBoost += (targetBoost - this.sBoost) * kBoost;
      const boostSlope = (this.sBoost - this.prevBoost) * sr;
      if (boostSlope < -1.1) {
        this.flutterAmt = Math.min(1, this.flutterAmt + 0.0022);
      } else {
        this.flutterAmt *= 0.99992;
      }

      // 1. Advance 720-degree 4-stroke crankshaft
      const prevCrank = this.crankPhase;
      this.crankPhase += (this.sRpm / 120) * invSr;
      if (this.crankPhase >= 1) this.crankPhase -= 1;

      const ecuOverrunCut = effLoad < 0.08 && this.sRpm > 5200;

      for (let c = 0; c < 6; c += 1) {
        const off = this.cylOffsets[c];
        const wrappedOff = off < 0 ? off + 1 : off >= 1 ? off - 1 : off;
        const crossed =
          prevCrank <= this.crankPhase
            ? wrappedOff >= prevCrank && wrappedOff < this.crankPhase
            : wrappedOff >= prevCrank || wrappedOff < this.crankPhase;

        if (crossed) {
          this.cylEnv[c] = 0;
          let amp = this.cylGains[c] * (0.95 + this.rand() * 0.1);
          // Authentic F1 ECU cylinder-cut map on off-throttle overrun braking
          if (ecuOverrunCut && (c === 1 || c === 3 || c === 5)) {
            amp *= 0.22;
          }
          // Upshift ignition-retard thump instead of dead silence
          if (pShiftCut > 0.05) {
            amp *= 0.36 + 0.22 * (1 - pShiftCut);
          }
          this.cylAmp[c] = amp;
          this.cylWidth[c] = 0.985 + this.rand() * 0.03;
        }
      }

      // Sum 6-cylinder exhaust valve pressure pulses
      const cycleDur = 120 / Math.max(2500, this.sRpm);
      const decayRate = (1450 + effLoad * 420 + rpmNorm * 680);
      const attackRate = 6200 + effLoad * 5200;
      const ringFreq = 320 + effLoad * 440 + rpmNorm * 380;

      let comb = 0;
      for (let c = 0; c < 6; c += 1) {
        const t = this.cylEnv[c];
        if (t < 0) continue;
        const ts = t / this.cylWidth[c];
        const env = (1 - Math.exp(-attackRate * ts)) * Math.exp(-decayRate * ts);
        const pulse = env * (0.64 + 0.36 * Math.cos(twoPi * ringFreq * ts));
        comb += pulse * this.cylAmp[c];
        const nextT = t + invSr;
        this.cylEnv[c] = nextT > cycleDur * 0.95 ? -1 : nextT;
      }

      // Normalize & add low-mid firing-order foundation (prevents thin/reedy pulse tone)
      const firingHz = (this.sRpm / 60) * 3;
      this.tonalPhase += firingHz * invSr;
      if (this.tonalPhase >= 1) this.tonalPhase -= 1;
      this.subPhase += firingHz * 0.5 * invSr;
      if (this.subPhase >= 1) this.subPhase -= 1;

      const tonalBed =
        Math.sin(twoPi * this.tonalPhase + comb * 0.35) * (0.28 + 0.22 * effLoad) +
        Math.sin(twoPi * this.subPhase) * (0.24 + (ecuOverrunCut ? 0.22 : 0.08));

      // Exhaust overrun crackle / pop bursts during heavy braking, downshifts, or lift-off
      if (this.popCooldown > 0) this.popCooldown -= invSr;
      if (
        (ecuOverrunCut || this.sBrake > 0.2 || pBlip > 0.25) &&
        this.sRpm > 5400 &&
        this.popCooldown <= 0 &&
        this.rand() < (0.00018 + (pBlip > 0.2 ? 0.0011 : 0) + (ecuOverrunCut ? 0.00035 : 0))
      ) {
        this.popEnv = 0.65 + this.rand() * 0.45;
        this.popCooldown = 0.028 + this.rand() * 0.055;
      }
      let popSig = 0;
      if (this.popEnv > 0.001) {
        const pn = this.randSigned();
        this.popLp += (pn - this.popLp) * 0.24;
        popSig = this.popLp * this.popEnv * 1.45;
        this.popEnv *= 0.9968;
      }

      // Upshift ignition-retard thump
      const shiftThump = pShiftCut > 0.05 ? Math.sin(twoPi * this.subPhase) * pShiftCut * 0.32 : 0;

      const rawComb = comb * 0.85 + tonalBed + popSig + shiftThump;

      // 2. Physical Inconel exhaust collector feedback delay waveguide (~2.2–2.65 ms)
      const pipeDelay = clamp(Math.round(sr * (0.00265 - 0.00045 * rpmNorm)), 40, 200);
      const readIdx = (this.pipeIdx - pipeDelay + 256) & 255;
      const yDel = this.pipeBuf[readIdx];
      this.pipeLp += (yDel - this.pipeLp) * (0.42 + effLoad * 0.22);
      const fb = 0.44 + effLoad * 0.14;
      let pipeOut = rawComb + fb * this.pipeLp;
      if (!Number.isFinite(pipeOut)) pipeOut = 0;
      this.pipeBuf[this.pipeIdx] = clamp(pipeOut, -3.5, 3.5);
      this.pipeIdx = (this.pipeIdx + 1) & 255;

      // 3. Asymmetric exhaust & carbon-airbox saturation
      const drive = 1.4 + effLoad * 3.8 + rpmNorm * 1.2;
      const xd = pipeOut * drive * 0.45;
      const sat = xd >= 0 ? Math.tanh(xd * 1.3) : Math.tanh(xd * 0.92) * 0.92;

      // Dual state-variable bandpass formants: airbox bark + upper metallic scream
      const barkFreq = clamp(720 + effLoad * 880 + rpmNorm * 340, 250, sr * 0.32);
      const fBark = Math.min(0.85, 2 * Math.sin((Math.PI * barkFreq) / sr));
      const qBark = 0.54; // ~Q 1.85
      const barkHp = sat - this.barkLp - qBark * this.barkBp;
      this.barkBp += fBark * barkHp;
      this.barkLp += fBark * this.barkBp;

      const screamFreq = clamp(2100 + rpmNorm * 1650, 800, sr * 0.36);
      const fScream = Math.min(0.9, 2 * Math.sin((Math.PI * screamFreq) / sr));
      const qScream = 0.44; // ~Q 2.25
      const screamHp = sat - this.screamLp - qScream * this.screamBp;
      this.screamBp += fScream * screamHp;
      this.screamLp += fScream * this.screamBp;

      const engBody =
        sat * (0.48 + 0.22 * effLoad) +
        this.barkBp * (0.28 + 0.85 * effLoad) +
        this.screamBp * (0.1 + 0.72 * effLoad * rpmNorm);

      // 4. Straight-cut sequential gearbox transmission whine (tracks wheel speed!)
      const gearHz = (340 + this.sSpeed * 5.8) * gearMeshScale;
      this.gearPhase1 += gearHz * invSr;
      if (this.gearPhase1 >= 1) this.gearPhase1 -= 1;
      this.gearPhase2 += gearHz * 2.0 * invSr;
      if (this.gearPhase2 >= 1) this.gearPhase2 -= 1;
      const gearLoad = 0.35 + 0.65 * Math.max(effLoad, this.sBrake * 0.92);
      const gearWhine =
        (Math.sin(twoPi * this.gearPhase1) * 0.7 +
          Math.sin(twoPi * this.gearPhase2) * 0.25) *
        (0.016 + speedNorm * 0.052) *
        gearLoad *
        (this.sSpeed > 15 ? 1 : this.sSpeed / 15);

      // 5. Turbocharger spool whistle + lift-off wastegate flutter
      const turboHz = clamp(3000 + this.sBoost * 4600, 1200, sr * 0.38);
      this.turboPhase += turboHz * invSr;
      if (this.turboPhase >= 1) this.turboPhase -= 1;
      this.flutterPhase += 18 * invSr;
      if (this.flutterPhase >= 1) this.flutterPhase -= 1;
      const flutterMod = 1 - this.flutterAmt * 0.42 * (0.5 + 0.5 * Math.sin(twoPi * this.flutterPhase));

      const tNoise = this.randSigned();
      const fTurbo = Math.min(0.92, 2 * Math.sin((Math.PI * turboHz) / sr));
      const tHp = tNoise - this.turboNoiseLp - 0.14 * this.turboNoiseBp;
      this.turboNoiseBp += fTurbo * tHp;
      this.turboNoiseLp += fTurbo * this.turboNoiseBp;

      const turboSig =
        (this.turboNoiseBp * 0.55 + Math.sin(twoPi * this.turboPhase) * 0.22) *
        (0.01 + this.sBoost * 0.058) *
        flutterMod;

      // 6. 2026 MGU-K electric inverter whine (deploy on throttle, regen on brake)
      const mgukHz = 950 + speedNorm * 1850;
      this.mgukPhase += mgukHz * invSr;
      if (this.mgukPhase >= 1) this.mgukPhase -= 1;
      const mgukAmp =
        this.sThrottle > 0.25
          ? 0.014 + speedNorm * 0.028
          : this.sBrake > 0.12
            ? 0.012 + speedNorm * 0.02
            : 0.003;
      const mgukSig = Math.sin(twoPi * this.mgukPhase) * mgukAmp;

      // 7. Onboard T-cam wind rush (> 140 km/h)
      const wNoise = this.randSigned();
      const hpOut = 0.88 * (this.windHpOut + wNoise - this.windHpPrev);
      this.windHpPrev = wNoise;
      this.windHpOut = hpOut;
      const windGain = clamp((this.sSpeed - 140) / 200, 0, 1) * 0.052;
      const windSig = hpOut * windGain;

      // Combine all layers + upshift cut ducking
      const cutAtten = 1 - pShiftCut * 0.62;
      const rawMix =
        engBody * 0.42 * cutAtten + gearWhine + turboSig + mgukSig + windSig;

      // Broadcast T-cam microphone ceiling (~7.8 kHz one-pole lowpass) + soft limiter
      this.micLp += (rawMix - this.micLp) * 0.56;
      const level = (0.24 + effLoad * 0.34 + this.sBrake * 0.08) * this.sActive;
      const finalSample = Math.tanh(this.micLp * level * 1.35);

      ch0[i] = finalSample;
      if (ch1) ch1[i] = finalSample;
    }

    return true;
  }
}

registerProcessor('${V6_WORKLET_PROCESSOR_NAME}', PitlaneF1V6Processor);
`;
