import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import { useMotionValueEvent, type MotionValue } from 'motion/react';
import * as THREE from 'three';
import { CarCallouts, type CalloutDatum } from '@/components/hero/CarCallouts';
import { GlbCar, SceneErrorBoundary } from './carAsset';
import { F1Car } from './F1Car';
import { LaserScanPlane } from './LaserScanPlane';
import { WindTunnelEffect } from './WindTunnelEffect';
import { DEFAULT_LIVERY, type LiverySpec } from './livery';
import { carPathFor, resolveCarLod, type CarModelState } from './modelMode';
import {
  FPS_WINDOW_MS,
  governorStep,
  parseQualityOverride,
  PROMOTE_WINDOW_MS,
  promoteTier,
  resolveQualityTier,
  sampleFps,
  shouldPromote,
  tierSettings,
  type QualityTier,
  type StageStats,
  type TierSettings,
} from './quality';
import { ReflectiveFloor } from './ReflectiveFloor';
import { ScenePost } from './ScenePost';
import { StudioEnvironment } from './StudioEnvironment';
import { VolumetricBeams, type BeamSpec } from './VolumetricBeams';

export type HeroCameraPreset = 'scroll' | 'establishing' | 'nose' | 'cockpit' | 'rear' | 'overhead';

interface Keyframe {
  position: [number, number, number];
  target: [number, number, number];
}

const HOME_POSE: Keyframe = { position: [4.8, 2.0, 9.4], target: [-0.5, 0.52, 0.2] };
const WIDE_POSE: Keyframe = { position: [7.8, 3.5, 16.0], target: [-0.5, 0.5, 0.2] };

const PATH: Keyframe[] = [
  { position: [4.8, 2.0, 9.4], target: [-0.5, 0.52, 0.2] },
  { position: [5.4, 2.15, 9.8], target: [0.25, 0.52, 1.35] },
  { position: [8.4, 2.55, 3.4], target: [0, 0.6, 0.2] },
  { position: [7.1, 2.85, -8.6], target: [0, 0.72, -1.1] },
  { position: [6.4, 3.0, 10.6], target: [-0.5, 0.55, 0] },
];

const PRESET_POSES: Record<Exclude<HeroCameraPreset, 'scroll'>, Keyframe> = {
  establishing: { position: [4.8, 2.0, 9.4], target: [-0.5, 0.52, 0.2] },
  nose: { position: [3.2, 1.32, 6.8], target: [0.0, 0.42, 1.8] },
  cockpit: { position: [5.5, 2.32, 3.1], target: [0.0, 0.72, 0.22] },
  rear: { position: [-5.8, 2.15, -7.8], target: [0.0, 0.66, -1.15] },
  overhead: { position: [0.25, 8.6, 1.6], target: [0, 0.4, 0] },
};

const smoothstep = (t: number): number => t * t * (3 - 2 * t);
const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));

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

const SCRATCH = {
  aim: new THREE.Vector3(),
  offset: new THREE.Vector3(),
  next: new THREE.Vector3(),
  spherical: new THREE.Spherical(),
};

const TURNTABLE_DELAY = 8;
const TURNTABLE_RUN_MS = 12_000;
const SETTLE_EPSILON = 0.004;

interface RigProps {
  progress: MotionValue<number>;
  settings: TierSettings;
  reducedMotion: boolean;
  intro: boolean;
  cameraPreset: HeroCameraPreset;
}

