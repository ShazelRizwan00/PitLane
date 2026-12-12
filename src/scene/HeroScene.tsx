import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, useGLTF } from '@react-three/drei';
import { useMotionValueEvent, type MotionValue } from 'motion/react';
import * as THREE from 'three';
import { CarCallouts, type CalloutDatum } from '@/components/hero/CarCallouts';
import { F1Car } from './F1Car';
import { createPoolTexture, DEFAULT_LIVERY, type LiverySpec } from './livery';
import { CAR_MODEL_CREDIT, carModelPath, resolveCarLod, type CarModelState } from './modelMode';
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
import { ScenePost } from './ScenePost';
import { StudioEnvironment } from './StudioEnvironment';

/* -------------------------------------------------------------------------- */
/* Camera path                                                                */
/* -------------------------------------------------------------------------- */

interface Keyframe {
  position: [number, number, number];
  target: [number, number, number];
}

/** The pose the scroll journey starts and ends at. */
const HOME_POSE: Keyframe = { position: [4.6, 2.1, 9.4], target: [-0.6, 0.55, 0.2] };

/**
 * Where the dolly-in starts: the same angle, further out and a little higher.
 * The reveal is a straight push along the home vector, so nothing whips.
 */
const WIDE_POSE: Keyframe = { position: [7.8, 3.6, 16.2], target: [-0.6, 0.5, 0.2] };

/**
 * Camera journey: the target sits slightly towards the car's nose so the body
 * renders in the right two thirds of the frame, leaving the left column for
 * type. Every pose keeps ≥8.5 m between camera and target — the W17 is 5.6 m
 * long, so anything closer crops the wings and reads as a mistake rather than a
 * close-up.
 */
const PATH: Keyframe[] = [
  { position: [4.6, 2.1, 9.4], target: [-0.6, 0.55, 0.2] },
  { position: [5.6, 2.3, 10.2], target: [0.3, 0.5, 1.5] },
  { position: [8.6, 2.6, 3.6], target: [0, 0.6, 0.2] },
  { position: [7.2, 2.9, -8.8], target: [0, 0.75, -1.2] },
  { position: [6.6, 3.1, 10.8], target: [-0.6, 0.55, 0] },
];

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

/**
 * Reused every frame. Allocating vectors inside `useFrame` is what makes an
 * always-on loop cost more than it looks like it should.
 */
const SCRATCH = {
  aim: new THREE.Vector3(),
  offset: new THREE.Vector3(),
  next: new THREE.Vector3(),
  spherical: new THREE.Spherical(),
};

/** Seconds of no input before the stage starts its museum turntable. */
const TURNTABLE_DELAY = 8;

/**
 * How long the turntable drifts before it parks. A permanently rotating camera
 * would keep the render loop alive forever; a bounded slow orbit is the same
 * gesture and lets the stage fall back to zero cost.
 */
const TURNTABLE_RUN_MS = 12_000;

/** Camera distance under which the rig counts as arrived. */
const SETTLE_EPSILON = 0.004;

/* -------------------------------------------------------------------------- */
/* Rig: damped orbit blended with the scroll journey and the dolly-in reveal   */
/* -------------------------------------------------------------------------- */

interface RigProps {
  progress: MotionValue<number>;
  settings: TierSettings;
  reducedMotion: boolean;
  /** True once the preloader has handed over. Starts the dolly-in. */
  intro: boolean;
}

