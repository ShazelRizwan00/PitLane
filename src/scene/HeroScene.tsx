import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import { useMotionValueEvent, type MotionValue } from 'motion/react';
import * as THREE from 'three';
import { CarCallouts, type CalloutDatum } from '@/components/hero/CarCallouts';
import { GlbCar, SceneErrorBoundary, preloadCar, type CarFxMode, type PreparedCar } from './carAsset';
import { createCarShaderUniforms, type CarShaderUniforms } from './carShaderFx';
import {
  MIN_HOLD_DURATION,
  REST_BRAKE_HEAT,
  REST_REAR_FLARE,
  createIdleTransitionFrame,
  evaluateTransitionFrame,
  type TransitionFrame,
  type TransitionPhase,
} from './carTransition';
import {
  AtmosphereMotes,
  BrutalistMonolithWall,
  CathedralTunnelArches,
  RunwayLightChannels,
} from './CathedralArchitecture';
import { F1Car } from './F1Car';
import { LaserScanPlane } from './LaserScanPlane';
import { WindTunnelEffect } from './WindTunnelEffect';
import { DEFAULT_LIVERY, type LiverySpec } from './livery';
import {
  CAR_ROSTER,
  DEFAULT_CAR_ID,
  SHOWROOM_CAR_IDS,
  carPathFor,
  resolveCarLod,
  type CarId,
  type CarModelState,
} from './modelMode';
import {
  FPS_WINDOW_MS,
  parseQualityOverride,
  PROMOTE_WINDOW_MS,
  promoteTier,
  resolveQualityTier,
  sampleFps,
  shouldPromote,
  tierSettings,
  useQualityPreference,
  type QualityTier,
  type StageStats,
  type TierSettings,
} from './quality';
import { ReflectiveFloor } from './ReflectiveFloor';
import { ScenePost } from './ScenePost';
import { StudioEnvironment } from './StudioEnvironment';
import { VelocityEffects } from './VelocityEffects';
import { VolumetricBeams, type BeamSpec } from './VolumetricBeams';

export type HeroCameraPreset =
  | 'scroll'
  | 'reel'
  | 'establishing'
  | 'nose'
  | 'cockpit'
  | 'rear'
  | 'overhead';

interface Keyframe {
  position: [number, number, number];
  target: [number, number, number];
}

const HOME_POSE: Keyframe = { position: [4.8, 1.92, 9.2], target: [-0.45, 0.52, 0.15] };
const WIDE_POSE: Keyframe = { position: [7.6, 3.3, 15.6], target: [-0.45, 0.52, 0.15] };

const PATH: Keyframe[] = [
  { position: [4.8, 1.92, 9.2], target: [-0.45, 0.52, 0.15] },
  { position: [5.4, 2.05, 9.6], target: [0.25, 0.52, 1.35] },
  { position: [8.1, 2.35, 3.2], target: [0, 0.58, 0.2] },
  { position: [6.8, 2.55, -8.2], target: [0, 0.68, -1.1] },
  { position: [6.0, 2.6, 10.2], target: [-0.45, 0.55, 0] },
];

const PRESET_POSES: Record<Exclude<HeroCameraPreset, 'scroll' | 'reel'>, Keyframe> = {
  establishing: { position: [4.8, 1.92, 9.2], target: [-0.45, 0.52, 0.15] },
  nose: { position: [2.9, 1.12, 6.4], target: [0.0, 0.42, 1.75] },
  cockpit: { position: [5.0, 2.08, 2.8], target: [0.0, 0.72, 0.2] },
  rear: { position: [-5.2, 1.85, -7.4], target: [0.0, 0.62, -1.15] },
  overhead: { position: [0.25, 8.2, 1.6], target: [0, 0.4, 0] },
};

const smoothstep = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const easeOutCubic = (t: number): number => 1 - (1 - clamp01(t)) ** 3;

function samplePath(progress: number, outPosition: THREE.Vector3, outTarget: THREE.Vector3): void {
  const clamped = Math.min(0.9999, Math.max(0, progress));
  const scaled = clamped * (PATH.length - 1);
  const index = Math.floor(scaled);
  const local = smoothstep(scaled - index);
  const from = PATH[index] ?? HOME_POSE;
  const to = PATH[index + 1] ?? PATH[PATH.length - 1] ?? HOME_POSE;

  outPosition.set(
    from.position[0] + (to.position[0] - from.position[0]) * local,
    from.position[1] + (to.position[1] - from.position[1]) * local,
    from.position[2] + (to.position[2] - from.position[2]) * local
  );
  outTarget.set(
    from.target[0] + (to.target[0] - from.target[0]) * local,
    from.target[1] + (to.target[1] - from.target[1]) * local,
    from.target[2] + (to.target[2] - from.target[2]) * local
  );
}

const WHITE_COLOR = new THREE.Color('#ffffff');

const SCRATCH = {
  aim: new THREE.Vector3(),
  offset: new THREE.Vector3(),
  next: new THREE.Vector3(),
  spherical: new THREE.Spherical(),
  targetColor: new THREE.Color(),
};

const TURNTABLE_DELAY = 9;
const TURNTABLE_RUN_MS = 14_000;
const SETTLE_EPSILON = 0.004;

interface PhaseClock {
  phase: TransitionPhase;
  elapsed: number;
  impactFired: boolean;
}

interface RigProps {
  progress: MotionValue<number>;
  settings: TierSettings;
  reducedMotion: boolean;
  intro: boolean;
  cameraPreset: HeroCameraPreset;
  velocityMode: boolean;
  transitionRef: RefObject<TransitionFrame>;
}

