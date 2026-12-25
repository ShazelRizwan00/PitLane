import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import * as THREE from 'three';
import { GlbCar, SceneErrorBoundary, type PreparedCar } from './carAsset';
import { F1Car } from './F1Car';
import { DEFAULT_LIVERY } from './livery';
import { CAR_ROSTER, DEFAULT_CAR_ID, carPathFor, useCarModel, type CarId } from './modelMode';
import { useQualityPreference } from './quality';
import { ReflectiveFloor } from './ReflectiveFloor';
import { StudioEnvironment } from './StudioEnvironment';
import { VolumetricBeams, type BeamSpec } from './VolumetricBeams';
import { WindTunnelEffect } from './WindTunnelEffect';

const SCRATCH_VEC = new THREE.Vector3();
const SCRATCH_SPH = new THREE.Spherical();

export interface TelemetryCarSceneProps {
  mode: 'telemetry' | 'constructor';
  carId?: CarId;
  teamColor: string;
  speedKmh?: number;
  throttlePct?: number;
  brakeActive?: boolean;
  drsActive?: boolean;
  reducedMotion?: boolean;
}

/** Receding illuminated night-circuit speed-gate tunnel (2 draw calls). */
function SpeedGateTunnel({ color }: { color: string }) {
  const frameRef = useRef<THREE.InstancedMesh>(null);
  const stripRef = useRef<THREE.InstancedMesh>(null);
  const count = 6;
  const glowColor = useMemo(() => new THREE.Color(color).multiplyScalar(1.5), [color]);

  useEffect(() => {
    const frames = frameRef.current;
    const strips = stripRef.current;
    if (!frames || !strips) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      const z = -7.5 + i * 3.0;
      dummy.position.set(0, 3.1, z);
      dummy.updateMatrix();
      frames.setMatrixAt(i, dummy.matrix);

      dummy.position.set(0, 3.05, z);
      dummy.updateMatrix();
      strips.setMatrixAt(i, dummy.matrix);
    }
    frames.instanceMatrix.needsUpdate = true;
    strips.instanceMatrix.needsUpdate = true;
  }, []);

  return (
    <group>
      <instancedMesh ref={frameRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[7.2, 0.06, 0.1]} />
        <meshStandardMaterial color="#0b0d12" roughness={0.5} metalness={0.8} />
      </instancedMesh>
      <instancedMesh ref={stripRef} args={[undefined, undefined, count]}>
        <boxGeometry args={[5.4, 0.018, 0.03]} />
        <meshBasicMaterial color={glowColor} />
      </instancedMesh>
    </group>
  );
}

/** Illuminated pit-garage back light wall for Constructor Atelier mode. */
function PitGarageLightWall({ color }: { color: string }) {
  const wallGlow = useMemo(() => new THREE.Color(color).multiplyScalar(1.4), [color]);
  return (
    <group position={[0, 0, -4.4]}>
      <mesh position={[0, 1.85, 0]}>
        <planeGeometry args={[9.2, 3.7]} />
        <meshStandardMaterial color="#080a0f" roughness={0.7} metalness={0.4} />
      </mesh>
      <mesh position={[0, 1.85, 0.02]}>
        <planeGeometry args={[6.8, 0.04]} />
        <meshBasicMaterial color={wallGlow} />
      </mesh>
      <mesh position={[-3.4, 1.85, 0.02]}>
        <planeGeometry args={[0.04, 2.8]} />
        <meshBasicMaterial color={wallGlow} />
      </mesh>
      <mesh position={[3.4, 1.85, 0.02]}>
        <planeGeometry args={[0.04, 2.8]} />
        <meshBasicMaterial color={wallGlow} />
      </mesh>
    </group>
  );
}

