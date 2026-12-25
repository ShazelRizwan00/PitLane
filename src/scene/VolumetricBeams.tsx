import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { TransitionFrame } from './carTransition';

const BEAM_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    vUv = uv;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BEAM_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewDir;

  void main() {
    // Vertical fade at both ends of the cone
    float vFade = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
    // Fresnel grazing attenuation so cone edges feel soft and volumetric
    float fresnel = pow(abs(dot(normalize(vNormal), normalize(vViewDir))), 1.75);
    float alpha = vFade * fresnel * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export interface BeamSpec {
  position: [number, number, number];
  rotation?: [number, number, number];
  topRadius?: number;
  bottomRadius?: number;
  height?: number;
  color: string;
  opacity?: number;
}

function SingleBeam({
  position,
  rotation = [0, 0, 0],
  topRadius = 0.25,
  bottomRadius = 2.6,
  height = 8.5,
  color,
  opacity = 0.12,
  transitionRef,
}: BeamSpec & { transitionRef?: RefObject<TransitionFrame> }) {
  const invalidate = useThree((state) => state.invalidate);
  const lastAppliedScale = useRef(1);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: BEAM_VERTEX,
        fragmentShader: BEAM_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uOpacity: { value: opacity },
        },
      }),
    []
  );

  useEffect(() => {
    (material.uniforms.uColor!.value as THREE.Color).set(color);
    const scale = transitionRef?.current.active ? transitionRef.current.beamScale : 1;
    material.uniforms.uOpacity!.value = opacity * scale;
    lastAppliedScale.current = scale;
  }, [color, opacity, material, transitionRef]);

  useEffect(() => {
    return () => material.dispose();
  }, [material]);

  useFrame(() => {
    const frame = transitionRef?.current;
    if (!frame) return;
    const scale = frame.active ? frame.beamScale : 1;
    if (Math.abs(scale - lastAppliedScale.current) > 0.002) {
      material.uniforms.uOpacity!.value = opacity * scale;
      lastAppliedScale.current = scale;
      if (frame.active) invalidate();
    }
  });

  return (
    <mesh position={position} rotation={rotation} material={material} renderOrder={2}>
      <cylinderGeometry args={[topRadius, bottomRadius, height, 28, 1, true]} />
    </mesh>
  );
}

/**
 * Atmospheric Fresnel-faded volumetric spotlight shafts.
 * Updates uniforms in place on car/era switch — zero shader recompilation.
 */
export function VolumetricBeams({
  beams,
  transitionRef,
}: {
  beams: BeamSpec[];
  transitionRef?: RefObject<TransitionFrame>;
}) {
  return (
    <group>
      {beams.map((beam, index) => (
        <SingleBeam key={index} {...beam} transitionRef={transitionRef} />
      ))}
    </group>
  );
}