function Rig({ progress, settings, reducedMotion, intro }: RigProps) {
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

  /**
   * The turntable is armed on a wall clock, not on frames: in demand mode there
   * are no frames to count while the stage is idle, so the timer is the only
   * thing that can wake it up.
   */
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
        -1.25,
        1.25
      );
      orbitTarget.current.polar = THREE.MathUtils.clamp(
        orbitTarget.current.polar + dy * 0.004,
        -0.32,
        0.5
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

    const onKey = () => {
      armTurntable();
    };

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
    // Frame-rate independent damping. Capping dt too low makes the camera crawl
    // on slow devices (and after a long scroll jump), so allow up to 250ms.
    const dt = Math.min(delta, 0.25);
    const damping = 1 - Math.exp(-dt * 3.4);
    const now = performance.now();

    if (reducedMotion) {
      scrollRef.current = 0;
      orbitTarget.current = { azimuth: 0.32, polar: 0.06, zoom: 1 };
      reveal.current = 1;
    } else if (armed.current && reveal.current < 1) {
      // ~1.5 s push-in from the wide pose to the home pose.
      reveal.current = clamp01(reveal.current + dt / 1.5);
    }

    samplePath(scrollRef.current, desiredPosition.current, desiredTarget.current);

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

    // Museum turntable: after the visitor has been still for a while the stage
    // takes over and drifts around the car, then hands control back instantly
    // on any input. No idle sine term — a permanently animating camera could
    // never stop rendering.
    if (turntableOn.current && !dragging.current) turntable.current += dt * 0.055;

    // Portrait viewports have a much narrower horizontal field of view, so pull
    // the camera back instead of cropping the car, and aim closer to centre.
    const aspect = state.size.width / Math.max(1, state.size.height);
    const portrait = aspect < 1;
    const framingBoost = portrait ? Math.min(2.4, (1 / aspect) ** 0.8) : 1;
    const aim = SCRATCH.aim.copy(targetRef.current);
    if (portrait) aim.x *= 0.3;

    const offset = SCRATCH.offset.subVectors(positionRef.current, targetRef.current);
    const spherical = SCRATCH.spherical.setFromVector3(offset);
    // Portrait keeps a flatter, more frontal angle: with a narrow field of view
    // a strong side angle foreshortens the car into an unreadable profile.
    spherical.theta += (orbitState.azimuth + turntable.current) * (portrait ? 0.45 : 1);
    spherical.phi = THREE.MathUtils.clamp(spherical.phi - orbitState.polar, 0.22, 1.5);
    spherical.radius *= orbitState.zoom * framingBoost;

    SCRATCH.next.setFromSpherical(spherical).add(aim);
    camera.position.lerp(SCRATCH.next, damping);
    camera.lookAt(aim);

    const settled =
      reveal.current >= 1 &&
      positionRef.current.distanceTo(desiredPosition.current) < SETTLE_EPSILON &&
      !turntableOn.current;

    // One shared stats object, mutated in place: assigning a fresh object every
    // frame would allocate once per frame for a diagnostic nobody reads.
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
    // Renderer cost, read by `npm run audit:hero`.
    (window as unknown as { __PITLANE_RENDER__?: unknown }).__PITLANE_RENDER__ = {
      calls: state.gl.info.render.calls,
      triangles: state.gl.info.render.triangles,
      programs: state.gl.info.programs?.length ?? 0,
    };

    // Demand rendering: only ask for another frame while something is moving.
    if (!settled) invalidate();
  });

  return null;
}

/* -------------------------------------------------------------------------- */
/* Stage                                                                      */
/* -------------------------------------------------------------------------- */

/** Fine grain so the floor is not a flat black void under reflections. */
function createNoiseTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    const image = context.createImageData(size, size);
    for (let index = 0; index < size * size; index += 1) {
      // Narrow band: the floor should break up reflections, not read as gravel.
      const value = 122 + Math.random() * 22;
      image.data[index * 4] = value;
      image.data[index * 4 + 1] = value;
      image.data[index * 4 + 2] = value;
      image.data[index * 4 + 3] = 255;
    }
    context.putImageData(image, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
  return texture;
}

