import { useMemo } from 'react';
import * as THREE from 'three';
import { RoundedBox } from '@react-three/drei';
import { createLiveryTexture, type LiverySpec } from './livery';

const FRONT_AXLE_Z = 1.72;
const REAR_AXLE_Z = -1.62;
const FRONT_WHEEL_RADIUS = 0.29;
const REAR_WHEEL_RADIUS = 0.31;

interface WheelProps {
  x: number;
  z: number;
  radius: number;
  width: number;
  accent: string;
}

function Wheel({ x, z, radius, width, accent }: WheelProps) {
  const spokes = useMemo(() => Array.from({ length: 6 }, (_, index) => (index / 6) * Math.PI * 2), []);

  return (
    <group position={[x, radius, z]} rotation={[0, 0, Math.PI / 2]}>
      {/* Tyre */}
      <mesh castShadow receiveShadow>
        <cylinderGeometry args={[radius, radius, width, 48, 1]} />
        <meshStandardMaterial color="#0c0c10" roughness={0.92} metalness={0.04} />
      </mesh>

      {/* Both faces: rim barrel, spokes, hub, accent ring */}
      {[1, -1].map((side) => (
        <group key={side} position={[0, side * (width / 2 + 0.002), 0]}>
          <mesh>
            <cylinderGeometry args={[radius * 0.67, radius * 0.67, 0.02, 40]} />
            <meshStandardMaterial color="#15151b" roughness={0.5} metalness={0.6} />
          </mesh>
          {spokes.map((angle, index) => (
            <mesh key={index} rotation={[0, angle, 0]} position={[0, side * 0.008, 0]}>
              <boxGeometry args={[radius * 0.72, 0.012, radius * 0.1]} />
              <meshStandardMaterial color="#c6cad2" roughness={0.3} metalness={0.92} />
            </mesh>
          ))}
          <mesh position={[0, side * 0.012, 0]}>
            <cylinderGeometry args={[radius * 0.16, radius * 0.16, 0.05, 20]} />
            <meshStandardMaterial color={accent} roughness={0.3} metalness={0.8} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, side * 0.006, 0]}>
            <ringGeometry args={[radius * 0.7, radius * 0.76, 48]} />
            <meshStandardMaterial color={accent} side={THREE.DoubleSide} roughness={0.45} metalness={0.3} />
          </mesh>
        </group>
      ))}

      {/* Inboard brake duct */}
      <mesh position={[0, -width * 0.54, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius * 0.42, radius * 0.5, 0.1, 24]} />
        <meshStandardMaterial color="#191920" roughness={0.75} metalness={0.2} />
      </mesh>
    </group>
  );
}

interface StrutProps {
  from: [number, number, number];
  to: [number, number, number];
  radius?: number;
}

/** Thin suspension arm between two points in car space. */
function Strut({ from, to, radius = 0.014 }: StrutProps) {
  const { position, quaternion, length } = useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const direction = new THREE.Vector3().subVectors(end, start);
    const mid = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.clone().normalize()
    );
    return { position: mid, quaternion: quat, length: direction.length() };
  }, [from, to]);

  return (
    <mesh position={position} quaternion={quaternion} castShadow>
      <cylinderGeometry args={[radius, radius, length, 6]} />
      <meshStandardMaterial color="#0c0c11" roughness={0.55} metalness={0.45} />
    </mesh>
  );
}

/**
 * Procedural 2026-spec car.
 *
 * Primitive-built so it ships with zero licensed assets and can be re-skinned
 * per constructor. Proportions follow the current silhouette: narrow tub, low
 * nose, wide floor, high rear wing, covered wheels.
 */
