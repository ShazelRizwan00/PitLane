import { ContactShadows } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ReflectiveFloor } from '@/scene/ReflectiveFloor';
import { StudioEnvironment } from '@/scene/StudioEnvironment';
import { VolumetricBeams, type BeamSpec } from '@/scene/VolumetricBeams';
import { useQualityPreference } from '@/scene/quality';

export interface HelmetDriverPin {
  id: string;
  code: string;
  number: number | null;
  points: number;
  color: string;
}

export interface DriversHeroScene3DProps {
  drivers: HelmetDriverPin[];
  activeDriverId: string;
  activeColor: string;
  activeNumber: string;
  reducedMotion?: boolean;
}

/** Procedural tileable 2x2 twill carbon-fibre weave textures (offline PBR). */
function buildCarbonTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const cCtx = colCanvas.getContext('2d')!;

  const rghCanvas = document.createElement('canvas');
  rghCanvas.width = size;
  rghCanvas.height = size;
  const rCtx = rghCanvas.getContext('2d')!;

  const bmpCanvas = document.createElement('canvas');
  bmpCanvas.width = size;
  bmpCanvas.height = size;
  const bCtx = bmpCanvas.getContext('2d')!;

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const ix = x / cell;
      const iy = y / cell;
      const diag = (ix + iy) % 4 < 2;

      // Albedo twill weave contrast
      const gradC = cCtx.createLinearGradient(x, y, x + cell, y + cell);
      if (diag) {
        gradC.addColorStop(0, '#0a0d14');
        gradC.addColorStop(0.5, '#1d2433');
        gradC.addColorStop(1, '#090c12');
      } else {
        gradC.addColorStop(0, '#141925');
        gradC.addColorStop(0.5, '#070a10');
        gradC.addColorStop(1, '#18202e');
      }
      cCtx.fillStyle = gradC;
      cCtx.fillRect(x, y, cell, cell);

      // Roughness map (glossy resin ridges vs satin troughs)
      rCtx.fillStyle = diag ? '#2b2b2b' : '#525252';
      rCtx.fillRect(x, y, cell, cell);

      // Bump map
      bCtx.fillStyle = diag ? '#c8c8c8' : '#424242';
      bCtx.fillRect(x, y, cell, cell);
    }
  }

  const setup = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 6);
    tex.anisotropy = 4;
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  return {
    map: setup(colCanvas, true),
    roughnessMap: setup(rghCanvas, false),
    bumpMap: setup(bmpCanvas, false),
  };
}