function Rig({
  progress,
  settings,
  reducedMotion,
  intro,
  cameraPreset,
  velocityMode,
  transitionRef,
}: RigProps) {
  const { camera, gl, invalidate } = useThree();
  const scrollRef = useRef(0);
  const dragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const orbit = useRef({ azimuth: 0.3, polar: 0.06, zoom: 1 });
  const orbitTarget = useRef({ azimuth: 0.3, polar: 0.06, zoom: 1 });
  const positionRef = useRef(new THREE.Vector3(...HOME_POSE.position));
  const targetRef = useRef(new THREE.Vector3(...HOME_POSE.target));
  const desiredPosition = useRef(new THREE.Vector3());
  const desiredTarget = useRef(new THREE.Vector3());
  const reveal = useRef(reducedMotion || intro ? 1 : 0);
  const armed = useRef(intro);
  const turntable = useRef(0);
  const turntableOn = useRef(false);
  const idleTimer = useRef<number | null>(null);
  const runTimer = useRef<number | null>(null);
  const counter = useRef({ frames: 0, windowStart: 0, windowFrames: 0, fps: 0 });
  const stats = useRef<StageStats>({
    tier: settings.tier,
    fps: 0,
    settled: false,
    frames: 0,
    dpr: 1,
  });

  useEffect(() => {
    if (intro) {
      armed.current = true;
      invalidate();
    }
  }, [intro, invalidate]);

  useEffect(() => {
    if (cameraPreset !== 'scroll' && cameraPreset !== 'reel') {
      orbitTarget.current = { azimuth: 0.14, polar: 0.04, zoom: 1 };
    }
    invalidate();
  }, [cameraPreset, invalidate]);

  const armTurntable = useCallback(() => {
    if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
    if (runTimer.current !== null) window.clearTimeout(runTimer.current);
    turntableOn.current = false;
    if (!settings.turntable || reducedMotion) return;
    idleTimer.current = window.setTimeout(() => {
      turntableOn.current = true;
      invalidate();
      runTimer.current = window.setTimeout(() => {
        turntableOn.current = false;
        invalidate();
      }, TURNTABLE_RUN_MS);
    }, TURNTABLE_DELAY * 1000);
  }, [settings.turntable, reducedMotion, invalidate]);

  useEffect(() => {
    armTurntable();
    return () => {
      if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
      if (runTimer.current !== null) window.clearTimeout(runTimer.current);
    };
  }, [armTurntable]);

  useMotionValueEvent(progress, 'change', (value) => {
    scrollRef.current = typeof value === 'number' ? value : 0;
    armTurntable();
    invalidate();
  });

  useEffect(() => {
    if (reducedMotion) {
      reveal.current = 1;
      invalidate();
    }
  }, [reducedMotion, invalidate]);

  useEffect(() => {
    const element = gl.domElement;

    const onPointerDown = (event: PointerEvent) => {
      dragging.current = true;
      lastPointer.current = { x: event.clientX, y: event.clientY };
      element.setPointerCapture(event.pointerId);
      armTurntable();
      invalidate();
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!dragging.current) return;
      const dx = event.clientX - lastPointer.current.x;
      const dy = event.clientY - lastPointer.current.y;
      lastPointer.current = { x: event.clientX, y: event.clientY };
      orbitTarget.current.azimuth = THREE.MathUtils.clamp(
        orbitTarget.current.azimuth - dx * 0.006,
        -1.65,
        1.65
      );
      orbitTarget.current.polar = THREE.MathUtils.clamp(
        orbitTarget.current.polar + dy * 0.004,
        -0.24,
        0.52
      );
      armTurntable();
      invalidate();
    };

    const onPointerUp = (event: PointerEvent) => {
      dragging.current = false;
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
      armTurntable();
      invalidate();
    };

    const onWheel = (event: WheelEvent) => {
      orbitTarget.current.zoom = THREE.MathUtils.clamp(
        orbitTarget.current.zoom + event.deltaY * 0.0006,
        0.74,
        1.45
      );
      armTurntable();
      invalidate();
    };

    const onKey = () => armTurntable();

    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('pointermove', onPointerMove);
    element.addEventListener('pointerup', onPointerUp);
    element.addEventListener('pointercancel', onPointerUp);
    element.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKey, { passive: true });

    return () => {
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('pointermove', onPointerMove);
      element.removeEventListener('pointerup', onPointerUp);
      element.removeEventListener('pointercancel', onPointerUp);
      element.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
    };
  }, [gl, armTurntable, invalidate]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.25);
    const damping = 1 - Math.exp(-dt * 3.4);
    const now = performance.now();
    const t = state.clock.elapsedTime;
    const tFrame = transitionRef.current;

    if (reducedMotion) {
      scrollRef.current = 0;
      orbitTarget.current = { azimuth: 0.3, polar: 0.06, zoom: 1 };
      reveal.current = 1;
    } else if (armed.current && reveal.current < 1) {
      reveal.current = clamp01(reveal.current + dt / 1.5);
    }

    if (cameraPreset === 'reel' && !reducedMotion) {
      // Director's Cut Cinema Reel: hypnotic slow multi-angle commercial passes
      const sweepAngle = t * 0.22;
      const radius = 8.4 + Math.sin(t * 0.14) * 1.4;
      const elev = 1.65 + Math.sin(t * 0.19) * 0.78;
      desiredPosition.current.set(
        Math.sin(sweepAngle) * radius,
        Math.max(0.85, elev),
        Math.cos(sweepAngle) * radius
      );
      desiredTarget.current.set(
        Math.sin(t * 0.11) * 0.35,
        0.52 + Math.sin(t * 0.16) * 0.12,
        Math.cos(t * 0.13) * 0.45
      );
    } else if (cameraPreset === 'scroll') {
      samplePath(scrollRef.current, desiredPosition.current, desiredTarget.current);
    } else {
      const pose = PRESET_POSES[cameraPreset === 'reel' ? 'establishing' : cameraPreset];
      desiredPosition.current.set(...pose.position);
      desiredTarget.current.set(...pose.target);
    }

    const eased = smoothstep(reveal.current);
    desiredPosition.current.set(
      WIDE_POSE.position[0] + (desiredPosition.current.x - WIDE_POSE.position[0]) * eased,
      WIDE_POSE.position[1] + (desiredPosition.current.y - WIDE_POSE.position[1]) * eased,
      WIDE_POSE.position[2] + (desiredPosition.current.z - WIDE_POSE.position[2]) * eased
    );
    desiredTarget.current.set(
      WIDE_POSE.target[0] + (desiredTarget.current.x - WIDE_POSE.target[0]) * eased,
      WIDE_POSE.target[1] + (desiredTarget.current.y - WIDE_POSE.target[1]) * eased,
      WIDE_POSE.target[2] + (desiredTarget.current.z - WIDE_POSE.target[2]) * eased
    );

    positionRef.current.lerp(desiredPosition.current, damping);
    targetRef.current.lerp(desiredTarget.current, damping);

    const orbitState = orbit.current;
    const orbitGoal = orbitTarget.current;
    orbitState.azimuth += (orbitGoal.azimuth - orbitState.azimuth) * damping;
    orbitState.polar += (orbitGoal.polar - orbitState.polar) * damping;
    orbitState.zoom += (orbitGoal.zoom - orbitState.zoom) * damping;

    if (turntableOn.current && !dragging.current && !tFrame.active && cameraPreset !== 'reel') {
      turntable.current += dt * 0.055;
    }

    const aspect = state.size.width / Math.max(1, state.size.height);
    const portrait = aspect < 1;
    const framingBoost = portrait ? Math.min(2.4, (1 / aspect) ** 0.8) : 1;
    const aim = SCRATCH.aim.copy(targetRef.current);
    if (portrait) aim.x *= 0.3;

    const azOffset = reducedMotion ? 0 : tFrame.camAzimuthOffset;
    const polOffset = reducedMotion ? 0 : tFrame.camPolarOffset;
    const zoomOffset = reducedMotion ? 0 : tFrame.camZoomOffset;

    const offset = SCRATCH.offset.subVectors(positionRef.current, targetRef.current);
    const spherical = SCRATCH.spherical.setFromVector3(offset);
    if (cameraPreset !== 'reel') {
      spherical.theta += (orbitState.azimuth + turntable.current + azOffset) * (portrait ? 0.45 : 1);
      spherical.phi = THREE.MathUtils.clamp(spherical.phi - (orbitState.polar + polOffset), 0.14, 1.5);
    }
    spherical.radius *= (orbitState.zoom + zoomOffset) * framingBoost;

    SCRATCH.next.setFromSpherical(spherical).add(aim);

    // Subtle high-speed micro-buffeting vibration when Velocity 330 is active
    if (velocityMode && !reducedMotion) {
      SCRATCH.next.x += Math.sin(t * 47.0) * 0.012;
      SCRATCH.next.y += Math.cos(t * 53.0) * 0.009;
    }

    camera.position.lerp(SCRATCH.next, tFrame.active ? Math.min(1, damping * 1.65) : damping);
    camera.lookAt(aim);

    // Dynamic cinema FOV widening during Velocity 330 mode (34° → 39.5°)
    if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera) {
      const persp = camera as THREE.PerspectiveCamera;
      const targetFov = velocityMode && !reducedMotion ? 39.5 : 34;
      if (Math.abs(persp.fov - targetFov) > 0.02) {
        persp.fov += (targetFov - persp.fov) * (1 - Math.exp(-dt * 3.8));
        persp.updateProjectionMatrix();
      }
    }

    const orbitSettled =
      Math.abs(orbitGoal.azimuth - orbitState.azimuth) < 0.001 &&
      Math.abs(orbitGoal.polar - orbitState.polar) < 0.001 &&
      Math.abs(orbitGoal.zoom - orbitState.zoom) < 0.001;

    const camSettled = camera.position.distanceTo(SCRATCH.next) < 0.02;

    const settled =
      reveal.current >= 1 &&
      !tFrame.active &&
      cameraPreset !== 'reel' &&
      positionRef.current.distanceTo(desiredPosition.current) < SETTLE_EPSILON &&
      orbitSettled &&
      camSettled &&
      !turntableOn.current;

    const sample = counter.current;
    sample.frames += 1;
    sample.windowFrames += 1;
    if (sample.windowStart === 0) sample.windowStart = now;
    if (now - sample.windowStart >= 500) {
      sample.fps = sampleFps(sample.windowFrames, now - sample.windowStart);
      sample.windowStart = now;
      sample.windowFrames = 0;
    }

    const stage = stats.current;
    stage.tier = settings.tier;
    stage.fps = Math.round(sample.fps);
    stage.settled = settled;
    stage.frames = sample.frames;
    stage.dpr = Math.round(state.gl.getPixelRatio() * 100) / 100;
    window.__PITLANE_STATS__ = stage;

    (window as unknown as { __PITLANE_CAM__?: unknown }).__PITLANE_CAM__ = {
      p: Math.round(scrollRef.current * 1000) / 1000,
      cam: camera.position.toArray().map((value) => Math.round(value * 10) / 10),
      goal: desiredPosition.current.toArray().map((value) => Math.round(value * 10) / 10),
      turntable: turntableOn.current,
    };
    (window as unknown as { __PITLANE_RENDER__?: unknown }).__PITLANE_RENDER__ = {
      calls: state.gl.info.render.calls,
      triangles: state.gl.info.render.triangles,
      programs: state.gl.info.programs?.length ?? 0,
    };

    if (!settled && reducedMotion) invalidate();
  });

  return null;
}

