import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows } from '@react-three/drei';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import * as THREE from 'three';
import { GlbCar, SceneErrorBoundary } from './carAsset';
import { F1Car } from './F1Car';
import { LaserScanPlane } from './LaserScanPlane';
import { DEFAULT_LIVERY } from './livery';
import { CAR_ROSTER, DEFAULT_CAR_ID, carPathFor, useCarModel, type CarId } from './modelMode';
import { useQualityPreference } from './quality';
import { ReflectiveFloor } from './ReflectiveFloor';
import { StudioEnvironment } from './StudioEnvironment';
import { VolumetricBeams, type BeamSpec } from './VolumetricBeams';

const SCRATCH_VEC = new THREE.Vector3();
const SCRATCH_SPH = new THREE.Spherical();

function ChamberRig({
  accentColor,
  scanTrigger,
  reducedMotion,
  reflective,
}: {
  accentColor: string;
  scanTrigger: number;
  reducedMotion: boolean;
  reflective: boolean;
}) {
  const { camera, gl, invalidate } = useThree();
  const rimLight = useRef<THREE.SpotLight>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const currentColor = useRef(new THREE.Color(accentColor));
  const targetColor = useRef(new THREE.Color(accentColor));
  const dragging = useRef(false);
  const lastPointer = useRef({ x: 0, y: 0 });
  const orbit = useRef({ azimuth: 0.44, polar: 0.14 });
  const orbitGoal = useRef({ azimuth: 0.44, polar: 0.14 });

  useEffect(() => {
    targetColor.current.set(accentColor);
    invalidate();
  }, [accentColor, invalidate]);

  useEffect(() => {
    invalidate();
  }, [scanTrigger, invalidate]);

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
      orbitGoal.current.azimuth = THREE.MathUtils.clamp(orbitGoal.current.azimuth - dx * 0.006, -1.4, 1.4);
      orbitGoal.current.polar = THREE.MathUtils.clamp(orbitGoal.current.polar + dy * 0.004, -0.08, 0.45);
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

    SCRATCH_SPH.set(7.6, Math.PI / 2 - 0.22 - orbit.current.polar, orbit.current.azimuth);
    SCRATCH_VEC.setFromSpherical(SCRATCH_SPH).add(new THREE.Vector3(0, 0.52, 0));
    camera.position.copy(SCRATCH_VEC);
    camera.lookAt(0, 0.52, 0);

    currentColor.current.lerp(targetColor.current, damp);
    if (rimLight.current) rimLight.current.color.copy(currentColor.current);
    if (ringMat.current) ringMat.current.color.copy(currentColor.current).multiplyScalar(1.45);

    const colorDiff =
      Math.abs(currentColor.current.r - targetColor.current.r) +
      Math.abs(currentColor.current.g - targetColor.current.g) +
      Math.abs(currentColor.current.b - targetColor.current.b);
    const orbitDiff =
      Math.abs(orbitGoal.current.azimuth - orbit.current.azimuth) +
      Math.abs(orbitGoal.current.polar - orbit.current.polar);

    if (colorDiff > 0.004 || orbitDiff > 0.001) {
      invalidate();
    }
  });

  const goldRing = useMemo(() => new THREE.Color('#ffd000').multiplyScalar(1.25), []);
  const cyanRing = useMemo(() => new THREE.Color('#1ec8ff').multiplyScalar(1.3), []);

  const beams = useMemo<BeamSpec[]>(
    () => [
      {
        position: [-2.0, 3.9, 1.4],
        rotation: [0.12, 0, 0.28],
        topRadius: 0.28,
        bottomRadius: 2.3,
        height: 8.2,
        color: '#1ec8ff',
        opacity: 0.1,
      },
      {
        position: [2.0, 3.9, -1.6],
        rotation: [-0.14, 0, -0.28],
        topRadius: 0.28,
        bottomRadius: 2.3,
        height: 8.2,
        color: '#ff1e32',
        opacity: 0.1,
      },
    ],
    []
  );

  return (
    <>
      <ambientLight intensity={0.22} />
      <hemisphereLight args={['#dce8ff', '#04060e', 0.28]} />
      <spotLight
        position={[4.8, 5.8, 4.6]}
        angle={0.54}
        penumbra={0.95}
        intensity={120}
        color="#fff6e0"
        decay={1.45}
        distance={30}
      />
      <spotLight
        ref={rimLight}
        position={[-4.8, 3.2, -5.6]}
        angle={0.7}
        penumbra={1}
        intensity={125}
        color={accentColor}
        decay={1.5}
        distance={26}
      />

      <ReflectiveFloor reflective={reflective} radius={22} color="#050812" />
      {reflective ? <VolumetricBeams beams={beams} /> : null}

      {/* Holographic AI data plinth & concentric tilted orbital telemetry rings */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, 0]}>
        <ringGeometry args={[3.04, 3.07, 96]} />
        <meshBasicMaterial ref={ringMat} color={accentColor} transparent opacity={0.56} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2 + 0.05, 0.1, 0]} position={[0, 0.14, 0]}>
        <ringGeometry args={[3.32, 3.34, 96]} />
        <meshBasicMaterial color={goldRing} transparent opacity={0.38} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2 - 0.04, -0.08, 0]} position={[0, 0.26, 0]}>
        <ringGeometry args={[3.56, 3.575, 96]} />
        <meshBasicMaterial color={cyanRing} transparent opacity={0.3} side={THREE.DoubleSide} />
      </mesh>

      <LaserScanPlane active={!reducedMotion} triggerKey={scanTrigger} color="#1ec8ff" />
    </>
  );
}

