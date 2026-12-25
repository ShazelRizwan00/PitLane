import { MeshReflectorMaterial } from '@react-three/drei';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

/**
 * Rain-slicked wet obsidian asphalt floor with real-time planar reflections.
 *
 * Uses procedural 256×256 roughness/puddle and micro-grain normal textures on
 * desktop (`reflective = true`) so reflections break up organically like damp
 * tarmac beneath a Formula 1 wind-tunnel cathedral. Falls back cleanly to a
 * zero-overhead dark brushed carbon plane on mobile / reduced tiers.
 */
export function ReflectiveFloor({
  reflective,
  radius = 30,
  color = '#03050c',
  poolColor = '#1ec8ff',
  resolution = 256,
}: {
  reflective: boolean;
  radius?: number;
  color?: string;
  poolColor?: string;
  resolution?: number;
}) {
  const { roughnessMap, normalMap, poolTex, normalScale } = useMemo(() => {
    const size = 256;

    // 1) Procedural rain-slicked puddle roughness variation (0.18..0.52)
    const rCanvas = document.createElement('canvas');
    rCanvas.width = size;
    rCanvas.height = size;
    const rCtx = rCanvas.getContext('2d');
    if (rCtx) {
      const img = rCtx.createImageData(size, size);
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const idx = (y * size + x) * 4;
          const u = (x / size) * Math.PI * 2;
          const v = (y / size) * Math.PI * 2;
          // Tileable periodic multi-frequency damp asphalt patches
          const n1 = Math.sin(u * 2 + Math.cos(v * 2) * 1.4) * 0.5 + 0.5;
          const n2 = Math.cos(v * 3 - Math.sin(u * 3) * 1.1) * 0.5 + 0.5;
          const grain = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
          const g = grain - Math.floor(grain);
          const patch = n1 * 0.45 + n2 * 0.35 + g * 0.2;
          // Smooth velvety dark obsidian variation (148..190 ≈ 0.58..0.75 roughness)
          const val = Math.round(148 + patch * 42);
          img.data[idx] = val;
          img.data[idx + 1] = val;
          img.data[idx + 2] = val;
          img.data[idx + 3] = 255;
        }
      }
      rCtx.putImageData(img, 0, 0);
    }
    const rTex = new THREE.CanvasTexture(rCanvas);
    rTex.wrapS = THREE.RepeatWrapping;
    rTex.wrapT = THREE.RepeatWrapping;
    rTex.repeat.set(22, 22);

    // 2) Procedural subtle tarmac micro-grain normal map
    const nCanvas = document.createElement('canvas');
    nCanvas.width = size;
    nCanvas.height = size;
    const nCtx = nCanvas.getContext('2d');
    if (nCtx) {
      const img = nCtx.createImageData(size, size);
      for (let y = 0; y < size; y += 1) {
        for (let x = 0; x < size; x += 1) {
          const idx = (y * size + x) * 4;
          const s1 = Math.sin(x * 19.31 + y * 47.17) * 43758.5453;
          const s2 = Math.sin(x * 37.73 - y * 29.11) * 28411.719;
          const gx = (s1 - Math.floor(s1) - 0.5) * 6;
          const gy = (s2 - Math.floor(s2) - 0.5) * 6;
          img.data[idx] = Math.round(128 + gx);
          img.data[idx + 1] = Math.round(128 + gy);
          img.data[idx + 2] = 255;
          img.data[idx + 3] = 255;
        }
      }
      nCtx.putImageData(img, 0, 0);
    }
    const nTex = new THREE.CanvasTexture(nCanvas);
    nTex.wrapS = THREE.RepeatWrapping;
    nTex.wrapT = THREE.RepeatWrapping;
    nTex.repeat.set(22, 22);

    // 3) Soft additive spotlight pool beneath the car
    const pCanvas = document.createElement('canvas');
    pCanvas.width = size;
    pCanvas.height = size;
    const pCtx = pCanvas.getContext('2d');
    if (pCtx) {
      const grad = pCtx.createRadialGradient(
        size / 2,
        size / 2,
        size * 0.04,
        size / 2,
        size / 2,
        size * 0.5
      );
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
      grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.1)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      pCtx.fillStyle = grad;
      pCtx.fillRect(0, 0, size, size);
    }
    const pTex = new THREE.CanvasTexture(pCanvas);

    return {
      roughnessMap: rTex,
      normalMap: nTex,
      poolTex: pTex,
      normalScale: new THREE.Vector2(0.04, 0.04),
    };
  }, []);

  useEffect(() => {
    return () => {
      roughnessMap.dispose();
      normalMap.dispose();
      poolTex.dispose();
    };
  }, [roughnessMap, normalMap, poolTex]);

  return (
    <group>
      {reflective ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
          <planeGeometry args={[radius * 2, radius * 2]} />
          <MeshReflectorMaterial
            resolution={resolution}
            blur={[220, 72]}
            mixBlur={0.92}
            mixStrength={0.76}
            mixContrast={1.04}
            roughness={0.58}
            roughnessMap={roughnessMap}
            normalMap={normalMap}
            normalScale={normalScale}
            metalness={0.24}
            mirror={0.44}
            depthScale={0}
            color={color}
          />
        </mesh>
      ) : (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
          <circleGeometry args={[radius, 64]} />
          <meshStandardMaterial color="#050812" roughness={0.78} metalness={0.28} />
        </mesh>
      )}

      {reflective ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
          <circleGeometry args={[5.4, 56]} />
          <meshBasicMaterial
            map={poolTex}
            color={poolColor}
            transparent
            opacity={0.34}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      ) : null}
    </group>
  );
}
