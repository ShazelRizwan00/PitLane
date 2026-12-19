import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

const STREAMLINE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STREAMLINE_FRAGMENT = /* glsl */ `
  uniform float uPhase;
  uniform float uOpacity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    float headFade = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
    float flow = fract(vUv.x * 3.8 - uPhase);
    float pulse = smoothstep(0.12, 0.44, flow) * (1.0 - smoothstep(0.56, 0.92, flow));
    float intensity = (0.16 + pulse * 0.95) * headFade * uOpacity;
    vec3 color = mix(uColorA, uColorB, vUv.x);
    gl_FragColor = vec4(color * (1.05 + pulse * 0.85), intensity);
  }
`;

const PARTICLE_COUNT = 90;

interface StreakSeed {
  x: number;
  y: number;
  z: number;
  speedScale: number;
  lenScale: number;
}

/**
 * Visceral Wind-Tunnel Aerodynamic Flow & Particle System.
 *
 * - 12 sculpted aerodynamic ribbons tracing front wing wash, halo laminar flow,
 *   sidepod ground-effect venturi streams, and rear-wing DRS vortices.
 * - 90 high-velocity wind-tunnel particle streaks in a single InstancedMesh (1 draw call).
 * - Scroll-coupled when `windActive` is false (0 idle frames); animates continuously
 *   at 60fps when `windActive` is true.
 */
export function WindTunnelEffect({
  visible,
  windActive = false,
  phase = 0,
  colorA = '#1ec8ff',
  colorB = '#ff1e32',
  opacity = 0.42,
}: {
  visible: boolean;
  windActive?: boolean;
  phase?: number;
  colorA?: string;
  colorB?: string;
  opacity?: number;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const phaseRef = useRef(phase);
  const particlesRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const geometries = useMemo(() => {
    // [x0, y0, xMid, yMid, xRear, yRear]
    const halfTracks: [number, number, number, number, number, number][] = [
      [0.12, 0.24, 0.14, 1.12, 0.16, 1.02], // Nose → halo → airbox → rear wing top
      [0.32, 0.28, 0.42, 0.82, 0.28, 0.94], // Inner wing → cockpit shoulder → rear wing
      [0.54, 0.20, 0.68, 0.56, 0.46, 0.78], // Front wing mid → sidepod top → beam wing
      [0.78, 0.16, 0.92, 0.32, 0.62, 0.54], // Front wing endplate → floor edge outwash
      [0.24, 0.12, 0.48, 0.18, 0.34, 0.34], // Ground-effect floor venturi → diffuser upwash
      [0.88, 0.44, 0.98, 0.66, 0.74, 0.84], // Upper wheel wake → rear corner vortex
    ];

    const tubes: THREE.TubeGeometry[] = [];
    for (const [x0, y0, x1, y1, x2, y2] of halfTracks) {
      for (const sign of [-1, 1] as const) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sign * x0, y0, 3.25),
          new THREE.Vector3(sign * x0 * 1.05, y0 + 0.12, 1.95),
          new THREE.Vector3(sign * x1, y1, 0.25),
          new THREE.Vector3(sign * x1 * 0.9, y1 * 0.88, -1.25),
          new THREE.Vector3(sign * x2, y2, -3.25),
        ]);
        tubes.push(new THREE.TubeGeometry(curve, 48, 0.007, 4, false));
      }
    }
    return tubes;
  }, []);

  const seeds = useMemo<StreakSeed[]>(() => {
    const list: StreakSeed[] = [];
    for (let i = 0; i < PARTICLE_COUNT; i += 1) {
      // Deterministic pseudo-random distribution around the chassis envelope
      const a = Math.sin(i * 12.9898) * 43758.5453;
      const b = Math.sin(i * 78.233) * 19341.123;
      const c = Math.sin(i * 39.425) * 28411.719;
      const rx = a - Math.floor(a);
      const ry = b - Math.floor(b);
      const rz = c - Math.floor(c);
      list.push({
        x: (rx - 0.5) * 3.4,
        y: 0.14 + ry * 1.38,
        z: (rz - 0.5) * 7.6,
        speedScale: 0.8 + rx * 0.65,
        lenScale: 0.7 + ry * 0.85,
      });
    }
    return list;
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: STREAMLINE_VERTEX,
        fragmentShader: STREAMLINE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uPhase: { value: 0 },
          uOpacity: { value: opacity },
          uColorA: { value: new THREE.Color(colorA) },
          uColorB: { value: new THREE.Color(colorB) },
        },
      }),
    []
  );

  useEffect(() => {
    material.uniforms.uOpacity!.value = windActive ? 0.9 : opacity;
    (material.uniforms.uColorA!.value as THREE.Color).set(colorA);
    (material.uniforms.uColorB!.value as THREE.Color).set(colorB);
    if (visible) invalidate();
  }, [opacity, windActive, colorA, colorB, material, visible, invalidate]);

  useEffect(() => {
    if (!windActive) {
      phaseRef.current = phase;
      material.uniforms.uPhase!.value = phase;
      if (visible) invalidate();
    }
  }, [phase, windActive, visible, material, invalidate]);

  const floorGlowTexture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
      grad.addColorStop(0.0, 'rgba(30, 200, 255, 0)');
      grad.addColorStop(0.35, 'rgba(30, 200, 255, 0.16)');
      grad.addColorStop(0.68, 'rgba(30, 200, 255, 0.06)');
      grad.addColorStop(0.95, 'rgba(30, 200, 255, 0)');
      grad.addColorStop(1.0, 'rgba(30, 200, 255, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
  }, []);

  useEffect(() => {
    return () => {
      for (const geo of geometries) geo.dispose();
      material.dispose();
      floorGlowTexture?.dispose();
    };
  }, [geometries, material, floorGlowTexture]);

  useFrame((_, delta) => {
    if (!visible || !windActive) return;
    const dt = Math.min(delta, 0.08);
    phaseRef.current = (phaseRef.current + dt * 1.15) % 1000;
    material.uniforms.uPhase!.value = phaseRef.current;

    const inst = particlesRef.current;
    if (inst) {
      for (let i = 0; i < PARTICLE_COUNT; i += 1) {
        const s = seeds[i]!;
        s.z -= dt * 11.5 * s.speedScale;
        if (s.z < -3.9) s.z = 3.9;
        dummy.position.set(s.x, s.y, s.z);
        dummy.scale.set(1, 1, s.lenScale);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
    }

    invalidate();
  });

  if (!visible) return null;

  return (
    <group>
      {geometries.map((geometry, index) => (
        <mesh key={index} geometry={geometry} material={material} renderOrder={4} />
      ))}

      {windActive ? (
        <>
          <instancedMesh ref={particlesRef} args={[undefined, undefined, PARTICLE_COUNT]} renderOrder={5}>
            <boxGeometry args={[0.011, 0.011, 0.62]} />
            <meshBasicMaterial
              color="#1ec8ff"
              transparent
              opacity={0.55}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </instancedMesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, 0]} renderOrder={3}>
            <planeGeometry args={[5.8, 7.4]} />
            <meshBasicMaterial
              map={floorGlowTexture ?? undefined}
              transparent
              opacity={0.95}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </>
      ) : null}
    </group>
  );
}