export interface AiChamberSceneProps {
  carId?: CarId;
  accentColor?: string;
  scanTrigger?: number;
  xray?: boolean;
  reducedMotion?: boolean;
}

/**
 * Setpiece 2 — Full-Bleed Solo Red Bull AI Neural Telemetry Chamber.
 * Uses mobile LOD and DPR 1 for locked 60fps on normal devices.
 */
export default function AiChamberScene({
  carId = DEFAULT_CAR_ID,
  accentColor = '#1ec8ff',
  scanTrigger = 0,
  xray = false,
  reducedMotion = false,
}: AiChamberSceneProps) {
  const model = useCarModel();
  const { preference } = useQualityPreference();
  const spec = CAR_ROSTER[carId];
  const modelPath = carPathFor(carId, 'mobile');
  const highFx =
    preference === 'reduced'
      ? false
      : preference === 'cinematic' || preference === 'standard'
        ? !reducedMotion
        : model.width >= 768 && !reducedMotion;

  return (
    <Canvas
      dpr={[1, 1]}
      shadows={false}
      frameloop="demand"
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      camera={{ position: [4.2, 2.0, 6.8], fov: 35, near: 0.1, far: 90 }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.08;
      }}
      style={{ position: 'absolute', inset: 0 }}
      aria-hidden="true"
    >
      <color attach="background" args={['#04060e']} />
      <fog attach="fog" args={['#04060e', 11, 25]} />
      <StudioEnvironment resolution={128} accentColor={accentColor} />
      <ChamberRig
        accentColor={accentColor}
        scanTrigger={scanTrigger}
        reducedMotion={reducedMotion}
        reflective={highFx}
      />
      <Suspense fallback={<F1Car livery={DEFAULT_LIVERY} />}>
        {model.mode === 'glb' ? (
          <SceneErrorBoundary fallback={<F1Car livery={DEFAULT_LIVERY} />}>
            <GlbCar
              key={modelPath}
              path={modelPath}
              lod="mobile"
              modelTitle={spec.title}
              frontFacing={spec.frontFacing}
              xray={xray}
              xrayAccentColor={accentColor}
              publishDiagnostics={false}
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
            intensity={0.66}
            luminanceThreshold={1.24}
            luminanceSmoothing={0.2}
            mipmapBlur
            radius={0.72}
            resolutionScale={0.5}
          />
          <Vignette offset={0.28} darkness={0.52} eskil={false} blendFunction={BlendFunction.NORMAL} />
        </EffectComposer>
      ) : null}
    </Canvas>
  );
}