/* -------------------------------------------------------------------------- */
/* Hollow Perimeter Launch Dais & Architectural Era Monolith                  */
/* -------------------------------------------------------------------------- */

function TurntableTicks({
  count = 48,
  radius = 3.42,
  color,
  transitionRef,
}: {
  count?: number;
  radius?: number;
  color: string;
  transitionRef: RefObject<TransitionFrame>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      const major = i % 6 === 0;
      dummy.position.set(Math.cos(angle) * radius, 0.004, Math.sin(angle) * radius);
      dummy.rotation.set(-Math.PI / 2, 0, -angle);
      dummy.scale.set(major ? 1.75 : 0.9, major ? 1.35 : 0.85, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [count, radius]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.2);
    if (matRef.current) {
      SCRATCH.targetColor.set(color);
      const diff =
        Math.abs(matRef.current.color.r - SCRATCH.targetColor.r) +
        Math.abs(matRef.current.color.g - SCRATCH.targetColor.g) +
        Math.abs(matRef.current.color.b - SCRATCH.targetColor.b);
      if (diff > 0.005) {
        matRef.current.color.lerp(SCRATCH.targetColor, 1 - Math.exp(-dt * 4.5));
      }
    }

    const spin = transitionRef.current.ringSpinSpeed;
    if (groupRef.current && spin > 0.001) {
      groupRef.current.rotation.y -= dt * spin * 0.45;
    }
  });

  return (
    <group ref={groupRef}>
      <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
        <planeGeometry args={[0.13, 0.015]} />
        <meshBasicMaterial ref={matRef} color={color} transparent opacity={0.55} side={THREE.DoubleSide} />
      </instancedMesh>
    </group>
  );
}