function Rig({ progress, settings, reducedMotion, intro, cameraPreset }: RigProps) {
  const { camera, gl, invalidate } = useThree();
  const scrollRef = useRef(0);
  const dragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const orbit = useRef({ azimuth: 0.32, polar: 0.06, zoom: 1 });
  const orbitTarget = useRef({ azimuth: 0.32, polar: 0.06, zoom: 1 });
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
    if (cameraPreset !== 'scroll') {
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
        -1.35,
        1.35
      );
      orbitTarget.current.polar = THREE.MathUtils.clamp(
        orbitTarget.current.polar + dy * 0.004,
        -0.3,
        0.48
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
        0.78,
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

    if (reducedMotion) {
      scrollRef.current = 0;
      orbitTarget.current = { azimuth: 0.32, polar: 0.06, zoom: 1 };
      reveal.current = 1;
    } else if (armed.current && reveal.current < 1) {
      reveal.current = clamp01(reveal.current + dt / 1.5);
    }

    if (cameraPreset === 'scroll') {
      samplePath(scrollRef.current, desiredPosition.current, desiredTarget.current);
    } else {
      const pose = PRESET_POSES[cameraPreset];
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

    if (turntableOn.current && !dragging.current) turntable.current += dt * 0.055;

    const aspect = state.size.width / Math.max(1, state.size.height);
    const portrait = aspect < 1;
    const framingBoost = portrait ? Math.min(2.4, (1 / aspect) ** 0.8) : 1;
    const aim = SCRATCH.aim.copy(targetRef.current);
    if (portrait) aim.x *= 0.3;

    const offset = SCRATCH.offset.subVectors(positionRef.current, targetRef.current);
    const spherical = SCRATCH.spherical.setFromVector3(offset);
    spherical.theta += (orbitState.azimuth + turntable.current) * (portrait ? 0.45 : 1);
    spherical.phi = THREE.MathUtils.clamp(spherical.phi - orbitState.polar, 0.14, 1.5);
    spherical.radius *= orbitState.zoom * framingBoost;

    SCRATCH.next.setFromSpherical(spherical).add(aim);
    camera.position.lerp(SCRATCH.next, damping);
    camera.lookAt(aim);

    const orbitSettled =
      Math.abs(orbitGoal.azimuth - orbitState.azimuth) < 0.001 &&
      Math.abs(orbitGoal.polar - orbitState.polar) < 0.001 &&
      Math.abs(orbitGoal.zoom - orbitState.zoom) < 0.001;

    const settled =
      reveal.current >= 1 &&
      positionRef.current.distanceTo(desiredPosition.current) < SETTLE_EPSILON &&
      orbitSettled &&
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

    if (!settled) invalidate();
  });

  return null;
}

/* -------------------------------------------------------------------------- */
/* RB22 Milton Keynes Launch Cathedral Set-Pieces                             */
/* -------------------------------------------------------------------------- */

function TurntableTicks({ count = 32, radius = 3.36 }: { count?: number; radius?: number }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      dummy.position.set(Math.cos(angle) * radius, 0.003, Math.sin(angle) * radius);
      dummy.rotation.set(-Math.PI / 2, 0, -angle);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [count, radius]);

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]}>
      <planeGeometry args={[0.12, 0.015]} />
      <meshBasicMaterial color="#ffd000" transparent opacity={0.48} side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

/** Instanced 7-rib RB22 Wind-Tunnel Cathedral ceiling colonnade (2 draw calls). */
function CathedralLightArray() {
  const frameRef = useRef<THREE.InstancedMesh>(null);
  const stripRef = useRef<THREE.InstancedMesh>(null);
  const count = 7;
  const stripColor = useMemo(() => new THREE.Color('#ffe9a8').multiplyScalar(1.55), []);

  useEffect(() => {
    const frames = frameRef.current;
    const strips = stripRef.current;
    if (!frames || !strips) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      const z = -6.0 + i * 2.0;
      dummy.position.set(0, 4.15, z);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      frames.setMatrixAt(i, dummy.matrix);

      dummy.position.set(0, 4.11, z);
      dummy.updateMatrix();
      strips.setMatrixAt(i, dummy.matrix);
    }
    frames.instanceMatrix.needsUpdate = true;
    strips.instanceMatrix.needsUpdate = true;
  }, []);

  return (
    <group>
      <instancedMesh ref={frameRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[8.6, 0.07, 0.12]} />
        <meshStandardMaterial color="#080c18" roughness={0.45} metalness={0.85} />
      </instancedMesh>
      <instancedMesh ref={stripRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[6.0, 0.018, 0.036]} />
        <meshBasicMaterial color={stripColor} />
      </instancedMesh>
    </group>
  );
}

function StageFloor({ settings }: { settings: TierSettings }) {
  const crimsonRing = useMemo(() => new THREE.Color('#ff1e32').multiplyScalar(1.75), []);

  return (
    <group>
      <ReflectiveFloor reflective={settings.composer} radius={28} color="#050812" />

      {/* RB22 Precision Calibration Rings */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, 0]}>
        <ringGeometry args={[3.08, 3.108, 96]} />
        <meshBasicMaterial color={crimsonRing} transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <ringGeometry args={[3.22, 3.242, 96]} />
        <meshBasicMaterial color="#ffd000" transparent opacity={0.36} side={THREE.DoubleSide} />
      </mesh>

      {settings.composer ? <TurntableTicks /> : null}
    </group>
  );
}

function Lighting({ settings, modelKey }: { settings: TierSettings; modelKey: string }) {
  const keyLight = useRef<THREE.SpotLight>(null);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const light = keyLight.current;
    if (!light) return;
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    invalidate();
  }, [modelKey, settings.shadows, invalidate]);

  return (
    <group>
      <ambientLight intensity={0.24} />
      <hemisphereLight args={['#dce8ff', '#04060e', 0.3]} />

      <spotLight
        ref={keyLight}
        position={[5.5, 6.4, 5]}
        angle={0.5}
        penumbra={0.95}
        intensity={130}
        color="#fff6e0"
        decay={1.4}
        distance={34}
        castShadow={settings.shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
      />
      <spotLight
        position={[-6, 3.8, 2.2]}
        angle={0.8}
        penumbra={1}
        intensity={58}
        color="#1ec8ff"
        decay={1.55}
        distance={26}
      />
      <spotLight
        position={[0.5, 3.4, -6.5]}
        angle={0.62}
        penumbra={1}
        intensity={125}
        color="#ff1e32"
        decay={1.65}
        distance={28}
      />
    </group>
  );
}