function TelemetryRig({
  mode,
  teamColor,
  speedKmh = 0,
  throttlePct = 0,
  brakeActive = false,
  drsActive = false,
  reflective,
  carHandles,
}: TelemetryCarSceneProps & {
  reflective: boolean;
  carHandles: PreparedCar['materials'] | null;
}) {
  const { camera, gl, invalidate } = useThree();
  const rimLight = useRef<THREE.SpotLight>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const currentColor = useRef(new THREE.Color(teamColor));
  const targetColor = useRef(new THREE.Color(teamColor));
  const dragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const orbit = useRef({ azimuth: mode === 'constructor' ? 0.52 : -0.42, polar: 0.12 });
  const orbitGoal = useRef({ azimuth: mode === 'constructor' ? 0.52 : -0.42, polar: 0.12 });
  const discHeat = useRef(2.4);

  useEffect(() => {
    targetColor.current.set(teamColor);
    if (mode === 'constructor') {
      orbitGoal.current.azimuth = Math.min(1.2, Math.max(-1.2, orbitGoal.current.azimuth + 0.18));
    }
    invalidate();
  }, [teamColor, mode, invalidate]);

  useEffect(() => {
    invalidate();
  }, [speedKmh, throttlePct, brakeActive, drsActive, invalidate]);

  useEffect(() => {
    const el = gl.domElement;
    const onDown = (e: PointerEvent) => {
      dragging.current = true;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
      invalidate();
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging.current) return;
      const dx = e.clientX - lastPointer.current.x;
      const dy = e.clientY - lastPointer.current.y;
      lastPointer.current = { x: e.clientX, y: e.clientY };
      orbitGoal.current.azimuth = THREE.MathUtils.clamp(orbitGoal.current.azimuth - dx * 0.006, -1.45, 1.45);
      orbitGoal.current.polar = THREE.MathUtils.clamp(orbitGoal.current.polar + dy * 0.004, -0.1, 0.45);
      invalidate();
    };
    const onUp = (e: PointerEvent) => {
      dragging.current = false;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      invalidate();
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
  }, [gl, invalidate]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.2);
    const damp = 1 - Math.exp(-dt * 4.5);

    orbit.current.azimuth += (orbitGoal.current.azimuth - orbit.current.azimuth) * damp;
    orbit.current.polar += (orbitGoal.current.polar - orbit.current.polar) * damp;

    SCRATCH_SPH.set(7.6, Math.PI / 2 - 0.2 - orbit.current.polar, orbit.current.azimuth);
    SCRATCH_VEC.setFromSpherical(SCRATCH_SPH).add(new THREE.Vector3(0, 0.52, 0));
    camera.position.copy(SCRATCH_VEC);
    camera.lookAt(0, 0.52, 0);

    currentColor.current.lerp(targetColor.current, damp);
    if (rimLight.current) rimLight.current.color.copy(currentColor.current);
    if (ringMat.current) ringMat.current.color.copy(currentColor.current).multiplyScalar(1.4);

    const targetHeat = mode === 'telemetry' && brakeActive ? 8.2 : 2.4;
    discHeat.current += (targetHeat - discHeat.current) * damp;
    if (carHandles) {
      for (const mat of carHandles.discs) {
        mat.emissiveIntensity = discHeat.current;
      }
      const revTarget = mode === 'telemetry' ? 1.4 + (throttlePct / 100) * 4.0 : 2.6;
      for (const mat of carHandles.revLights) {
        mat.emissiveIntensity = revTarget;
      }
    }

    const colorDiff =
      Math.abs(currentColor.current.r - targetColor.current.r) +
      Math.abs(currentColor.current.g - targetColor.current.g) +
      Math.abs(currentColor.current.b - targetColor.current.b);
    const orbitDiff =
      Math.abs(orbitGoal.current.azimuth - orbit.current.azimuth) +
      Math.abs(orbitGoal.current.polar - orbit.current.polar);
    const heatDiff = Math.abs(targetHeat - discHeat.current);

    if (colorDiff > 0.004 || orbitDiff > 0.001 || heatDiff > 0.05) {
      invalidate();
    }
  });

  const showFlow = mode === 'telemetry' && speedKmh > 60;
  const flowPhase = (speedKmh / 320) * 3.4;

  const beams = useMemo<BeamSpec[]>(
    () => [
      {
        position: [0, 3.8, 0.4],
        rotation: [0.06, 0, 0],
        topRadius: 0.35,
        bottomRadius: 2.6,
        height: 8.0,
        color: teamColor,
        opacity: 0.09,
      },
    ],
    [teamColor]
  );

  return (
    <>
      <ambientLight intensity={0.2} />
      <hemisphereLight args={['#dce6ff', '#050608', 0.25]} />
      <spotLight
        position={[5.0, 5.8, 4.4]}
        angle={0.54}
        penumbra={0.95}
        intensity={110}
        color="#fff2dc"
        decay={1.45}
        distance={30}
      />
      <spotLight
        ref={rimLight}
        position={[-5.0, 3.0, -5.2]}
        angle={0.72}
        penumbra={1}
        intensity={125}
        color={teamColor}
        decay={1.5}
        distance={26}
      />

      <ReflectiveFloor reflective={reflective} radius={22} color="#06080d" />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, 0]}>
        <ringGeometry args={[3.06, 3.09, 96]} />
        <meshBasicMaterial ref={ringMat} color={teamColor} transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>

      {reflective ? <VolumetricBeams beams={beams} /> : null}
      {mode === 'telemetry' ? <SpeedGateTunnel color={teamColor} /> : <PitGarageLightWall color={teamColor} />}

      <WindTunnelEffect
        visible={showFlow}
        windActive={false}
        phase={flowPhase}
        colorA={drsActive ? '#1ec8ff' : '#ff1e32'}
        colorB="#ffd000"
        opacity={drsActive ? 0.9 : 0.62}
      />
    </>
  );
}