/** Giant translucent architectural era monolith ('21' / '23' / '26') — 1 draw call. */
function EraBackdropGlyph({ glyph, accentColor }: { glyph: string; accentColor: string }) {
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const meshRef = useRef<THREE.Mesh>(null);
  const revealRef = useRef(0.2);

  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const grad = ctx.createLinearGradient(0, 40, 0, 490);
      grad.addColorStop(0.0, 'rgba(255,255,255,0.24)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.10)');
      grad.addColorStop(0.88, 'rgba(255,255,255,0.015)');
      grad.addColorStop(1.0, 'rgba(255,255,255,0)');

      ctx.font = '900 440px "Archivo Variable", "Arial Black", Impact, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = grad;
      ctx.fillText(glyph, canvas.width / 2, canvas.height / 2 + 12);

      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.strokeText(glyph, canvas.width / 2, canvas.height / 2 + 12);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, [glyph]);

  useEffect(() => {
    revealRef.current = 0;
    return () => texture?.dispose();
  }, [texture]);

  useFrame((_, delta) => {
    const mat = matRef.current;
    if (!mat) return;
    const dt = Math.min(delta, 0.2);

    if (revealRef.current < 1) {
      revealRef.current = Math.min(1, revealRef.current + dt * 1.8);
      const e = easeOutCubic(revealRef.current);
      mat.opacity = 0.72 * e;
      if (meshRef.current) {
        meshRef.current.position.y = 2.0 + e * 0.55;
      }
    }

    SCRATCH.targetColor.set(accentColor).lerp(WHITE_COLOR, 0.42);
    const diff =
      Math.abs(mat.color.r - SCRATCH.targetColor.r) +
      Math.abs(mat.color.g - SCRATCH.targetColor.g) +
      Math.abs(mat.color.b - SCRATCH.targetColor.b);
    if (diff > 0.005) {
      mat.color.lerp(SCRATCH.targetColor, 1 - Math.exp(-dt * 4.2));
    }
  });

  if (!texture) return null;

  return (
    <mesh
      ref={meshRef}
      position={[-2.15, 2.55, -8.8]}
      rotation={[0, 0.34, 0]}
      renderOrder={0}
    >
      <planeGeometry args={[10.8, 5.4]} />
      <meshBasicMaterial
        ref={matRef}
        map={texture}
        color={accentColor}
        transparent
        opacity={0.72}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

/** Dual staggered concentric expanding floor shockwave rings triggered on chassis arrival. */
function VaultShockRing({
  triggerKey,
  color,
  delay = 0,
  duration = 0.78,
  maxOpacity = 0.85,
  innerRadius = 2.95,
  outerRadius = 3.12,
  endScale = 2.25,
  y = 0.006,
  reducedMotion,
}: {
  triggerKey: number;
  color: string;
  delay?: number;
  duration?: number;
  maxOpacity?: number;
  innerRadius?: number;
  outerRadius?: number;
  endScale?: number;
  y?: number;
  reducedMotion: boolean;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  const elapsed = useRef(-1);

  useEffect(() => {
    if (triggerKey === 0 || reducedMotion) return;
    elapsed.current = 0;
  }, [triggerKey, reducedMotion]);

  useFrame((_, delta) => {
    if (elapsed.current < 0 || !meshRef.current || !matRef.current) return;
    const dt = Math.min(delta, 0.1);
    elapsed.current += dt;
    if (elapsed.current < delay) {
      matRef.current.opacity = 0;
      return;
    }
    const local = (elapsed.current - delay) / duration;
    if (local >= 1) {
      elapsed.current = -1;
      matRef.current.opacity = 0;
      return;
    }
    const e = easeOutCubic(local);
    const scale = 0.76 + e * (endScale - 0.76);
    meshRef.current.scale.set(scale, scale, 1);
    matRef.current.opacity = (1 - e) * maxOpacity;
  });

  if (reducedMotion) return null;

  return (
    <mesh
      ref={meshRef}
      rotation={[-Math.PI / 2, 0, 0]}
      position={[0, y, 0]}
      renderOrder={3}
    >
      <ringGeometry args={[innerRadius, outerRadius, 96]} />
      <meshBasicMaterial
        ref={matRef}
        color={color}
        transparent
        opacity={0}
        side={THREE.DoubleSide}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </mesh>
  );
}

/**
 * Rain-slicked wet obsidian floor framed by a **hollow** chamfered metallic
 * perimeter dais ring — leaving the center unobstructed so real-time planar
 * reflections of the car's underside, glowing brakes, and bouncing titanium
 * sparks shine straight out of the damp tarmac.
 */
function StageFloor({
  settings,
  planarReflections,
  accent,
  secondary,
  tertiary,
  transitionRef,
}: {
  settings: TierSettings;
  planarReflections: boolean;
  accent: string;
  secondary: string;
  tertiary: string;
  transitionRef: RefObject<TransitionFrame>;
}) {
  const primaryRingRef = useRef<THREE.MeshBasicMaterial>(null);
  const secondaryRingRef = useRef<THREE.MeshBasicMaterial>(null);
  const arcGroupRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.2);
    const damp = 1 - Math.exp(-dt * 4.5);
    const frame = transitionRef.current;
    const isTransitioning = frame.active;
    const pulse = isTransitioning ? frame.ringPulse : 1;

    if (primaryRingRef.current) {
      SCRATCH.targetColor.set(accent).multiplyScalar(1.85 * pulse);
      const diff =
        Math.abs(primaryRingRef.current.color.r - SCRATCH.targetColor.r) +
        Math.abs(primaryRingRef.current.color.g - SCRATCH.targetColor.g) +
        Math.abs(primaryRingRef.current.color.b - SCRATCH.targetColor.b);
      if (isTransitioning || diff > 0.005) {
        primaryRingRef.current.color.lerp(
          SCRATCH.targetColor,
          isTransitioning ? Math.min(1, damp * 2.2) : damp
        );
      }
    }

    if (secondaryRingRef.current) {
      SCRATCH.targetColor.set(secondary).multiplyScalar(1.3 * (1 + (pulse - 1) * 0.6));
      const diff =
        Math.abs(secondaryRingRef.current.color.r - SCRATCH.targetColor.r) +
        Math.abs(secondaryRingRef.current.color.g - SCRATCH.targetColor.g) +
        Math.abs(secondaryRingRef.current.color.b - SCRATCH.targetColor.b);
      if (isTransitioning || diff > 0.005) {
        secondaryRingRef.current.color.lerp(
          SCRATCH.targetColor,
          isTransitioning ? Math.min(1, damp * 2.2) : damp
        );
      }
    }

    if (arcGroupRef.current && frame.ringSpinSpeed > 0.001) {
      arcGroupRef.current.rotation.z += dt * frame.ringSpinSpeed;
    }
  });

  return (
    <group>
      <ReflectiveFloor
        reflective={settings.composer && planarReflections}
        resolution={256}
        radius={30}
        color="#03050c"
        poolColor={tertiary}
      />

      {/* Hollow chamfered metallic perimeter dais bevel ring (never blocks reflections under the car!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0018, 0]}>
        <ringGeometry args={[3.45, 3.85, 96]} />
        <meshStandardMaterial color="#121829" roughness={0.34} metalness={0.88} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0028, 0]}>
        <ringGeometry args={[3.44, 3.49, 96]} />
        <meshStandardMaterial color="#3a4a6e" roughness={0.22} metalness={0.95} />
      </mesh>

      {/* Era-Shifting HDR Precision Calibration Rings */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[3.08, 3.116, 96]} />
        <meshBasicMaterial
          ref={primaryRingRef}
          color={accent}
          transparent
          opacity={0.78}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0035, 0]}>
        <ringGeometry args={[3.24, 3.266, 96]} />
        <meshBasicMaterial
          ref={secondaryRingRef}
          color={secondary}
          transparent
          opacity={0.5}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>

      {/* Four architectural outer compass brackets (spin dynamically during vault switch) */}
      <group ref={arcGroupRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0032, 0]}>
        {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((theta, idx) => (
          <mesh key={idx} rotation={[0, 0, theta + 0.32]}>
            <ringGeometry args={[3.92, 3.96, 28, 1, 0, 0.92]} />
            <meshBasicMaterial
              color={secondary}
              transparent
              opacity={0.34}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>

      <TurntableTicks color={secondary} transitionRef={transitionRef} />
    </group>
  );
}

/**
 * Choreographed Pit-Lane Launch & Braking Arrival wrapper + Velocity 330
 * downforce squat & micro-buffeting + live HDR brake/rear light pulses.
 */
function CarVaultTransition({
  transitionRef,
  carHandlesRef,
  modelKey,
  fxMode,
  velocityMode,
  shadowGroupRef,
  cinemaUniforms,
  eraAccent,
  reducedMotion,
  children,
}: {
  transitionRef: RefObject<TransitionFrame>;
  carHandlesRef: RefObject<PreparedCar['materials'] | null>;
  modelKey: string;
  fxMode: CarFxMode;
  velocityMode: boolean;
  shadowGroupRef: RefObject<THREE.Group | null>;
  cinemaUniforms: CarShaderUniforms;
  eraAccent: string;
  reducedMotion: boolean;
  children: ReactNode;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const squatRef = useRef(0);
  const lastShadowOpacityRef = useRef(-1);
  const lastDiscIntensityRef = useRef(-1);
  const lastHandlesRef = useRef<PreparedCar['materials'] | null>(null);

  useEffect(() => {
    lastShadowOpacityRef.current = -1;
  }, [modelKey]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.08);
    const t = state.clock.elapsedTime;
    const group = groupRef.current;
    const frame = transitionRef.current;

    // Update cinema shader rim sculpting & clock
    cinemaUniforms.uTime.value = t;
    SCRATCH.targetColor.set(eraAccent);
    const rimDiff =
      Math.abs(cinemaUniforms.uRimColor.value.r - SCRATCH.targetColor.r) +
      Math.abs(cinemaUniforms.uRimColor.value.g - SCRATCH.targetColor.g) +
      Math.abs(cinemaUniforms.uRimColor.value.b - SCRATCH.targetColor.b);
    if (rimDiff > 0.004) {
      cinemaUniforms.uRimColor.value.lerp(SCRATCH.targetColor, 1 - Math.exp(-dt * 4.5));
    }
    const targetRim = velocityMode ? 0.62 : 0.42;
    cinemaUniforms.uRimStrength.value +=
      (targetRim - cinemaUniforms.uRimStrength.value) * (1 - Math.exp(-dt * 4.0));

    // Smooth aerodynamic downforce squat when Velocity 330 engages
    const targetSquat = velocityMode && !reducedMotion ? -0.016 : 0;
    squatRef.current += (targetSquat - squatRef.current) * (1 - Math.exp(-dt * 5.0));
    const buffet = velocityMode && !reducedMotion ? Math.sin(t * 48.0) * 0.0022 : 0;

    if (group) {
      group.position.set(0, frame.carY + squatRef.current + buffet, frame.carZ);
      group.rotation.set(frame.carPitch, frame.carYaw, 0);
    }

    // Fade ContactShadows cleanly without hiding the group so frames={1} always bakes on mount
    const shadowGroup = shadowGroupRef.current;
    if (shadowGroup && Math.abs(frame.shadowOpacity - lastShadowOpacityRef.current) > 0.002) {
      lastShadowOpacityRef.current = frame.shadowOpacity;
      shadowGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const mat = mesh.material as THREE.MeshBasicMaterial | undefined;
        if (mat && typeof mat.opacity === 'number') {
          mat.transparent = true;
          mat.opacity = frame.shadowOpacity * 0.72;
        }
      });
    }

    // Drive molten HDR brake rotors & rear rain light pulses
    const handles = carHandlesRef.current;
    if (handles) {
      if (handles !== lastHandlesRef.current) {
        lastHandlesRef.current = handles;
        lastDiscIntensityRef.current = -1;
      }

      const baseDisc =
        fxMode === 'xray' ? 5.6 : fxMode === 'thermal' ? 7.8 : velocityMode ? 4.8 : REST_BRAKE_HEAT;
      const targetDisc = frame.active
        ? fxMode === 'xray'
          ? Math.max(5.6, frame.brakeHeat)
          : frame.brakeHeat
        : baseDisc;
      const idleRear = REST_REAR_FLARE + Math.sin(t * 2.4) * 0.9;
      const targetRear = frame.active ? frame.rearFlare : idleRear;

      if (Math.abs(targetDisc - lastDiscIntensityRef.current) > 0.005) {
        lastDiscIntensityRef.current = targetDisc;
        for (const mat of handles.discs) {
          mat.emissiveIntensity = targetDisc;
        }
      }
      for (const mat of handles.rearLights) {
        mat.emissiveIntensity = targetRear;
      }
    }
  });

  return <group ref={groupRef}>{children}</group>;
}

