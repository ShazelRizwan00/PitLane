import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { CarShaderUniforms } from './carShaderFx';

const SCAN_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SCAN_FRAGMENT = /* glsl */ `
  uniform float uIntensity;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    float edgeX = smoothstep(0.0, 0.15, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
    float edgeY = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y));
    float grid = 0.25 + 0.75 * pow(sin(vUv.y * 44.0) * 0.5 + 0.5, 4.0);
    float alpha = edgeX * edgeY * grid * 0.34 * uIntensity;
    gl_FragColor = vec4(uColor * 1.45, alpha);
  }
`;

const SCAN_DURATION_SEC = 2.2;

/**
 * Volumetric holographic AI scan plane that sweeps along the car's Z-axis.
 * When `cinemaUniforms` is supplied, also drives the bodywork-reactive HDR
 * laser cut-line & micro-grid burned directly onto the 3D car carbon surface.
 */
export function LaserScanPlane({
  active,
  progress,
  triggerKey = 0,
  color = '#00e0be',
  cinemaUniforms,
}: {
  active: boolean;
  progress?: number;
  triggerKey?: number;
  color?: string;
  cinemaUniforms?: CarShaderUniforms;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const invalidate = useThree((state) => state.invalidate);
  const sweep = useRef({ running: false, elapsed: 0 });

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SCAN_VERTEX,
        fragmentShader: SCAN_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uIntensity: { value: 1 },
          uColor: { value: new THREE.Color(color) },
        },
      }),
    []
  );

  useEffect(() => {
    (material.uniforms.uColor!.value as THREE.Color).set(color);
    if (cinemaUniforms) cinemaUniforms.uScanColor.value.set(color);
    invalidate();
  }, [color, material, cinemaUniforms, invalidate]);

  useEffect(() => {
    return () => {
      if (cinemaUniforms) cinemaUniforms.uScanIntensity.value = 0;
      material.dispose();
    };
  }, [material, cinemaUniforms]);

  useEffect(() => {
    if (progress === undefined && active) {
      sweep.current = { running: true, elapsed: 0 };
      invalidate();
    } else if (!active && cinemaUniforms) {
      sweep.current.running = false;
      cinemaUniforms.uScanIntensity.value = 0;
      cinemaUniforms.uScanZ.value = 99;
    }
  }, [triggerKey, active, progress, cinemaUniforms, invalidate]);

  useEffect(() => {
    if (progress === undefined || !groupRef.current) return;
    const clamped = THREE.MathUtils.clamp(progress, 0, 1);
    const z = THREE.MathUtils.lerp(3.0, -3.0, clamped);
    groupRef.current.position.z = z;
    const envelope = Math.sin(clamped * Math.PI);
    const intensity = active ? Math.max(0.15, envelope) : 0;
    material.uniforms.uIntensity!.value = intensity;
    if (cinemaUniforms) {
      cinemaUniforms.uScanZ.value = z;
      cinemaUniforms.uScanIntensity.value = intensity;
    }
    if (active) invalidate();
  }, [progress, active, material, cinemaUniforms, invalidate]);

  useFrame((_, delta) => {
    if (progress !== undefined || !sweep.current.running || !groupRef.current) return;
    const dt = Math.min(delta, 0.1);
    sweep.current.elapsed += dt;
    const t = Math.min(1, sweep.current.elapsed / SCAN_DURATION_SEC);
    const eased = t * t * (3 - 2 * t);
    const z = THREE.MathUtils.lerp(3.05, -3.05, eased);
    const intensity = Math.sin(t * Math.PI) * 1.15;

    groupRef.current.position.z = z;
    material.uniforms.uIntensity!.value = intensity;
    if (cinemaUniforms) {
      cinemaUniforms.uScanZ.value = z;
      cinemaUniforms.uScanIntensity.value = intensity;
    }

    if (t >= 1) {
      sweep.current.running = false;
      material.uniforms.uIntensity!.value = 0;
      if (cinemaUniforms) {
        cinemaUniforms.uScanIntensity.value = 0;
        cinemaUniforms.uScanZ.value = 99;
      }
    } else {
      invalidate();
    }
  });

  if (!active && !sweep.current.running) return null;

  return (
    <group ref={groupRef} position={[0, 0.78, 3.05]}>
      <mesh material={material} renderOrder={5}>
        <planeGeometry args={[2.55, 1.56]} />
      </mesh>
      {/* Crisp floor laser line */}
      <mesh position={[0, -0.76, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
        <planeGeometry args={[2.65, 0.035]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.78}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