/**
 * Setpiece 3 & 4 — Panoramic Night-Circuit Telemetry Tunnel (`/live`) &
 * Constructor Pit-Garage Showcase (`/teams`). Supports W17 and RB22.
 */
export default function TelemetryCarScene(props: TelemetryCarSceneProps) {
  const model = useCarModel();
  const { preference } = useQualityPreference();
  const carId = props.carId ?? DEFAULT_CAR_ID;
  const spec = CAR_ROSTER[carId];
  const modelPath = carPathFor(carId, 'mobile');
  const highFx =
    preference === 'reduced'
      ? false
      : preference === 'cinematic' || preference === 'standard'
        ? !props.reducedMotion
        : model.width >= 768 && !props.reducedMotion;
  const [handles, setHandles] = useState<PreparedCar['materials'] | null>(null);

  const handlePrepared = useCallback((prepared: PreparedCar) => {
    setHandles(prepared.materials);
  }, []);

  return (
    <Canvas
      dpr={[1, 1]}
      shadows={false}
      frameloop="demand"
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={{ position: [-3.8, 2.0, 6.4], fov: 35, near: 0.1, far: 90 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.06;
      }}
      style={{ position: 'absolute', inset: 0 }}
      aria-hidden="true"
    >
      <color attach="background" args={['#04060e']} />
      <fog attach="fog" args={['#04060e', 11, 25]} />
      <StudioEnvironment resolution={128} accentColor={props.teamColor} />
      <TelemetryRig {...props} reflective={highFx} carHandles={handles} />
      <Suspense fallback={<F1Car livery={DEFAULT_LIVERY} />}>
        {model.mode === 'glb' ? (
          <SceneErrorBoundary fallback={<F1Car livery={DEFAULT_LIVERY} />}>
            <GlbCar
              key={modelPath}
              path={modelPath}
              lod="mobile"
              modelTitle={spec.title}
              frontFacing={spec.frontFacing}
              publishDiagnostics={false}
              onPrepared={handlePrepared}
            />
          </SceneErrorBoundary>
        ) : (
          <F1Car livery={DEFAULT_LIVERY} />
        )}
        <ContactShadows
          position={[0, 0.008, 0]}
          opacity={0.82}
          scale={8.8}
          blur={1.8}
          far={3}
          resolution={256}
          frames={1}
          color="#000000"
        />
      </Suspense>
      {highFx ? (
        <EffectComposer multisampling={0} enableNormalPass={false} frameBufferType={THREE.HalfFloatType}>
          <Bloom
            intensity={0.68}
            luminanceThreshold={1.24}
            luminanceSmoothing={0.2}
            mipmapBlur
            radius={0.74}
            resolutionScale={0.5}
          />
          <Vignette offset={0.3} darkness={0.52} eskil={false} blendFunction={BlendFunction.NORMAL} />
        </EffectComposer>
      ) : null}
    </Canvas>
  );
}