function Lighting({
  settings,
  modelKey,
  keyColor,
  fillColor,
  rimColor,
  transitionRef,
  reducedMotion,
}: {
  settings: TierSettings;
  modelKey: string;
  keyColor: string;
  fillColor: string;
  rimColor: string;
  transitionRef: RefObject<TransitionFrame>;
  reducedMotion: boolean;
}) {
  const keyLight = useRef<THREE.SpotLight>(null);
  const fillLight = useRef<THREE.SpotLight>(null);
  const rimLight = useRef<THREE.SpotLight>(null);
  const glidingSpot = useRef<THREE.SpotLight>(null);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const light = keyLight.current;
    if (!light) return;
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    invalidate();
  }, [modelKey, settings.shadows, invalidate]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.2);
    const t = state.clock.elapsedTime;
    const damp = 1 - Math.exp(-dt * 4.2);
    const scale = transitionRef.current.active ? transitionRef.current.lightScale : 1;

    const lerpLight = (light: THREE.SpotLight | null, hex: string, baseIntensity: number) => {
      if (!light) return;
      SCRATCH.targetColor.set(hex);
      const diff =
        Math.abs(light.color.r - SCRATCH.targetColor.r) +
        Math.abs(light.color.g - SCRATCH.targetColor.g) +
        Math.abs(light.color.b - SCRATCH.targetColor.b);
      if (diff > 0.005) {
        light.color.lerp(SCRATCH.targetColor, damp);
      }
      light.intensity = baseIntensity * scale;
    };

    lerpLight(keyLight.current, keyColor, 118);
    lerpLight(fillLight.current, fillColor, 72);
    lerpLight(rimLight.current, rimColor, 145);

    // Living Cinema Idle: gentle gliding specular accent scanning along the car's spine
    if (glidingSpot.current && !reducedMotion) {
      glidingSpot.current.position.z = Math.sin(t * 0.28) * 3.5;
      glidingSpot.current.position.x = Math.cos(t * 0.22) * 1.6;
      glidingSpot.current.intensity = 24 * scale;
    }
  });

  return (
    <group>
      <ambientLight intensity={0.28} />
      <hemisphereLight args={['#dce8ff', '#04060e', 0.36]} />

      <spotLight
        ref={keyLight}
        position={[5.5, 6.4, 5]}
        angle={0.5}
        penumbra={0.95}
        intensity={118}
        color={keyColor}
        decay={1.4}
        distance={36}
        castShadow={settings.shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
      />
      <spotLight
        ref={fillLight}
        position={[-6, 3.8, 2.2]}
        angle={0.8}
        penumbra={1}
        intensity={72}
        color={fillColor}
        decay={1.55}
        distance={28}
      />
      <spotLight
        ref={rimLight}
        position={[0.5, 3.4, -6.5]}
        angle={0.62}
        penumbra={1}
        intensity={145}
        color={rimColor}
        decay={1.65}
        distance={30}
      />
      <spotLight
        ref={glidingSpot}
        position={[0.8, 5.2, 0]}
        angle={0.38}
        penumbra={1}
        intensity={24}
        color="#f5f8ff"
        decay={1.5}
        distance={24}
      />
    </group>
  );
}

function SweepLight({
  progress,
  enabled,
  color,
}: {
  progress: MotionValue<number>;
  enabled: boolean;
  color: string;
}) {
  const light = useRef<THREE.SpotLight>(null);
  const value = useRef(0);

  useMotionValueEvent(progress, 'change', (next) => {
    value.current = typeof next === 'number' ? next : 0;
  });

  useFrame((_, delta) => {
    const light3d = light.current;
    if (!light3d || !enabled) return;
    const dt = Math.min(delta, 0.2);
    const target = THREE.MathUtils.lerp(-7.5, 7.5, clamp01(value.current));
    const step = (target - light3d.position.x) * (1 - Math.exp(-dt * 2.6));
    light3d.position.x += step;
    light3d.position.z = 3.2 - value.current * 4.4;
    light3d.intensity = 30 + Math.sin(value.current * Math.PI) * 24;
    SCRATCH.targetColor.set(color);
    light3d.color.lerp(SCRATCH.targetColor, 1 - Math.exp(-dt * 4.0));
  });

  if (!enabled) return null;

  return (
    <spotLight
      ref={light}
      position={[-7.5, 5.4, 3.2]}
      angle={0.3}
      penumbra={1}
      intensity={30}
      color={color}
      decay={1.5}
      distance={30}
    />
  );
}

/**
 * Central frame-locked choreography driver for the 3-act Vault Exchange.
 */