export function F1Car({ livery }: { livery: LiverySpec }) {
  const topDecal = useMemo(() => createLiveryTexture(livery, 'top'), [livery]);
  const sideDecal = useMemo(() => createLiveryTexture(livery, 'side'), [livery]);

  // Team colour is a tint on dark carbon, not a solid paint: keeps the car
  // reading as premium machinery instead of a plastic toy.
  const bodyMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(livery.primary).multiplyScalar(0.55),
        roughness: 0.19,
        metalness: 0.72,
        clearcoat: 1,
        clearcoatRoughness: 0.06,
      }),
    [livery.primary]
  );

  const carbonMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color('#08080b'),
        roughness: 0.46,
        metalness: 0.38,
        clearcoat: 0.8,
        clearcoatRoughness: 0.2,
      }),
    []
  );

  const accentMaterial = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(livery.accent), roughness: 0.28, metalness: 0.45, clearcoat: 1 }),
    [livery.accent]
  );

  const secondaryMaterial = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: new THREE.Color(livery.secondary), roughness: 0.35, metalness: 0.4, clearcoat: 0.9 }),
    [livery.secondary]
  );

  const decalMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        map: topDecal,
        transparent: true,
        roughness: 0.4,
        metalness: 0.15,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    [topDecal]
  );

  const sideDecalMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        map: sideDecal,
        transparent: true,
        roughness: 0.4,
        metalness: 0.15,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    [sideDecal]
  );

  return (
    <group>
      {/* Floor edge + diffuser */}
      <RoundedBox args={[1.38, 0.045, 3.5]} radius={0.02} smoothness={2} position={[0, 0.07, -0.15]} castShadow receiveShadow material={carbonMaterial} />
      <mesh position={[0, 0.18, -2.0]} rotation={[0.34, 0, 0]} castShadow>
        <boxGeometry args={[1.1, 0.26, 0.46]} />
        <primitive object={carbonMaterial} attach="material" />
      </mesh>
      <mesh position={[0, 0.14, -1.92]} rotation={[0.34, 0, 0]}>
        <boxGeometry args={[1.02, 0.02, 0.36]} />
        <primitive object={accentMaterial} attach="material" />
      </mesh>

      {/* Floor fences */}
      {[-1, 1].map((side) => (
        <mesh key={`fence-${side}`} position={[side * 0.76, 0.11, -0.3]}>
          <boxGeometry args={[0.03, 0.11, 2.8]} />
          <primitive object={carbonMaterial} attach="material" />
        </mesh>
      ))}

      {/* Monocoque tub */}
      <RoundedBox args={[0.68, 0.4, 2.05]} radius={0.13} smoothness={4} position={[0, 0.36, 0.32]} castShadow receiveShadow material={bodyMaterial} />
      {/* Cockpit opening */}
      <RoundedBox args={[0.5, 0.1, 0.72]} radius={0.05} smoothness={3} position={[0, 0.55, 0.1]} material={carbonMaterial} />
      {/* Cockpit surround / headrest */}
      <RoundedBox args={[0.4, 0.12, 0.3]} radius={0.04} smoothness={3} position={[0, 0.55, 0.52]} material={bodyMaterial} />

      {/* Nose cone */}
      <mesh position={[0, 0.33, 2.15]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.17, 1.5, 32]} />
        <primitive object={bodyMaterial} attach="material" />
      </mesh>
      {/* Nose underside */}
      <mesh position={[0, 0.24, 2.15]}>
        <boxGeometry args={[0.24, 0.025, 1.42]} />
        <primitive object={carbonMaterial} attach="material" />
      </mesh>
      {/* Nose tip */}
      <mesh position={[0, 0.33, 2.9]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0, 0.05, 0.14, 24]} />
        <primitive object={accentMaterial} attach="material" />
      </mesh>

      {/* Front wing pylons tie the wing to the nose */}
      {[-1, 1].map((side) => (
        <mesh key={`pylon-${side}`} position={[side * 0.09, 0.18, 2.72]} rotation={[0.18, 0, 0]} castShadow>
          <boxGeometry args={[0.035, 0.2, 0.34]} />
          <primitive object={carbonMaterial} attach="material" />
        </mesh>
      ))}

      {/* Front wing */}
      <group position={[0, 0, 2.92]}>
        <mesh position={[0, 0.065, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.8, 0.03, 0.42]} />
          <primitive object={carbonMaterial} attach="material" />
        </mesh>
        <mesh position={[0, 0.125, 0.05]} rotation={[-0.15, 0, 0]} castShadow>
          <boxGeometry args={[1.68, 0.024, 0.24]} />
          <primitive object={carbonMaterial} attach="material" />
        </mesh>
        <mesh position={[0, 0.19, 0.11]} rotation={[-0.3, 0, 0]} castShadow>
          <boxGeometry args={[1.5, 0.022, 0.2]} />
          <primitive object={accentMaterial} attach="material" />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={`fwend-${side}`} position={[side * 0.9, 0.14, 0.02]} castShadow>
            <boxGeometry args={[0.026, 0.28, 0.5]} />
            <primitive object={secondaryMaterial} attach="material" />
          </mesh>
        ))}
      </group>

      {/* Sidepods */}
      {[-1, 1].map((side) => (
        <group key={`pod-${side}`}>
          <RoundedBox
            args={[0.36, 0.32, 1.55]}
            radius={0.12}
            smoothness={4}
            position={[side * 0.43, 0.3, -0.25]}
            rotation={[0, side * 0.04, 0]}
            castShadow
            receiveShadow
            material={bodyMaterial}
          />
          {/* Inlet */}
          <mesh position={[side * 0.43, 0.36, 0.5]}>
            <boxGeometry args={[0.28, 0.19, 0.03]} />
            <primitive object={carbonMaterial} attach="material" />
          </mesh>
          <mesh position={[side * 0.43, 0.36, 0.522]}>
            <boxGeometry args={[0.32, 0.23, 0.02]} />
            <primitive object={accentMaterial} attach="material" />
          </mesh>
          {/* Side livery decal */}
          <mesh position={[side * 0.615, 0.32, -0.2]} rotation={[0, (side * Math.PI) / 2, 0]}>
            <planeGeometry args={[0.62, 0.24]} />
            <primitive object={sideDecalMaterial} attach="material" />
          </mesh>
        </group>
      ))}

      {/* Engine cover */}
      <RoundedBox args={[0.44, 0.34, 1.55]} radius={0.14} smoothness={4} position={[0, 0.45, -0.55]} castShadow material={bodyMaterial} />
      <mesh position={[0, 0.4, -1.7]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.22, 1.05, 28]} />
        <primitive object={bodyMaterial} attach="material" />
      </mesh>
      {/* Gearbox / crash structure tying the tail to the rear wing */}
      <RoundedBox args={[0.28, 0.26, 1.05]} radius={0.06} smoothness={3} position={[0, 0.37, -1.85]} castShadow material={carbonMaterial} />
      {/* Shark fin */}
      <mesh position={[0, 0.62, -1.2]} castShadow>
        <boxGeometry args={[0.016, 0.2, 0.9]} />
        <primitive object={accentMaterial} attach="material" />
      </mesh>

      {/* Airbox */}
      <RoundedBox args={[0.3, 0.22, 0.3]} radius={0.07} smoothness={3} position={[0, 0.65, 0.0]} castShadow material={bodyMaterial} />
      <mesh position={[0, 0.65, 0.16]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.085, 0.085, 0.05, 24]} />
        <primitive object={carbonMaterial} attach="material" />
      </mesh>

      {/* Halo */}
      <mesh position={[0, 0.63, 0.12]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.34, 0.024, 10, 44, Math.PI]} />
        <primitive object={carbonMaterial} attach="material" />
      </mesh>
      <mesh position={[0, 0.72, 0.44]} rotation={[0.5, 0, 0]} castShadow>
        <cylinderGeometry args={[0.021, 0.021, 0.26, 10]} />
        <primitive object={carbonMaterial} attach="material" />
      </mesh>

      {/* Mirrors */}
      {[-1, 1].map((side) => (
        <group key={`mirror-${side}`}>
          <mesh position={[side * 0.36, 0.53, 0.58]} castShadow>
            <boxGeometry args={[0.1, 0.05, 0.035]} />
            <primitive object={accentMaterial} attach="material" />
          </mesh>
          <mesh position={[side * 0.3, 0.515, 0.58]}>
            <boxGeometry args={[0.08, 0.018, 0.018]} />
            <primitive object={carbonMaterial} attach="material" />
          </mesh>
        </group>
      ))}

      {/* Top livery decal on the engine cover */}
      <mesh position={[0, 0.625, -0.62]} rotation={[-Math.PI / 2, 0, Math.PI]}>
        <planeGeometry args={[0.46, 0.42]} />
        <primitive object={decalMaterial} attach="material" />
      </mesh>

      {/* Rear wing assembly */}
      <group position={[0, 0, -2.12]}>
        <mesh position={[0, 0.88, 0]} castShadow>
          <boxGeometry args={[0.98, 0.032, 0.34]} />
          <primitive object={carbonMaterial} attach="material" />
        </mesh>
        <mesh position={[0, 0.965, -0.11]} rotation={[0.24, 0, 0]} castShadow>
          <boxGeometry args={[0.92, 0.028, 0.2]} />
          <primitive object={accentMaterial} attach="material" />
        </mesh>
        <mesh position={[0, 0.52, 0.02]} castShadow>
          <boxGeometry args={[0.76, 0.026, 0.16]} />
          <primitive object={carbonMaterial} attach="material" />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={`rwend-${side}`} position={[side * 0.485, 0.75, -0.05]} castShadow>
            <boxGeometry args={[0.024, 0.42, 0.56]} />
            <primitive object={secondaryMaterial} attach="material" />
          </mesh>
        ))}
        <mesh position={[0, 0.68, 0.02]} castShadow>
          <boxGeometry args={[0.06, 0.34, 0.14]} />
          <primitive object={carbonMaterial} attach="material" />
        </mesh>
      </group>

      {/* Wheels + suspension */}
      {(
        [
          { x: 0.74, z: FRONT_AXLE_Z, radius: FRONT_WHEEL_RADIUS, width: 0.26 },
          { x: -0.74, z: FRONT_AXLE_Z, radius: FRONT_WHEEL_RADIUS, width: 0.26 },
          { x: 0.78, z: REAR_AXLE_Z, radius: REAR_WHEEL_RADIUS, width: 0.34 },
          { x: -0.78, z: REAR_AXLE_Z, radius: REAR_WHEEL_RADIUS, width: 0.34 },
        ] as const
      ).map((wheel) => (
        <group key={`wheel-${wheel.x}-${wheel.z}`}>
          <Wheel x={wheel.x} z={wheel.z} radius={wheel.radius} width={wheel.width} accent={livery.accent} />
          <Strut from={[wheel.x * 0.36, 0.4, wheel.z + 0.26]} to={[wheel.x * 0.86, wheel.radius + 0.1, wheel.z]} />
          <Strut from={[wheel.x * 0.36, 0.26, wheel.z - 0.26]} to={[wheel.x * 0.86, wheel.radius + 0.08, wheel.z]} />
          <Strut from={[wheel.x * 0.34, 0.26, wheel.z + 0.05]} to={[wheel.x * 0.84, wheel.radius, wheel.z]} radius={0.011} />
        </group>
      ))}
    </group>
  );
}