/** GPU-animated rising dust / carbon ember motes inside volumetric beams. */
function RisingEmbers({ color, count = 140 }: { color: string; count?: number }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const targetColor = useMemo(() => new THREE.Color(color), [color]);

  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    let s = 9001;
    const rand = () => {
      s = (s * 48271) % 2147483647;
      return s / 2147483647;
    };
    for (let i = 0; i < count; i += 1) {
      const ang = rand() * Math.PI * 2;
      const rad = 0.8 + rand() * 4.4;
      positions[i * 3] = Math.cos(ang) * rad;
      positions[i * 3 + 1] = rand() * 5.2;
      positions[i * 3 + 2] = Math.sin(ang) * rad;
      seeds[i] = rand();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    return geo;
  }, [count]);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(color) },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float aSeed;
          uniform float uTime;
          varying float vAlpha;
          void main() {
            vec3 p = position;
            float cycle = fract(p.y * 0.2 + uTime * (0.045 + aSeed * 0.04));
            p.y = cycle * 5.4;
            p.x += sin(uTime * 0.6 + aSeed * 18.0) * 0.16;
            p.z += cos(uTime * 0.5 + aSeed * 14.0) * 0.16;
            vAlpha = sin(cycle * 3.14159265) * (0.28 + 0.52 * aSeed);
            vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp((16.0 + aSeed * 18.0) / -mvPos.z, 1.5, 6.0);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float soft = smoothstep(0.5, 0.05, d);
            gl_FragColor = vec4(mix(vec3(0.95, 0.94, 0.9), uColor, 0.65), soft * vAlpha);
          }
        `,
      }),
    []
  );

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, delta) => {
    if (!matRef.current) return;
    matRef.current.uniforms.uTime!.value = state.clock.elapsedTime;
    (matRef.current.uniforms.uColor!.value as THREE.Color).lerp(
      targetColor,
      1 - Math.exp(-Math.min(0.05, delta) * 4)
    );
  });

  return (
    <points geometry={geometry}>
      <primitive ref={matRef} object={material} attach="material" />
    </points>
  );
}

/** Sculpted FIA 8860 Carbon-Fibre F1 Racing Helmet with dynamic team visor & stripes. */
function F1HelmetSculpture({ activeColor, reducedMotion }: { activeColor: string; reducedMotion?: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const targetAccent = useMemo(() => new THREE.Color(activeColor), [activeColor]);
  const currentAccent = useRef(new THREE.Color(activeColor));

  const visorMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const stripeMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const browMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const carbon = useMemo(() => buildCarbonTextures(), []);
  useEffect(() => {
    return () => {
      carbon.map.dispose();
      carbon.roughnessMap.dispose();
      carbon.bumpMap.dispose();
    };
  }, [carbon]);

  // Smooth aerodynamic F1 helmet shell geometry
  const shellGeo = useMemo(() => {
    const geo = new THREE.SphereGeometry(0.88, 64, 48);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      // Elongate slightly along Z (aero teardrop)
      if (z < 0) z *= 1.18;
      else z *= 1.04;

      // Subtle lateral narrowing near top temples
      const topTaper = y > 0 ? 1 - y * 0.08 : 1 + Math.min(0.1, -y * 0.06);
      x *= 0.94 * topTaper;

      // Flatten base rim cleanly
      if (y < -0.58) y = -0.58 + (y + 0.58) * 0.25;

      // Flatten chin front slightly
      if (z > 0.35 && y < 0.05 && y > -0.6) {
        z *= 1.08;
      }
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  useEffect(() => () => shellGeo.dispose(), [shellGeo]);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    currentAccent.current.lerp(targetAccent, 1 - Math.exp(-dt * 4.5));

    if (visorMatRef.current) {
      visorMatRef.current.color.copy(currentAccent.current).multiplyScalar(0.32).addScalar(0.05);
      visorMatRef.current.emissive.copy(currentAccent.current);
      visorMatRef.current.emissiveIntensity = 0.16;
    }
    if (stripeMatRef.current) {
      stripeMatRef.current.color.copy(currentAccent.current);
      stripeMatRef.current.emissive.copy(currentAccent.current);
      stripeMatRef.current.emissiveIntensity = 1.45;
    }
    if (browMatRef.current) {
      browMatRef.current.color.copy(currentAccent.current).multiplyScalar(1.65);
    }

    if (groupRef.current && !reducedMotion) {
      const t = state.clock.elapsedTime;
      groupRef.current.position.y = 1.24 + Math.sin(t * 0.95) * 0.045;
      // Gentle hero 3/4 showcase sweep + subtle pointer parallax
      const targetRotY = -0.32 + state.pointer.x * 0.38 + Math.sin(t * 0.35) * 0.12;
      const targetRotX = 0.06 - state.pointer.y * 0.16;
      groupRef.current.rotation.y += (targetRotY - groupRef.current.rotation.y) * (1 - Math.exp(-dt * 3.5));
      groupRef.current.rotation.x += (targetRotX - groupRef.current.rotation.x) * (1 - Math.exp(-dt * 3.5));
    }
  });

  return (
    <group ref={groupRef} position={[0, 1.24, 0]} rotation={[0.06, -0.32, 0]}>
      {/* Main Forged Carbon-Fibre Shell */}
      <mesh geometry={shellGeo} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#161b26"
          map={carbon.map}
          roughnessMap={carbon.roughnessMap}
          bumpMap={carbon.bumpMap}
          bumpScale={0.015}
          metalness={0.35}
          roughness={0.28}
          clearcoat={1.0}
          clearcoatRoughness={0.08}
        />
      </mesh>

      {/* Recessed Dark Visor Aperture Backing */}
      <mesh position={[0, 0.06, 0.18]} rotation={[0.04, 0, 0]}>
        <cylinderGeometry args={[0.84, 0.84, 0.42, 48, 1, true, -Math.PI * 0.36, Math.PI * 0.72]} />
        <meshStandardMaterial color="#020308" roughness={0.9} side={THREE.DoubleSide} />
      </mesh>

      {/* Curved Iridescent Mirror Visor Shield */}
      <mesh position={[0, 0.06, 0.215]} rotation={[0.04, 0, 0]}>
        <cylinderGeometry args={[0.835, 0.825, 0.39, 52, 1, true, -Math.PI * 0.355, Math.PI * 0.71]} />
        <meshPhysicalMaterial
          ref={visorMatRef}
          color={activeColor}
          metalness={0.96}
          roughness={0.05}
          clearcoat={1.0}
          clearcoatRoughness={0.03}
          iridescence={1.0}
          iridescenceIOR={1.48}
          iridescenceThicknessRange={[180, 520]}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Luminous Zylon Visor Brow Strip */}
      <mesh position={[0, 0.268, 0.22]} rotation={[0.04, 0, 0]}>
        <cylinderGeometry args={[0.848, 0.848, 0.042, 48, 1, true, -Math.PI * 0.36, Math.PI * 0.72]} />
        <meshBasicMaterial ref={browMatRef} color={activeColor} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>

      {/* Machined Titanium Visor Side Pivot Bolts */}
      {[-0.78, 0.78].map((x) => (
        <mesh key={x} position={[x, 0.06, 0.26]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.075, 0.075, 0.065, 24]} />
          <meshStandardMaterial color="#9aa4b8" metalness={0.9} roughness={0.22} />
        </mesh>
      ))}

      {/* Chin Aero Lip & Twin Intakes */}
      <mesh position={[0, -0.45, 0.79]} rotation={[0.25, 0, 0]}>
        <boxGeometry args={[0.56, 0.055, 0.22]} />
        <meshStandardMaterial color="#0b0f18" roughness={0.25} metalness={0.65} />
      </mesh>
      {[-0.2, 0.2].map((x) => (
        <mesh key={x} position={[x, -0.34, 0.84]}>
          <boxGeometry args={[0.14, 0.04, 0.06]} />
          <meshStandardMaterial color="#020307" roughness={0.9} />
        </mesh>
      ))}

      {/* Sweeping Team-Colour Crown Racing Stripes */}
      {[-0.14, 0.14].map((x) => (
        <mesh key={x} position={[x, 0.0, -0.05]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.892, 0.022, 12, 64, Math.PI * 0.92]} />
          <meshStandardMaterial
            ref={x < 0 ? stripeMatRef : undefined}
            color={activeColor}
            emissive={activeColor}
            emissiveIntensity={1.45}
            roughness={0.2}
            toneMapped={false}
          />
        </mesh>
      ))}
      {/* Second stripe shares material color via separate ref sync */}
      <mesh position={[0, 0.0, -0.05]} rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[0.898, 0.011, 10, 64, Math.PI * 0.88]} />
        <meshBasicMaterial color="#f3efe6" transparent opacity={0.8} />
      </mesh>

      {/* Rear Carbon Aero Spoiler Wing */}
      <group position={[0, 0.24, -0.88]} rotation={[0.32, 0, 0]}>
        <mesh>
          <boxGeometry args={[0.92, 0.05, 0.34]} />
          <meshPhysicalMaterial
            color="#0e131e"
            map={carbon.map}
            roughness={0.22}
            metalness={0.45}
            clearcoat={1.0}
          />
        </mesh>
        {/* Spoiler trailing edge accent */}
        <mesh position={[0, 0.028, -0.155]}>
          <boxGeometry args={[0.9, 0.016, 0.028]} />
          <meshBasicMaterial color={activeColor} toneMapped={false} />
        </mesh>
      </group>

      {/* Twin Crown Aero Cooling Ducts */}
      {[-0.22, 0.22].map((x) => (
        <mesh key={x} position={[x, 0.78, -0.18]} rotation={[0.36, 0, 0]}>
          <boxGeometry args={[0.13, 0.08, 0.38]} />
          <meshStandardMaterial color="#0b0f18" roughness={0.3} metalness={0.6} />
        </mesh>
      ))}

      {/* Lower Collar Neck Ring */}
      <mesh position={[0, -0.58, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.66, 0.055, 16, 48]} />
        <meshStandardMaterial color="#060911" roughness={0.75} metalness={0.15} />
      </mesh>
    </group>
  );
}

/** Interactive 3D Championship Halo Ring displaying all 25 drivers as glowing point monoliths. */
function ChampionshipRing({
  drivers,
  activeDriverId,
  activeColor,
}: {
  drivers: HelmetDriverPin[];
  activeDriverId: string;
  activeColor: string;
}) {
  const ringRef = useRef<THREE.Group>(null);
  const innerLineMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const targetAccent = useMemo(() => new THREE.Color(activeColor), [activeColor]);
  const currentAccent = useRef(new THREE.Color(activeColor));

  const maxPts = Math.max(1, ...drivers.map((d) => d.points));
  const activeIdx = Math.max(
    0,
    drivers.findIndex((d) => d.id === activeDriverId)
  );
  const count = Math.max(1, drivers.length);
  const ringRadius = 2.38;

  // Target rotation brings the active driver's spire squarely to the front-right showcase slot
  const targetRotY = -(activeIdx / count) * Math.PI * 2 + 0.35;

  useFrame((_state, delta) => {
    const dt = Math.min(0.05, delta);
    currentAccent.current.lerp(targetAccent, 1 - Math.exp(-dt * 4.5));
    if (innerLineMatRef.current) {
      innerLineMatRef.current.color.copy(currentAccent.current).multiplyScalar(1.35);
    }
    if (ringRef.current) {
      // Shortest-angle damped rotation
      let diff = targetRotY - ringRef.current.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ringRef.current.rotation.y += diff * (1 - Math.exp(-dt * 4.2));
    }
  });

  return (
    <group position={[0, 0.72, 0]} rotation={[0.16, 0, -0.07]}>
      <group ref={ringRef}>
        {/* Outer Brushed Titanium Orbital Ring */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[ringRadius, 0.032, 16, 96]} />
          <meshStandardMaterial color="#192136" metalness={0.85} roughness={0.28} />
        </mesh>

        {/* Inner Luminous Telemetry Track */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[ringRadius - 0.16, 0.009, 10, 96]} />
          <meshBasicMaterial ref={innerLineMatRef} color={activeColor} toneMapped={false} />
        </mesh>

        {/* All 25 Real Points Light Spires */}
        {drivers.map((drv, idx) => {
          const angle = (idx / count) * Math.PI * 2;
          const x = Math.sin(angle) * ringRadius;
          const z = Math.cos(angle) * ringRadius;
          const isActive = drv.id === activeDriverId;
          const h = 0.1 + (Math.max(0, drv.points) / maxPts) * 0.88;
          return (
            <group key={drv.id} position={[x, 0, z]} rotation={[0, angle, 0]}>
              <mesh position={[0, h / 2 + 0.03, 0]}>
                <boxGeometry args={[isActive ? 0.072 : 0.042, h, isActive ? 0.072 : 0.042]} />
                <meshStandardMaterial
                  color={isActive ? '#f3efe6' : drv.color}
                  emissive={drv.color}
                  emissiveIntensity={isActive ? 2.4 : 0.95}
                  roughness={0.2}
                  toneMapped={false}
                />
              </mesh>
              {isActive ? (
                <mesh position={[0, h + 0.11, 0]}>
                  <sphereGeometry args={[0.055, 16, 16]} />
                  <meshBasicMaterial color="#f3efe6" toneMapped={false} />
                </mesh>
              ) : null}
            </group>
          );
        })}
      </group>
    </group>
  );
}

function CathedralRig({
  activeColor,
  drivers,
  activeDriverId,
  reducedMotion,
  highFx,
}: DriversHeroScene3DProps & { highFx: boolean }) {
  const { camera } = useThree();

  const beams = useMemo<BeamSpec[]>(
    () => [
      {
        position: [-2.8, 4.2, -1.6],
        rotation: [0.18, 0, -0.34],
        topRadius: 0.2,
        bottomRadius: 2.3,
        height: 8.6,
        color: activeColor,
        opacity: 0.14,
      },
      {
        position: [2.6, 4.4, -1.8],
        rotation: [0.16, 0, 0.32],
        topRadius: 0.22,
        bottomRadius: 2.4,
        height: 8.8,
        color: '#dce8ff',
        opacity: 0.095,
      },
      {
        position: [0, 4.6, 0.4],
        rotation: [0.05, 0, 0],
        topRadius: 0.3,
        bottomRadius: 2.0,
        height: 7.4,
        color: activeColor,
        opacity: 0.09,
      },
    ],
    [activeColor]
  );

  useFrame((state, delta) => {
    if (reducedMotion) return;
    const dt = Math.min(0.05, delta);
    const tx = state.pointer.x * 0.42;
    const ty = 1.65 - state.pointer.y * 0.18;
    camera.position.x += (tx - camera.position.x) * (1 - Math.exp(-dt * 2.5));
    camera.position.y += (ty - camera.position.y) * (1 - Math.exp(-dt * 2.5));
    camera.lookAt(0, 1.02, 0);
  });

  return (
    <>
      <color attach="background" args={['#04060e']} />
      <fog attach="fog" args={['#04060e', 7.5, 19]} />
      <StudioEnvironment resolution={highFx ? 128 : 64} accentColor={activeColor} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[2, 6, 4]} intensity={1.35} color="#f3efe6" />
      <pointLight position={[-2.5, 2.2, 2.5]} intensity={12} distance={10} color={activeColor} />
      <pointLight position={[2.8, 1.8, -1.8]} intensity={8} distance={9} color={activeColor} />

      <VolumetricBeams beams={beams} />
      <RisingEmbers color={activeColor} count={highFx ? 140 : 60} />

      <F1HelmetSculpture activeColor={activeColor} reducedMotion={reducedMotion} />
      <ChampionshipRing drivers={drivers} activeDriverId={activeDriverId} activeColor={activeColor} />

      <ReflectiveFloor
        reflective={highFx}
        radius={26}
        color="#03050c"
        poolColor={activeColor}
        resolution={highFx ? 256 : 128}
      />
      <ContactShadows position={[0, 0.015, 0]} opacity={0.55} scale={8} blur={2.4} far={3} color="#000000" />
    </>
  );
}

export default function DriversHeroScene3D(props: DriversHeroScene3DProps) {
  const { preference } = useQualityPreference();
  const highFx =
    preference === 'reduced' || props.reducedMotion
      ? false
      : preference === 'cinematic' || preference === 'standard'
        ? true
        : typeof window !== 'undefined' && window.innerWidth >= 768;

  return (
    <Canvas
      dpr={highFx ? [1, 2] : [1, 1.25]}
      camera={{ position: [0, 1.65, 5.15], fov: 38, near: 0.1, far: 45 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ background: '#04060e' }}
    >
      <CathedralRig {...props} highFx={highFx} />
      {highFx ? (
        <EffectComposer multisampling={0} enableNormalPass={false} frameBufferType={THREE.HalfFloatType}>
          <Bloom mipmapBlur luminanceThreshold={0.82} intensity={0.72} />
          <Vignette eskil={false} offset={0.22} darkness={0.75} />
        </EffectComposer>
      ) : null}
    </Canvas>
  );
}