function TransitionDirector({
  phaseClockRef,
  transitionRef,
  pendingCarIdRef,
  loadedPathRef,
  modelMode,
  displayedCarPath,
  onSwapReady,
  onImpact,
  onSettled,
}: {
  phaseClockRef: RefObject<PhaseClock>;
  transitionRef: RefObject<TransitionFrame>;
  pendingCarIdRef: RefObject<CarId | null>;
  loadedPathRef: RefObject<string>;
  modelMode: CarModelState['mode'];
  displayedCarPath: string;
  onSwapReady: (nextCarId: CarId) => void;
  onImpact: () => void;
  onSettled: () => void;
}) {
  const invalidate = useThree((state) => state.invalidate);

  useFrame((_, delta) => {
    const clock = phaseClockRef.current;
    const frame = transitionRef.current;
    (window as unknown as { __PITLANE_TRANSITION__?: unknown }).__PITLANE_TRANSITION__ = {
      phase: clock.phase,
      active: frame.active,
      carZ: Math.round(frame.carZ * 100) / 100,
      lightScale: Math.round(frame.lightScale * 100) / 100,
      brakeHeat: Math.round(frame.brakeHeat * 10) / 10,
    };
    if (clock.phase === 'idle') return;

    const dt = Math.min(delta, 0.1);
    clock.elapsed += dt;

    if (clock.phase === 'exiting') {
      const { done } = evaluateTransitionFrame('exiting', clock.elapsed, frame);
      if (done) {
        const nextId = pendingCarIdRef.current;
        if (nextId) {
          onSwapReady(nextId);
        }
        clock.phase = 'holding';
        clock.elapsed = 0;
        clock.impactFired = false;
        evaluateTransitionFrame('holding', 0, frame);
      }
      invalidate();
      return;
    }

    if (clock.phase === 'holding') {
      evaluateTransitionFrame('holding', clock.elapsed, frame);
      const glbReady = modelMode !== 'glb' || loadedPathRef.current === displayedCarPath;
      if (clock.elapsed >= MIN_HOLD_DURATION && glbReady) {
        clock.phase = 'entering';
        clock.elapsed = 0;
        clock.impactFired = false;
        evaluateTransitionFrame('entering', 0, frame);
      }
      invalidate();
      return;
    }

    // clock.phase === 'entering'
    const { done, impactCrossed } = evaluateTransitionFrame('entering', clock.elapsed, frame);
    if (impactCrossed && !clock.impactFired) {
      clock.impactFired = true;
      onImpact();
    }
    if (done) {
      clock.phase = 'idle';
      clock.elapsed = 0;
      clock.impactFired = false;
      pendingCarIdRef.current = null;
      evaluateTransitionFrame('idle', 0, frame);
      onSettled();
    } else {
      invalidate();
    }
  });

  return null;
}

const GOVERNOR_WARMUP_MS = 6000;
const REFLECTION_FALLBACK_FPS = 26;
const REFLECTION_FALLBACK_STREAK = 3;

function Governor({
  tier,
  planarReflections,
  onTierChange,
  onReflectionFallback,
}: {
  tier: QualityTier;
  planarReflections: boolean;
  onTierChange: (next: QualityTier) => void;
  onReflectionFallback: () => void;
}) {
  const sample = useRef({ frames: 0, startedAt: 0, goodSince: 0, mountedAt: 0, lowStreak: 0 });

  useFrame(() => {
    const now = performance.now();
    const state = sample.current;
    if (state.mountedAt === 0) state.mountedAt = now;
    if (state.startedAt === 0) state.startedAt = now;
    state.frames += 1;

    const elapsed = now - state.startedAt;
    if (elapsed < FPS_WINDOW_MS) return;

    const fps = sampleFps(state.frames, elapsed);
    state.frames = 0;
    state.startedAt = now;

    if (now - state.mountedAt < GOVERNOR_WARMUP_MS) return;

    // Never demote desktop out of the cathedral/composer — only drop the
    // expensive double-render planar floor reflection after 3 sustained slow windows.
    if (planarReflections && fps > 0 && fps < REFLECTION_FALLBACK_FPS) {
      state.lowStreak += 1;
      if (state.lowStreak >= REFLECTION_FALLBACK_STREAK) {
        onReflectionFallback();
      }
      state.goodSince = 0;
      return;
    }
    state.lowStreak = 0;

    if (shouldPromote(tier, fps)) {
      if (state.goodSince === 0) state.goodSince = now;
      else if (now - state.goodSince >= PROMOTE_WINDOW_MS) {
        state.goodSince = 0;
        onTierChange(promoteTier(tier));
      }
    } else {
      state.goodSince = 0;
    }
  });

  return null;
}

/* -------------------------------------------------------------------------- */
/* Scene                                                                      */
/* -------------------------------------------------------------------------- */

export interface HeroSceneProps {
  carId?: CarId;
  livery?: LiverySpec;
  progress: MotionValue<number>;
  active: boolean;
  reducedMotion: boolean;
  model: CarModelState;
  intro: boolean;
  chapter: number;
  callouts: CalloutDatum[];
  cameraPreset?: HeroCameraPreset;
  fxMode?: CarFxMode;
  velocityMode?: boolean;
  aiScan?: boolean;
  scanTrigger?: number;
  hudHidden?: boolean;
  onTransitioningChange?: (busy: boolean) => void;
}

interface SceneContentsProps extends Omit<HeroSceneProps, 'active' | 'model' | 'carId'> {
  carId: CarId;
  settings: TierSettings;
  modelMode: CarModelState['mode'];
  lod: 'desktop' | 'mobile';
  pinned: boolean;
  onTierChange: (next: QualityTier) => void;
}

