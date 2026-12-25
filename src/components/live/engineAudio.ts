/**
 * Physical-modeling Web Audio API 2026 1.6L V6 Turbo-Hybrid F1 engine synthesizer.
 *
 * Uses a 48 kHz sample-by-sample AudioWorkletProcessor modeled after FOM onboard
 * T-cam audio (720° 4-stroke 6-cylinder firing physics, ECU overrun cylinder cuts,
 * Inconel exhaust collector waveguide, straight-cut gearbox whine, turbo spool +
 * lift-off flutter, MGU-K electric whine, and broadcast mic limiting). Falls back
 * gracefully to a multi-oscillator node graph when AudioWorklet is unavailable.
 *
 * Strictly opt-in: never constructs or resumes an AudioContext until the user
 * explicitly toggles Engine Audio ON. Zero external audio assets required.
 */
import { V6_WORKLET_PROCESSOR_NAME, V6_WORKLET_SOURCE } from './v6WorkletSource';

export interface EngineAudioFrame {
  rpm: number;
  throttle: number;
  speed: number;
  brake: number;
  gear: number;
  active: boolean;
  dtSec?: number;
}

export type ShiftEvent = 'upshift' | 'downshift' | 'none';

export interface V6AudioParams {
  rpm: number;
  firingHz: number;
  rpmNorm: number;
  throttleRatio: number;
  brakeActive: boolean;
  shaperDrive: number;
  bodyHz: number;
  bodyGain: number;
  barkHz: number;
  barkGain: number;
  screamHz: number;
  screamGain: number;
  turboHz: number;
  turboGain: number;
  mgukHz: number;
  mgukGain: number;
  intakeNoiseGain: number;
  windNoiseGain: number;
  masterLevel: number;
  nextBoost: number;
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function detectShiftEvent(prevGear: number, nextGear: number): ShiftEvent {
  if (!Number.isFinite(prevGear) || !Number.isFinite(nextGear)) return 'none';
  if (prevGear <= 0 || nextGear <= 0 || prevGear === nextGear) return 'none';
  return nextGear > prevGear ? 'upshift' : 'downshift';
}

/** Straight-cut sequential gearbox mesh frequency tied to road speed and gear ratio. */
export function computeGearboxWhineHz(speedKmh: number, gear: number): number {
  const safeSpeed = clamp(speedKmh, 0, 420);
  const safeGear = clamp(gear, 1, 8);
  const gearMeshScale = 1 + (8 - safeGear) * 0.045;
  return (340 + safeSpeed * 5.8) * gearMeshScale;
}

/**
 * Pure acoustic parameter computation for unit-testable 2026 V6 turbo-hybrid physics.
 * True 4-stroke V6 firing fundamental: f0 = (RPM / 60) * 3 Hz.
 */
export function computeV6AudioParams(frame: EngineAudioFrame, prevBoost: number): V6AudioParams {
  const safeSpeed = clamp(frame.speed, 0, 420);
  const safeThrottle = clamp(frame.throttle, 0, 100);
  const safeBrake = clamp(frame.brake, 0, 100);
  const rawRpm = Number.isFinite(frame.rpm) && frame.rpm > 0 ? frame.rpm : 3_800 + safeSpeed * 28;
  const rpm = clamp(rawRpm, 3_600, 13_800);

  const firingHz = (rpm / 60) * 3;
  const rpmNorm = clamp((rpm - 4_000) / 8_800, 0, 1);
  const throttleRatio = safeThrottle / 100;
  const brakeActive = safeBrake > 0;
  const dtSec = clamp(frame.dtSec ?? 1 / 60, 0.001, 0.25);

  // First-order turbocharger spool lag (~280ms build, ~160ms dump on lift-off).
  const targetBoost = throttleRatio * (0.28 + 0.72 * rpmNorm);
  const safePrevBoost = clamp(prevBoost, 0, 1);
  const tau = targetBoost > safePrevBoost ? 0.28 : 0.16;
  const alpha = 1 - Math.exp(-dtSec / tau);
  const nextBoost = clamp(safePrevBoost + (targetBoost - safePrevBoost) * alpha, 0, 1);

  const speedNorm = clamp(safeSpeed / 350, 0, 1);

  return {
    rpm,
    firingHz,
    rpmNorm,
    throttleRatio,
    brakeActive,
    shaperDrive: 1.2 + throttleRatio * 4.8 + rpmNorm * 1.4,
    bodyHz: 270 + rpmNorm * 170,
    bodyGain: 0.42 + throttleRatio * 0.25,
    barkHz: 820 + throttleRatio * 680 + rpmNorm * 320,
    barkGain: 0.18 + throttleRatio * 0.72,
    screamHz: 2_150 + rpmNorm * 1_650,
    screamGain: 0.06 + throttleRatio * rpmNorm * 0.58,
    turboHz: 3_100 + nextBoost * 4_400,
    turboGain: 0.008 + nextBoost * 0.036,
    mgukHz: 1_050 + speedNorm * 1_950,
    mgukGain: throttleRatio > 0.2 || brakeActive ? 0.012 + speedNorm * 0.024 : 0.004,
    intakeNoiseGain: 0.015 + throttleRatio * 0.095 * (0.4 + 0.6 * rpmNorm),
    windNoiseGain: clamp((safeSpeed - 140) / 200, 0, 1) * 0.045,
    masterLevel: 0.055 + throttleRatio * 0.145 + (brakeActive ? 0.025 : 0),
    nextBoost,
  };
}

function createExhaustWave(ctx: AudioContext): PeriodicWave {
  const amps = [0, 1.0, 0.78, 0.62, 0.44, 0.34, 0.26, 0.18, 0.12, 0.08, 0.05];
  const real = new Float32Array(amps.length);
  const imag = new Float32Array(amps.length);
  for (let i = 1; i < amps.length; i += 1) {
    real[i] = amps[i]! * 0.28 * (i % 2 === 0 ? 1 : -1);
    imag[i] = amps[i]!;
  }
  return ctx.createPeriodicWave(real, imag, { disableNormalization: false });
}

function createAsymmetricClipCurve(samples = 1024): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i += 1) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = x >= 0 ? Math.tanh(x * 1.35) : Math.tanh(x * 0.95) * 0.9;
  }
  return curve;
}