function StageFloor({ settings }: { settings: TierSettings }) {
  const pool = useMemo(() => createPoolTexture(), []);
  const roughness = useMemo(() => createNoiseTexture(), []);
  // HDR ring: above the bloom threshold on purpose, so it is the only piece of
  // set dressing that glows.
  const ringColor = useMemo(() => new THREE.Color('#ff2d1c').multiplyScalar(1.9), []);

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]} receiveShadow={settings.shadows}>
        <circleGeometry args={[26, 72]} />
        <meshStandardMaterial
          color="#07070a"
          roughness={0.62}
          metalness={0.22}
          roughnessMap={roughness}
        />
      </mesh>

      {/* Warm light pool under the car */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0015, 0]}>
        <circleGeometry args={[3.6, 72]} />
        <meshBasicMaterial
          map={pool}
          transparent
          opacity={0.12}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Showroom platform ring — the bloom target */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[3.18, 3.23, 96]} />
        <meshBasicMaterial color={ringColor} transparent opacity={0.45} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <ringGeometry args={[3.28, 3.3, 96]} />
        <meshBasicMaterial color="#ffffff" transparent opacity={0.07} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function Lighting({ settings, modelKey }: { settings: TierSettings; modelKey: string }) {
  const keyLight = useRef<THREE.SpotLight>(null);
  const invalidate = useThree((state) => state.invalidate);

  // The car and the lights are static, so the shadow map only has to be drawn
  // when the geometry changes. This halves the scene rasterisations per frame
  // (the main pass plus the shadow pass become the main pass alone).
  useEffect(() => {
    const light = keyLight.current;
    if (!light) return;
    light.shadow.autoUpdate = false;
    light.shadow.needsUpdate = true;
    invalidate();
  }, [modelKey, settings.shadows, invalidate]);

  return (
    <group>
      <ambientLight intensity={0.16} />
      <hemisphereLight args={['#c8d8ff', '#05050a', 0.22]} />

      <spotLight
        ref={keyLight}
        position={[5.5, 6.2, 5]}
        angle={0.5}
        penumbra={0.95}
        intensity={120}
        color="#fff4e6"
        decay={1.45}
        distance={34}
        castShadow={settings.shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0005}
      />
      <spotLight
        position={[-6, 3.6, 2]}
        angle={0.8}
        penumbra={1}
        intensity={45}
        color="#9fc8ff"
        decay={1.6}
        distance={26}
      />
      <spotLight
        position={[0.5, 3.4, -6.5]}
        angle={0.62}
        penumbra={1}
        intensity={115}
        color="#ffffff"
        decay={1.7}
        distance={28}
      />
    </group>
  );
}

/**
 * Scroll-tracking light sweep: a narrow key light travels along the car as the
 * visitor moves through the chapters, so a highlight runs across the bodywork.
 * Off below `standard`.
 */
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
    light3d.intensity = 26 + Math.sin(value.current * Math.PI) * 22;
    // Keep asking for frames until the sweep has caught up with the scroll.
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
      color="#ffffff"
      decay={1.5}
      distance={30}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* GLB support                                                                */
/* -------------------------------------------------------------------------- */

class SceneErrorBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  constructor(props: { fallback: ReactNode; children: ReactNode }) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const CAR_LENGTH_METRES = 5.6;
const CAR_FLOOR_CLEARANCE = 0.012;

/**
 * Emissive overrides, applied on load.
 *
 * The source asset ships every material with emissive 0, so bloom has nothing
 * to catch. These are the real light sources on a car at night plus the brake
 * discs, and they are the only pixels the composer lets through the bloom
 * threshold. Matched on the material name prefix because glTF-Transform suffixes
 * joined names (`rear_light_2.007`).
 */
const EMISSIVE_TARGETS: { match: string; color: string; intensity: number }[] = [
  { match: 'rear_light_2', color: '#ff2414', intensity: 6 },
  { match: 'rev_lights', color: '#ff2414', intensity: 2.6 },
  { match: 'indicator_lights', color: '#ffb454', intensity: 1.4 },
  { match: 'discs', color: '#ff5a12', intensity: 2.4 },
];

interface PreparedCar {
  object: THREE.Group;
  info: {
    source: 'glb';
    size: { x: number; y: number; z: number };
    meshes: number;
    triangles: number;
    lod: 'desktop' | 'mobile';
    model: string;
    frontAtPlusZ: boolean;
  };
}