function SceneContents({
  carId,
  livery,
  progress,
  reducedMotion,
  settings,
  modelMode,
  lod,
  intro,
  chapter,
  callouts,
  cameraPreset = 'scroll',
  fxMode = 'studio',
  velocityMode = false,
  aiScan = false,
  scanTrigger = 0,
  hudHidden = false,
  onTransitioningChange,
  pinned,
  onTierChange,
}: SceneContentsProps & { livery: LiverySpec }) {
  const invalidate = useThree((state) => state.invalidate);
  const setDpr = useThree((state) => state.setDpr);
  const [scrollPhase, setScrollPhase] = useState(0);
  const [planarReflections, setPlanarReflections] = useState(true);
  const handleReflectionFallback = useCallback(() => setPlanarReflections(false), []);

  // Keep renderer pixel ratio synchronized when quality tier changes manually
  useEffect(() => {
    const deviceDpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    setDpr(Math.min(settings.dpr, deviceDpr));
    invalidate();
  }, [settings.dpr, setDpr, invalidate]);

  // Restore planar wet reflections when switching back to a composer tier or pinning quality
  useEffect(() => {
    if (settings.composer) setPlanarReflections(true);
  }, [pinned, settings.tier, settings.composer]);

  // Dual-ID state: displayed car stays mounted during Act I launch, swaps off-screen in Act II
  const [displayedCarId, setDisplayedCarId] = useState<CarId>(carId);
  const [eraCarId, setEraCarId] = useState<CarId>(carId);
  const [shockEpoch, setShockEpoch] = useState(0);
  const [autoScanActive, setAutoScanActive] = useState(false);
  const [autoScanKey, setAutoScanKey] = useState(0);

  const prevCarIdRef = useRef<CarId>(carId);
  const pendingCarIdRef = useRef<CarId | null>(null);
  const loadedPathRef = useRef<string>('');
  const carHandlesRef = useRef<PreparedCar['materials'] | null>(null);
  const shadowGroupRef = useRef<THREE.Group | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const transitionRef = useRef<TransitionFrame>(createIdleTransitionFrame());
  const phaseClockRef = useRef<PhaseClock>({ phase: 'idle', elapsed: 0, impactFired: false });

  const displayedSpec = CAR_ROSTER[displayedCarId];
  const eraSpec = CAR_ROSTER[eraCarId];
  const displayedModelPath = carPathFor(displayedCarId, lod);

  // Shared non-destructive shader FX uniforms (Fresnel rim + laser cut-line burned on bodywork)
  const cinemaUniforms = useMemo(
    () => createCarShaderUniforms(CAR_ROSTER[carId].accent),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Quietly pre-warm the other 2 showroom GLBs on desktop idle (4.5s / 7.5s, inside requestIdleCallback)
  useEffect(() => {
    if (lod !== 'desktop' || !intro || modelMode !== 'glb') return;
    const others = SHOWROOM_CAR_IDS.filter((id) => id !== carId);
    const timers: number[] = [];
    const idleIds: number[] = [];
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    others.forEach((otherId, idx) => {
      const id = window.setTimeout(() => {
        if (typeof w.requestIdleCallback === 'function') {
          idleIds.push(w.requestIdleCallback(() => preloadCar(otherId, 'desktop'), { timeout: 2500 }));
        } else {
          preloadCar(otherId, 'desktop');
        }
      }, 4500 + idx * 3000);
      timers.push(id);
    });
    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      if (typeof w.cancelIdleCallback === 'function') {
        idleIds.forEach((id) => w.cancelIdleCallback!(id));
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lod, intro, modelMode]);

  useEffect(() => {
    return () => {
      if (scanTimerRef.current !== null) window.clearTimeout(scanTimerRef.current);
    };
  }, []);

  // Orchestrate seamless 3-act transition whenever target `carId` changes
  useEffect(() => {
    if (prevCarIdRef.current === carId) return;
    prevCarIdRef.current = carId;

    if (reducedMotion) {
      pendingCarIdRef.current = null;
      phaseClockRef.current = { phase: 'idle', elapsed: 0, impactFired: false };
      evaluateTransitionFrame('idle', 0, transitionRef.current);
      setDisplayedCarId(carId);
      setEraCarId(carId);
      onTransitioningChange?.(false);
      invalidate();
      return;
    }

    preloadCar(carId, lod);
    pendingCarIdRef.current = carId;

    const clock = phaseClockRef.current;
    if (clock.phase === 'idle' || clock.phase === 'entering') {
      clock.phase = 'exiting';
      clock.elapsed = 0;
      clock.impactFired = false;
      evaluateTransitionFrame('exiting', 0, transitionRef.current);
      onTransitioningChange?.(true);
      invalidate();
    } else if (clock.phase === 'holding') {
      setDisplayedCarId(carId);
      setEraCarId(carId);
      invalidate();
    }
  }, [carId, lod, reducedMotion, onTransitioningChange, invalidate]);

  const handleCarPrepared = useCallback((prepared: PreparedCar, path: string) => {
    carHandlesRef.current = prepared.materials;
    loadedPathRef.current = path;
  }, []);

  const handleSwapReady = useCallback((nextCarId: CarId) => {
    setDisplayedCarId(nextCarId);
    setEraCarId(nextCarId);
  }, []);

  const handleImpact = useCallback(() => {
    setShockEpoch((count) => count + 1);
    if (!reducedMotion) {
      setAutoScanActive(true);
      setAutoScanKey((count) => count + 1);
      if (scanTimerRef.current !== null) window.clearTimeout(scanTimerRef.current);
      scanTimerRef.current = window.setTimeout(() => {
        setAutoScanActive(false);
      }, 2400);
    }
  }, [reducedMotion]);

  const handleSettled = useCallback(() => {
    onTransitioningChange?.(false);
    invalidate();
  }, [onTransitioningChange, invalidate]);

  useMotionValueEvent(progress, 'change', (value) => {
    setScrollPhase(typeof value === 'number' ? value : 0);
  });

  useEffect(() => {
    window.__PITLANE_QUALITY__ = settings.tier;
    document.documentElement.dataset.quality = settings.tier;
    (window as unknown as { __PITLANE_CAR__?: string }).__PITLANE_CAR__ = modelMode;
    (window as unknown as { __PITLANE_CAR_ID__?: string }).__PITLANE_CAR_ID__ = displayedCarId;
  }, [settings.tier, modelMode, displayedCarId]);

  const showEffects = !reducedMotion;
  const scrollScanProgress =
    !aiScan && !autoScanActive && chapter === 1 ? clamp01((scrollPhase - 0.14) / 0.24) : undefined;
  const showScan = showEffects && (aiScan || autoScanActive || chapter === 1);

  const heroBeams = useMemo<BeamSpec[]>(
    () => [
      {
        position: [1.6, 4.4, 2.0],
        rotation: [0.16, 0, -0.32],
        topRadius: 0.3,
        bottomRadius: 2.7,
        height: 9.6,
        color: eraSpec.beamColors[0],
        opacity: 0.08,
      },
      {
        position: [-2.4, 4.2, 0.8],
        rotation: [0.06, 0, 0.38],
        topRadius: 0.26,
        bottomRadius: 2.6,
        height: 9.4,
        color: eraSpec.beamColors[1],
        opacity: 0.09,
      },
      {
        position: [0.4, 4.2, -2.6],
        rotation: [-0.24, 0, -0.14],
        topRadius: 0.28,
        bottomRadius: 2.9,
        height: 9.4,
        color: eraSpec.beamColors[2],
        opacity: 0.11,
      },
    ],
    [eraSpec.beamColors]
  );

  return (
    <>
      <color attach="background" args={['#04060e']} />
      <fog attach="fog" args={['#04060e', 13, 30]} />
      <StudioEnvironment resolution={settings.environmentResolution} accentColor={eraSpec.accent} />
      <TransitionDirector
        phaseClockRef={phaseClockRef}
        transitionRef={transitionRef}
        pendingCarIdRef={pendingCarIdRef}
        loadedPathRef={loadedPathRef}
        modelMode={modelMode}
        displayedCarPath={displayedModelPath}
        onSwapReady={handleSwapReady}
        onImpact={handleImpact}
        onSettled={handleSettled}
      />
      <Rig
        progress={progress}
        settings={settings}
        reducedMotion={reducedMotion}
        intro={intro}
        cameraPreset={cameraPreset}
        velocityMode={velocityMode}
        transitionRef={transitionRef}
      />
      <Lighting
        settings={settings}
        modelKey={displayedModelPath}
        keyColor={eraSpec.keyColor}
        fillColor={eraSpec.tertiary}
        rimColor={eraSpec.accent}
        transitionRef={transitionRef}
        reducedMotion={reducedMotion}
      />
      <SweepLight progress={progress} enabled={settings.sweep} color={eraSpec.secondary} />

      {/* Ground-up Rain-Slicked Milton Keynes Wind-Tunnel Cathedral (always mounted — never unloads) */}
      <StageFloor
        settings={settings}
        planarReflections={planarReflections}
        accent={eraSpec.accent}
        secondary={eraSpec.secondary}
        tertiary={eraSpec.tertiary}
        transitionRef={transitionRef}
      />
      <CathedralTunnelArches
        accentColor={eraSpec.accent}
        velocityMode={velocityMode}
        transitionRef={transitionRef}
      />
      <RunwayLightChannels
        accentColor={eraSpec.accent}
        secondaryColor={eraSpec.secondary}
        velocityMode={velocityMode}
      />
      <BrutalistMonolithWall
        accentColor={eraSpec.accent}
        secondaryColor={eraSpec.secondary}
      />
      {showEffects ? (
        <AtmosphereMotes
          accentColor={eraSpec.accent}
          velocityMode={velocityMode}
          transitionRef={transitionRef}
        />
      ) : null}

      {/* Dual staggered concentric arrival shockwaves */}
      <VaultShockRing
        triggerKey={shockEpoch}
        color={eraSpec.accent}
        delay={0}
        duration={0.78}
        maxOpacity={0.85}
        innerRadius={2.95}
        outerRadius={3.12}
        endScale={2.25}
        y={0.006}
        reducedMotion={reducedMotion}
      />
      <VaultShockRing
        triggerKey={shockEpoch}
        color={eraSpec.secondary}
        delay={0.1}
        duration={1.05}
        maxOpacity={0.55}
        innerRadius={3.18}
        outerRadius={3.34}
        endScale={2.55}
        y={0.0055}
        reducedMotion={reducedMotion}
      />

      <EraBackdropGlyph glyph={eraSpec.backdropGlyph} accentColor={eraSpec.accent} />
      {showEffects ? (
        <VolumetricBeams beams={heroBeams} transitionRef={transitionRef} />
      ) : null}

      <CarVaultTransition
        transitionRef={transitionRef}
        carHandlesRef={carHandlesRef}
        modelKey={displayedModelPath}
        fxMode={fxMode}
        velocityMode={velocityMode}
        shadowGroupRef={shadowGroupRef}
        cinemaUniforms={cinemaUniforms}
        eraAccent={eraSpec.accent}
        reducedMotion={reducedMotion}
      >
        <Suspense fallback={null}>
          {modelMode === 'glb' ? (
            <SceneErrorBoundary fallback={<F1Car livery={livery} />}>
              <GlbCar
                key={displayedModelPath}
                path={displayedModelPath}
                lod={lod}
                modelTitle={displayedSpec.title}
                frontFacing={displayedSpec.frontFacing}
                fxMode={fxMode}
                xrayAccentColor={displayedSpec.accent}
                cinemaUniforms={cinemaUniforms}
                publishDiagnostics
                onPrepared={handleCarPrepared}
              />
            </SceneErrorBoundary>
          ) : (
            <F1Car livery={livery} />
          )}
          {settings.shadows ? (
            <group ref={shadowGroupRef}>
              <ContactShadows
                key={displayedModelPath}
                position={[0, 0.009, 0]}
                opacity={0.72}
                scale={9.6}
                blur={2.0}
                far={3.2}
                resolution={512}
                frames={1}
                color="#000000"
              />
            </group>
          ) : null}
        </Suspense>
      </CarVaultTransition>

      {/* Velocity 330 km/h sparks, helical rear-wing vortices & exhaust glow */}
      {showEffects ? (
        <VelocityEffects
          active={velocityMode}
          accentColor={eraSpec.accent}
          transitionRef={transitionRef}
        />
      ) : null}

      {/* Era-tuned wind-tunnel aerodynamic flow & arrival/exit slipstream bursts */}
      <WindTunnelEffect
        visible={showEffects}
        windActive={velocityMode}
        phase={scrollPhase * 4.5}
        colorA={eraSpec.windColors[0]}
        colorB={eraSpec.windColors[1]}
        opacity={0.34}
        transitionRef={transitionRef}
      />
      <LaserScanPlane
        active={showScan}
        progress={scrollScanProgress}
        triggerKey={scanTrigger + autoScanKey * 100}
        color={eraSpec.accent}
        cinemaUniforms={cinemaUniforms}
      />
      <CarCallouts callouts={callouts} chapter={chapter} reducedMotion={reducedMotion} hidden={hudHidden} />
      <ScenePost settings={settings} velocityMode={velocityMode} />
      {pinned ? null : (
        <Governor
          tier={settings.tier}
          planarReflections={planarReflections}
          onTierChange={onTierChange}
          onReflectionFallback={handleReflectionFallback}
        />
      )}
    </>
  );
}

export default function HeroScene({
  carId = DEFAULT_CAR_ID,
  livery = DEFAULT_LIVERY,
  progress,
  active,
  reducedMotion,
  model,
  intro,
  chapter,
  callouts,
  cameraPreset = 'scroll',
  fxMode = 'studio',
  velocityMode = false,
  aiScan = false,
  scanTrigger = 0,
  hudHidden = false,
  onTransitioningChange,
}: HeroSceneProps) {
  const override = useMemo(
    () => (typeof window === 'undefined' ? null : parseQualityOverride(window.location.search)),
    []
  );
  const { preference } = useQualityPreference();
  const effectiveOverride = override ?? (preference === 'auto' ? null : preference);
  const [tier, setTier] = useState<QualityTier>(() =>
    effectiveOverride ??
    resolveQualityTier({
      width: typeof window === 'undefined' ? 1440 : window.innerWidth,
      dpr: typeof window === 'undefined' ? 2 : window.devicePixelRatio || 1,
      reducedMotion,
    })
  );

  useEffect(() => {
    if (effectiveOverride) {
      setTier(effectiveOverride);
      return;
    }
    setTier(
      resolveQualityTier({
        width: window.innerWidth,
        dpr: window.devicePixelRatio || 1,
        reducedMotion,
      })
    );
  }, [reducedMotion, effectiveOverride]);

  const settings = useMemo(() => tierSettings(tier), [tier]);
  const handleTierChange = useCallback(
    (next: QualityTier) => setTier((current) => (next === current ? current : next)),
    []
  );
  const lod = resolveCarLod({ width: model.width, tier: settings.tier });
  const paused = !active;

  return (
    <Canvas
      shadows={settings.shadows}
      dpr={[1, settings.dpr]}
      frameloop={paused ? 'never' : reducedMotion ? 'demand' : 'always'}
      gl={{ antialias: !settings.composer, powerPreference: 'high-performance', stencil: false }}
      camera={{ position: WIDE_POSE.position, fov: 34, near: 0.1, far: 140 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.1;
      }}
      style={{ position: 'absolute', inset: 0 }}
      aria-hidden="true"
    >
      <SceneContents
        carId={carId}
        livery={livery}
        progress={progress}
        reducedMotion={reducedMotion}
        settings={settings}
        modelMode={model.mode}
        lod={lod}
        intro={intro}
        chapter={chapter}
        callouts={callouts}
        cameraPreset={cameraPreset}
        fxMode={fxMode}
        velocityMode={velocityMode}
        aiScan={aiScan}
        scanTrigger={scanTrigger}
        hudHidden={hudHidden}
        onTransitioningChange={onTransitioningChange}
        pinned={effectiveOverride !== null}
        onTierChange={handleTierChange}
      />
    </Canvas>
  );
}