export class EngineAudioSynth {
  private ctx: AudioContext | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private masterGain: GainNode | null = null;

  // Fallback node-graph handles (used only if AudioWorklet is unavailable)
  private fallbackOscA: OscillatorNode | null = null;
  private fallbackOscB: OscillatorNode | null = null;
  private fallbackDrive: GainNode | null = null;
  private fallbackBark: BiquadFilterNode | null = null;
  private fallbackMode = false;

  private enabled = false;
  private boost = 0;
  private prevGear = 0;
  private lastTimeMs = 0;

  enable(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return false;
        const ctx = new AudioCtx();
        this.ctx = ctx;

        const masterGain = ctx.createGain();
        masterGain.gain.value = 0.72;
        masterGain.connect(ctx.destination);
        this.masterGain = masterGain;

        void this.initAudioGraph(ctx, masterGain);
      } else if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(0.72, this.ctx.currentTime, 0.04);
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.enabled = true;
      this.lastTimeMs = performance.now();
      return true;
    } catch {
      this.enabled = false;
      return false;
    }
  }

  private async initAudioGraph(ctx: AudioContext, masterGain: GainNode): Promise<void> {
    // Broadcast T-cam EQ + dynamics chain
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 65;

    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 1_150;
    presence.Q.value = 1.1;
    presence.gain.value = 3.0;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 8_500;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 10;
    compressor.ratio.value = 4.5;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.1;

    hp.connect(presence);
    presence.connect(lp);
    lp.connect(compressor);
    compressor.connect(masterGain);

    if (typeof AudioWorkletNode !== 'undefined' && ctx.audioWorklet) {
      let blobUrl: string | null = null;
      try {
        const blob = new Blob([V6_WORKLET_SOURCE], { type: 'application/javascript' });
        blobUrl = URL.createObjectURL(blob);
        await ctx.audioWorklet.addModule(blobUrl);
        if (this.ctx !== ctx) return;
        const node = new AudioWorkletNode(ctx, V6_WORKLET_PROCESSOR_NAME, {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        node.connect(hp);
        this.workletNode = node;
        return;
      } catch {
        // Fall through cleanly to oscillator fallback below
      } finally {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
      }
    }

    // Fallback path if AudioWorklet is blocked or unsupported
    if (this.ctx !== ctx) return;
    this.setupFallbackGraph(ctx, hp);
  }

  private setupFallbackGraph(ctx: AudioContext, dest: AudioNode): void {
    const wave = createExhaustWave(ctx);
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    oscA.setPeriodicWave(wave);
    oscB.setPeriodicWave(wave);

    const drive = ctx.createGain();
    drive.gain.value = 1.6;
    const shaper = ctx.createWaveShaper();
    shaper.curve = createAsymmetricClipCurve(1024);
    shaper.oversample = '2x';

    const bark = ctx.createBiquadFilter();
    bark.type = 'bandpass';
    bark.frequency.value = 980;
    bark.Q.value = 1.8;

    oscA.connect(drive);
    oscB.connect(drive);
    drive.connect(shaper);
    shaper.connect(bark);
    bark.connect(dest);

    oscA.start();
    oscB.start();

    this.fallbackOscA = oscA;
    this.fallbackOscB = oscB;
    this.fallbackDrive = drive;
    this.fallbackBark = bark;
    this.fallbackMode = true;
  }

  disable(): void {
    this.enabled = false;
    this.prevGear = 0;
    this.boost = 0;
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.workletNode) {
      const act = this.workletNode.parameters.get('active');
      act?.setTargetAtTime(0, ctx.currentTime, 0.035);
    }
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.045);
    }
  }

  update(frame: EngineAudioFrame): void {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const nowMs = performance.now();
    const dtSec = frame.dtSec ?? (this.lastTimeMs > 0 ? (nowMs - this.lastTimeMs) / 1000 : 1 / 60);
    this.lastTimeMs = nowMs;

    const p = computeV6AudioParams({ ...frame, dtSec }, this.boost);
    this.boost = p.nextBoost;

    if (this.workletNode) {
      const params = this.workletNode.parameters;
      if (!frame.active) {
        params.get('active')?.setTargetAtTime(0, now, 0.04);
        this.prevGear = 0;
        return;
      }

      params.get('rpm')?.setTargetAtTime(p.rpm, now, 0.018);
      params.get('throttle')?.setTargetAtTime(p.throttleRatio, now, 0.014);
      params.get('brake')?.setTargetAtTime(clamp(frame.brake / 100, 0, 1), now, 0.016);
      params.get('speed')?.setTargetAtTime(clamp(frame.speed, 0, 400), now, 0.025);
      params.get('gear')?.setValueAtTime(clamp(frame.gear, 0, 8), now);
      params.get('active')?.setTargetAtTime(1, now, 0.025);

      const shift = detectShiftEvent(this.prevGear, frame.gear);
      if (shift === 'upshift') {
        const sc = params.get('shiftCut');
        if (sc) {
          sc.cancelScheduledValues(now);
          sc.setValueAtTime(1.0, now);
          sc.setValueAtTime(1.0, now + 0.032);
          sc.exponentialRampToValueAtTime(0.001, now + 0.078);
        }
      } else if (shift === 'downshift') {
        const bl = params.get('blip');
        if (bl) {
          bl.cancelScheduledValues(now);
          bl.setValueAtTime(1.0, now);
          bl.setValueAtTime(0.95, now + 0.05);
          bl.exponentialRampToValueAtTime(0.001, now + 0.105);
        }
      }
      this.prevGear = frame.gear;
      return;
    }

    if (this.fallbackMode && this.fallbackOscA && this.fallbackOscB && this.fallbackDrive && this.fallbackBark) {
      if (!frame.active) {
        this.masterGain?.gain.setTargetAtTime(0, now, 0.05);
        this.prevGear = 0;
        return;
      }
      this.masterGain?.gain.setTargetAtTime(p.masterLevel * 0.8, now, 0.035);
      this.fallbackOscA.frequency.setTargetAtTime(p.firingHz * 1.0035, now, 0.022);
      this.fallbackOscB.frequency.setTargetAtTime(p.firingHz * 0.9965, now, 0.022);
      this.fallbackDrive.gain.setTargetAtTime(p.shaperDrive, now, 0.028);
      this.fallbackBark.frequency.setTargetAtTime(p.barkHz, now, 0.028);
      this.prevGear = frame.gear;
    }
  }

  get mode(): 'worklet' | 'fallback' | 'idle' {
    if (this.workletNode) return 'worklet';
    if (this.fallbackMode) return 'fallback';
    return 'idle';
  }

  dispose(): void {
    this.enabled = false;
    this.prevGear = 0;
    this.boost = 0;
    try {
      this.workletNode?.disconnect();
      this.fallbackOscA?.stop();
      this.fallbackOscB?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors on already-closed contexts.
    }
    this.ctx = null;
    this.workletNode = null;
    this.masterGain = null;
    this.fallbackOscA = null;
    this.fallbackOscB = null;
    this.fallbackDrive = null;
    this.fallbackBark = null;
    this.fallbackMode = false;
  }
}