/**
 * Normalise an arbitrary car GLB for the stage.
 *
 * Assets arrive in any convention: Z-up or Y-up, metres or not, centred or
 * floating. This makes length run along Z, up along Y, centres the car on X/Z,
 * rests it on the floor and scales it to a real 5.6 m car.
 */
function prepareCar(
  scene: THREE.Object3D,
  options: { lod: 'desktop' | 'mobile' }
): PreparedCar {
  const source = scene.clone(true);

  let meshes = 0;
  let triangles = 0;
  const seenMaterials = new Set<THREE.Material>();

  source.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes += 1;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const geometry = mesh.geometry as THREE.BufferGeometry;
    const position = geometry.getAttribute('position');
    triangles += geometry.index ? geometry.index.count / 3 : (position?.count ?? 0) / 3;

    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      material.side = THREE.FrontSide;
      const standard = material as THREE.MeshStandardMaterial;
      if (typeof standard.envMapIntensity === 'number') standard.envMapIntensity = 1.15;

      if (!seenMaterials.has(material)) {
        seenMaterials.add(material);
        const name = material.name.toLowerCase();
        const target = EMISSIVE_TARGETS.find((entry) => name.startsWith(entry.match));
        if (target) {
          standard.emissive = new THREE.Color(target.color);
          standard.emissiveIntensity = target.intensity;
        }
      }
      material.needsUpdate = true;
    }
  });

  const holder = new THREE.Group();
  holder.add(source);

  // Axis fix: a car is longer than it is wide, and wider than it is tall.
  const initialSize = new THREE.Box3().setFromObject(holder).getSize(new THREE.Vector3());
  const lengthAxis = initialSize.y >= initialSize.z && initialSize.y >= initialSize.x
    ? 'y'
    : initialSize.x >= initialSize.z
      ? 'x'
      : 'z';

  if (lengthAxis === 'y') {
    // Z-up source (Blender/Sketchfab default without axis conversion).
    holder.rotation.x = -Math.PI / 2;
  } else if (lengthAxis === 'x') {
    holder.rotation.y = Math.PI / 2;
  }
  holder.updateMatrixWorld(true);

  const rotated = new THREE.Box3().setFromObject(holder);
  const length = rotated.max.z - rotated.min.z || 1;
  holder.scale.setScalar(CAR_LENGTH_METRES / length);
  holder.updateMatrixWorld(true);

  const fitted = new THREE.Box3().setFromObject(holder);
  const centre = fitted.getCenter(new THREE.Vector3());
  holder.position.x -= centre.x;
  holder.position.z -= centre.z;
  holder.position.y -= fitted.min.y - CAR_FLOOR_CLEARANCE;
  holder.updateMatrixWorld(true);

  // Which end is the front? On every F1 car the front wing is wider than the
  // rear wing, so compare the X span of geometry at each end of the length axis.
  // 2026 wings are narrower than the previous generation, so the tolerance is
  // deliberately loose: a wrong flip is far worse than a slightly late call.
  const spanAtEnd = (sign: 1 | -1): number => {
    let widest = 0;
    holder.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      const box = new THREE.Box3().setFromObject(mesh);
      const centre = box.getCenter(new THREE.Vector3());
      if (Math.sign(centre.z) !== sign || Math.abs(centre.z) < length * 0.26) return;
      widest = Math.max(widest, box.max.x - box.min.x);
    });
    return widest;
  };

  const frontAtPlusZ = spanAtEnd(1) >= spanAtEnd(-1) - 0.08;

  const root = new THREE.Group();
  root.add(holder);
  root.rotation.y = frontAtPlusZ ? 0 : Math.PI;
  root.updateMatrixWorld(true);

  const finalSize = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  return {
    object: root,
    info: {
      source: 'glb',
      size: {
        x: Math.round(finalSize.x * 100) / 100,
        y: Math.round(finalSize.y * 100) / 100,
        z: Math.round(finalSize.z * 100) / 100,
      },
      meshes,
      triangles: Math.round(triangles),
      lod: options.lod,
      model: CAR_MODEL_CREDIT.title,
      frontAtPlusZ,
    },
  };
}