function SweepLight({ progress, enabled }: { progress: MotionValue<number>; enabled: boolean }) {
  const light = useRef<THREE.SpotLight>(null);
  const value = useRef(0);
  const invalidate = useThree((state) => state.invalidate);

  useMotionValueEvent(progress, 'change', (next) => {
    value.current = typeof next === 'number' ? next : 0;
    invalidate();
  });

  useFrame((_, delta) => {
    const light3d = light.current;
    if (!light3d || !enabled) return;
    const dt = Math.min(delta, 0.2);
    const target = THREE.MathUtils.lerp(-7.5, 7.5, clamp01(value.current));
    const step = (target - light3d.position.x) * (1 - Math.exp(-dt * 2.6));
    light3d.position.x += step;
    light3d.position.z = 3.2 - value.current * 4.4;
    light3d.intensity = 28 + Math.sin(value.current * Math.PI) * 22;
    if (Math.abs(step) > 0.01) invalidate();
  });

  if (!enabled) return null;

  return (
    <spotLight
      ref={light}
      position={[-7.5, 5.4, 3.2]}
      angle={0.3}
      penumbra={1}
      intensity={28}
      color="#ffd000"
      decay={1.5}
      distance={30}
    />
  );
}

const GOVERNOR_WARMUP_MS = 2000;

function Governor({ tier, onTierChange }: { tier: QualityTier; onTierChange: (next: QualityTier) => void }) {
  const sample = useRef({ frames: 0, startedAt: 0, goodSince: 0, mountedAt: 0 });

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

    const next = governorStep(tier, fps);
    if (next !== tier) {
      onTierChange(next);
      return;
    }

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
  livery?: LiverySpec;
  progress: MotionValue<number>;
  active: boolean;
  reducedMotion: boolean;
  model: CarModelState;
  intro: boolean;
  chapter: number;
  callouts: CalloutDatum[];
  cameraPreset?: HeroCameraPreset;
  aeroFlow?: boolean;
  xray?: boolean;
  aiScan?: boolean;
  scanTrigger?: number;
}

interface SceneContentsProps extends Omit<HeroSceneProps, 'active' | 'model'> {
  settings: TierSettings;
  modelMode: CarModelState['mode'];
  modelPath: string;
  lod: 'desktop' | 'mobile';
  pinned: boolean;
  onTierChange: (next: QualityTier) => void;
}

