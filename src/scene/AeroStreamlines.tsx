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
    float headFade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
    float flow = fract(vUv.x * 3.4 - uPhase);
    float pulse = smoothstep(0.15, 0.45, flow) * (1.0 - smoothstep(0.55, 0.92, flow));
    float baseLine = 0.16;
    float intensity = (baseLine + pulse * 0.95) * headFade * uOpacity;
    vec3 color = mix(uColorA, uColorB, vUv.x);
    gl_FragColor = vec4(color * (1.1 + pulse * 0.8), intensity);
  }
`;

/**
 * Procedural wind-tunnel flow-viz streamlines over the normalized 5.6 m W17
 * (nose at +Z, rear wing at -Z, floor at y = 0).
 */
export function AeroStreamlines({
  visible,
  phase = 0,
  speed = 0,
  colorA = '#00e0be',
  colorB = '#e6c37a',
  opacity = 0.72,
}: {
  visible: boolean;
  phase?: number;
  speed?: number;
  colorA?: string;
  colorB?: string;
  opacity?: number;
}) {
  const invalidate = useThree((state) => state.invalidate);
  const phaseRef = useRef(phase);

  const geometries = useMemo(() => {
    const halfTracks: [number, number, number, number, number, number][] = [
      // [xStart, yFront, xMid, yPeak, xRear, yRear]
      [0.14, 0.24, 0.16, 1.12, 0.18, 0.98],
      [0.42, 0.22, 0.56, 0.68, 0.44, 0.92],
      [0.72, 0.18, 0.82, 0.42, 0.52, 0.72],
      [0.28, 0.34, 0.36, 0.88, 0.26, 0.44],
    ];

    const tubes: THREE.TubeGeometry[] = [];
    for (const [x0, y0, x1, y1, x2, y2] of halfTracks) {
      for (const sign of [-1, 1] as const) {
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sign * x0, y0, 3.15),
          new THREE.Vector3(sign * x0 * 1.05, y0 + 0.14, 1.95),
          new THREE.Vector3(sign * x1, y1, 0.25),
          new THREE.Vector3(sign * x1 * 0.88, y1 * 0.86, -1.25),
          new THREE.Vector3(sign * x2, y2, -3.15),
        ]);
        tubes.push(new THREE.TubeGeometry(curve, 54, 0.0075, 4, false));
      }
    }
    return tubes;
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
    material.uniforms.uOpacity!.value = opacity;
    (material.uniforms.uColorA!.value as THREE.Color).set(colorA);
    (material.uniforms.uColorB!.value as THREE.Color).set(colorB);
    invalidate();
  }, [opacity, colorA, colorB, material, invalidate]);

  useEffect(() => {
    if (speed <= 0) {
      phaseRef.current = phase;
      material.uniforms.uPhase!.value = phase;
      if (visible) invalidate();
    }
  }, [phase, speed, visible, material, invalidate]);

  useEffect(() => {
    return () => {
      for (const geo of geometries) geo.dispose();
      material.dispose();
    };
  }, [geometries, material]);

  useFrame((_, delta) => {
    if (!visible || speed <= 0) return;
    const dt = Math.min(delta, 0.1);
    phaseRef.current = (phaseRef.current + dt * speed) % 1000;
    material.uniforms.uPhase!.value = phaseRef.current;
    invalidate();
  });

  if (!visible) return null;

  return (
    <group>
      {geometries.map((geometry, index) => (
        <mesh key={index} geometry={geometry} material={material} renderOrder={4} />
      ))}
    </group>
  );
}
