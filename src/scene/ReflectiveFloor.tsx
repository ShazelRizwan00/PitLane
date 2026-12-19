import { useMemo } from 'react';
import * as THREE from 'three';

/**
 * Single-pass studio carbon-asphalt stage floor.
 *
 * Replaces double-render `MeshReflectorMaterial` (which rasterized the entire
 * 3D car twice per frame + multi-pass Kawase blur) with a zero-overhead dark
 * brushed carbon floor + subtle additive spotlight pool.
 */
export function ReflectiveFloor({
  reflective,
  radius = 28,
  color = '#050812',
}: {
  reflective: boolean;
  radius?: number;
  color?: string;
}) {
  const poolTex = useMemo(() => {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(
        size / 2,
        size / 2,
        size * 0.04,
        size / 2,
        size / 2,
        size * 0.5
      );
      grad.addColorStop(0, 'rgba(30, 200, 255, 0.22)');
      grad.addColorStop(0.45, 'rgba(255, 30, 50, 0.09)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
    const tex = new THREE.CanvasTexture(canvas);
    return tex;
  }, []);

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]} receiveShadow={reflective}>
        <circleGeometry args={[radius, 64]} />
        <meshStandardMaterial color={color} roughness={0.78} metalness={0.28} />
      </mesh>
      {reflective ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
          <circleGeometry args={[4.8, 48]} />
          <meshBasicMaterial
            map={poolTex}
            transparent
            opacity={0.55}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ) : null}
    </group>
  );
}