function SceneContents({
  livery,
  progress,
  reducedMotion,
  settings,
  modelMode,
  modelPath,
  lod,
  intro,
  chapter,
  callouts,
  cameraPreset = 'scroll',
  aeroFlow = false,
  xray = false,
  aiScan = false,
  scanTrigger = 0,
  pinned,
  onTierChange,
}: SceneContentsProps & { livery: LiverySpec }) {
  const [scrollPhase, setScrollPhase] = useState(0);

  useMotionValueEvent(progress, 'change', (value) => {
    setScrollPhase(typeof value === 'number' ? value : 0);
  });

  useEffect(() => {
    window.__PITLANE_QUALITY__ = settings.tier;
    document.documentElement.dataset.quality = settings.tier;
    (window as unknown as { __PITLANE_CAR__?: string }).__PITLANE_CAR__ = modelMode;
  }, [settings.tier, modelMode]);

  const showEffects = settings.composer && !reducedMotion;
  const scrollScanProgress = !aiScan && chapter === 1 ? clamp01((scrollPhase - 0.14) / 0.24) : undefined;
  const showScan = showEffects && (aiScan || chapter === 1);

  const heroBeams = useMemo<BeamSpec[]>(
    () => [
      {
        position: [1.6, 3.9, 2.0],
        rotation: [0.16, 0, -0.32],
        topRadius: 0.3,
        bottomRadius: 2.5,
        height: 8.6,
        color: '#ffe8a3',
        opacity: 0.08,
      },
      {
        position: [-2.4, 3.6, 0.8],
        rotation: [0.06, 0, 0.38],
        topRadius: 0.26,
        bottomRadius: 2.4,
        height: 8.4,
        color: '#1ec8ff',
        opacity: 0.095,
      },
      {
        position: [0.4, 3.6, -2.6],
        rotation: [-0.24, 0, -0.14],
        topRadius: 0.28,
        bottomRadius: 2.7,
        height: 8.4,
        color: '#ff1e32',
        opacity: 0.11,
      },
    ],
    []
  );

  return (
    <>
      <color attach="background" args={['#04060e']} />
      <fog attach="fog" args={['#04060e', 14, 34]} />
      <StudioEnvironment resolution={settings.environmentResolution} accentColor="#ff1e32" />
      <Rig
        progress={progress}
        settings={settings}
        reducedMotion={reducedMotion}
        intro={intro}
        cameraPreset={cameraPreset}
      />
      <Lighting settings={settings} modelKey={modelPath} />
      <SweepLight progress={progress} enabled={settings.sweep} />
      <StageFloor settings={settings} />
      {settings.composer ? <CathedralLightArray /> : null}
      {showEffects && settings.tier === 'cinematic' ? <VolumetricBeams beams={heroBeams} /> : null}

      <group position={[0, 0, 0]}>
        <Suspense fallback={<F1Car livery={livery} />}>
          {modelMode === 'glb' ? (
            <SceneErrorBoundary fallback={<F1Car livery={livery} />}>
              <GlbCar key={modelPath} path={modelPath} lod={lod} xray={xray} publishDiagnostics />
            </SceneErrorBoundary>
          ) : (
            <F1Car livery={livery} />
          )}
          {settings.shadows ? (
            <ContactShadows
              key={modelPath}
              position={[0, 0.008, 0]}
              opacity={0.85}
              scale={9.5}
              blur={1.8}
              far={3.2}
              resolution={512}
              frames={1}
              color="#000000"
            />
          ) : null}
        </Suspense>
      </group>

      {/* Crimson-to-cyan RB22 wind-tunnel aerodynamic flow & particle system */}
      <WindTunnelEffect
        visible={showEffects}
        windActive={aeroFlow}
        phase={scrollPhase * 4.5}
        colorA="#1ec8ff"
        colorB="#ff1e32"
        opacity={0.36}
      />
      <LaserScanPlane
        active={showScan}
        progress={scrollScanProgress}
        triggerKey={scanTrigger}
        color="#1ec8ff"
      />
      <CarCallouts callouts={callouts} chapter={chapter} reducedMotion={reducedMotion} />
      <ScenePost settings={settings} />
      {pinned ? null : <Governor tier={settings.tier} onTierChange={onTierChange} />}
    </>
  );
}

export default function HeroScene({
  livery = DEFAULT_LIVERY,
  progress,
  active,
  reducedMotion,
  model,
  intro,
  chapter,
  callouts,
  cameraPreset = 'scroll',
  aeroFlow = false,
  xray = false,
  aiScan = false,
  scanTrigger = 0,
}: HeroSceneProps) {
  const override = useMemo(
    () => (typeof window === 'undefined' ? null : parseQualityOverride(window.location.search)),
    []
  );
  const [tier, setTier] = useState<QualityTier>(() =>
    override ??
    resolveQualityTier({
      width: typeof window === 'undefined' ? 1440 : window.innerWidth,
      dpr: typeof window === 'undefined' ? 2 : window.devicePixelRatio || 1,
      reducedMotion,
    })
  );

  useEffect(() => {
    if (override) return;
    setTier(
      resolveQualityTier({
        width: window.innerWidth,
        dpr: window.devicePixelRatio || 1,
        reducedMotion,
      })
    );
  }, [reducedMotion, override]);

  const settings = useMemo(() => tierSettings(tier), [tier]);
  const handleTierChange = useCallback(
    (next: QualityTier) => setTier((current) => (next === current ? current : next)),
    []
  );
  const lod = resolveCarLod({ width: model.width, tier: settings.tier });
  const modelPath = carPathFor('rb22', lod);
  const paused = !active;

  return (
    <Canvas
      shadows={settings.shadows}
      dpr={[1, settings.dpr]}
      frameloop={paused ? 'never' : 'demand'}
      gl={{ antialias: !settings.composer, powerPreference: 'high-performance' }}
      camera={{ position: WIDE_POSE.position, fov: 34, near: 0.1, far: 140 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.08;
      }}
      style={{ position: 'absolute', inset: 0 }}
      aria-hidden="true"
    >
      <SceneContents
        livery={livery}
        progress={progress}
        reducedMotion={reducedMotion}
        settings={settings}
        modelMode={model.mode}
        modelPath={modelPath}
        lod={lod}
        intro={intro}
        chapter={chapter}
        callouts={callouts}
        cameraPreset={cameraPreset}
        aeroFlow={aeroFlow}
        xray={xray}
        aiScan={aiScan}
        scanTrigger={scanTrigger}
        pinned={override !== null}
        onTierChange={handleTierChange}
      />
    </Canvas>
  );
}