function GlbCar({ path, lod }: { path: string; lod: 'desktop' | 'mobile' }) {
  const gltf = useGLTF(path);
  const prepared = useMemo(() => prepareCar(gltf.scene, { lod }), [gltf.scene, lod]);

  useEffect(() => {
    // Diagnostics for verification: confirms the GLB rendered, not the fallback.
    (window as unknown as { __PITLANE_CAR_INFO__?: unknown }).__PITLANE_CAR_INFO__ = prepared.info;
  }, [prepared]);

  return <primitive object={prepared.object} />;
}

/* -------------------------------------------------------------------------- */
/* Performance governor                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Continuous performance governor.
 *
 * Samples a frame-rate window, then either steps the tier down (the machine
 * cannot hold it) or promotes `standard` → `cinematic` once the machine has held
 * `PROMOTE_FPS` for `PROMOTE_WINDOW_MS`. Hysteresis is the point: a single hitch
 * must not drag the scene into a loop of upgrades and downgrades, and the first
 * two seconds are ignored because that is texture upload, not rendering.
 */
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

    // Ignore warm-up: the first seconds are shader compilation and texture
    // upload, and judging the GPU on them guarantees a needless downgrade.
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
  /** Preloader finished — run the dolly-in reveal. */
  intro: boolean;
  /** Active chapter (0-based), used to stage the callouts. */
  chapter: number;
  callouts: CalloutDatum[];
}

interface SceneContentsProps extends Omit<HeroSceneProps, 'active' | 'model'> {
  settings: TierSettings;
  modelMode: CarModelState['mode'];
  modelPath: string;
  lod: 'desktop' | 'mobile';
  /** A `?quality=` URL override disables the governor. */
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
  pinned,
  onTierChange,
}: SceneContentsProps & { livery: LiverySpec }) {
  useEffect(() => {
    window.__PITLANE_QUALITY__ = settings.tier;
    // Consumed by CSS so decorative layers (the cursor spotlight) can switch
    // themselves off without a React round-trip.
    document.documentElement.dataset.quality = settings.tier;
    (window as unknown as { __PITLANE_CAR__?: string }).__PITLANE_CAR__ = modelMode;
  }, [settings.tier, modelMode]);

  return (
    <>
      <color attach="background" args={['#07070a']} />
      <fog attach="fog" args={['#07070a', 12, 30]} />
      <StudioEnvironment resolution={settings.environmentResolution} />
      <Rig progress={progress} settings={settings} reducedMotion={reducedMotion} intro={intro} />
      <Lighting settings={settings} modelKey={modelPath} />
      <SweepLight progress={progress} enabled={settings.sweep} />
      <StageFloor settings={settings} />
      <group position={[0, 0, 0]}>
        <Suspense fallback={<F1Car livery={livery} />}>
          {modelMode === 'glb' ? (
            <SceneErrorBoundary fallback={<F1Car livery={livery} />}>
              <GlbCar path={modelPath} lod={lod} />
            </SceneErrorBoundary>
          ) : (
            <F1Car livery={livery} />
          )}
          {/*
            Inside the Suspense boundary on purpose: the contact shadow has to be
            baked against the car that actually renders, and `frames={1}` bakes it
            exactly once (the car never moves relative to the floor).
          */}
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
  // Weak tiers get the cheap car at any width: 58k triangles and 512 px
  // textures instead of 268k and 1024 px.
  const lod = resolveCarLod({ width: model.width, tier: settings.tier });
  const modelPath = carModelPath(lod);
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
        gl.toneMappingExposure = 1.02;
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
        pinned={override !== null}
        onTierChange={handleTierChange}
      />
    </Canvas>
  );
}
