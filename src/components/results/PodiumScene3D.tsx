import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

export interface PodiumPlinthSpec {
  position: 1 | 2 | 3;
  color: string;
}

function PlinthMesh({
  x,
  targetHeight,
  color,
  delay,
}: {
  x: number;
  targetHeight: number;
  color: string;
  delay: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const elapsedRef = useRef(0);
  const accentColor = useMemo(() => new THREE.Color(color || '#29b6ff'), [color]);

  useFrame((_state, delta) => {
    elapsedRef.current += Math.min(0.05, delta);
    const t = Math.max(0, Math.min(1, (elapsedRef.current - delay) / 0.95));
    // Smooth exponential ease-out rise in 2-1-3 order
    const eased = 1 - Math.pow(1 - t, 3);
    if (groupRef.current) {
      groupRef.current.position.y = -targetHeight * 1.15 * (1 - eased);
    }
  });

  const bodyMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#0a0f1d',
        roughness: 0.38,
        metalness: 0.55,
      }),
    []
  );
  useEffect(() => () => bodyMat.dispose(), [bodyMat]);

  return (
    <group ref={groupRef} position={[x, -targetHeight * 1.15, 0]}>
      {/* Dark architectural plinth */}
      <mesh position={[0, targetHeight / 2, 0]} material={bodyMat}>
        <boxGeometry args={[1.38, targetHeight, 1.05]} />
      </mesh>
      {/* Luminous team-colour crown rim */}
      <mesh position={[0, targetHeight + 0.025, 0]}>
        <boxGeometry args={[1.42, 0.05, 1.09]} />
        <meshBasicMaterial color={accentColor} />
      </mesh>
      {/* Soft spotlight cone descending onto plinth */}
      <mesh position={[0, targetHeight + 1.9, 0]}>
        <coneGeometry args={[1.05, 3.8, 28, 1, true]} />
        <meshBasicMaterial
          color={accentColor}
          transparent
          opacity={0.075}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      {/* Light disc on plinth surface */}
      <mesh position={[0, targetHeight + 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.46, 32]} />
        <meshBasicMaterial
          color={accentColor}
          transparent
          opacity={0.28}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export default function PodiumScene3D({
  specs,
  replayKey,
}: {
  specs: PodiumPlinthSpec[];
  replayKey: number;
}) {
  const p2 = specs.find((s) => s.position === 2);
  const p1 = specs.find((s) => s.position === 1);
  const p3 = specs.find((s) => s.position === 3);

  return (
    <Canvas
      key={replayKey}
      dpr={[1, 2]}
      camera={{ position: [0, 2.0, 5.6], fov: 36, near: 0.1, far: 40 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ background: '#04060e' }}
    >
      <color attach="background" args={['#04060e']} />
      <fog attach="fog" args={['#04060e', 6, 16]} />
      <ambientLight intensity={0.45} />
      <directionalLight position={[0, 6, 4]} intensity={1.1} color="#f3efe6" />
      <directionalLight position={[-4, 4, 2]} intensity={0.5} color={p2?.color ?? '#949db0'} />
      <directionalLight position={[4, 4, 2]} intensity={0.5} color={p3?.color ?? '#949db0'} />

      {/* Subtle reflective dark Parc Fermé floor */}
      <mesh position={[0, 0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[24, 16]} />
        <meshStandardMaterial color="#060913" roughness={0.28} metalness={0.72} />
      </mesh>

      {/* Rise order: P2 (left), P1 (center tallest), P3 (right) */}
      {p2 ? <PlinthMesh x={-1.75} targetHeight={1.12} color={p2.color} delay={0.12} /> : null}
      {p1 ? <PlinthMesh x={0} targetHeight={1.68} color={p1.color} delay={0.42} /> : null}
      {p3 ? <PlinthMesh x={1.75} targetHeight={0.86} color={p3.color} delay={0.72} /> : null}
    </Canvas>
  );
}
