import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { TransitionFrame } from './carTransition';

const SPARK_COUNT = 120;

interface SparkParticle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

const VORTEX_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const VORTEX_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    float fade = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.68, 1.0, vUv.x));
    float streak = fract(vUv.x * 4.5 - uTime * 3.4);
    float pulse = 0.28 + 0.72 * smoothstep(0.1, 0.45, streak) * (1.0 - smoothstep(0.55, 0.95, streak));
    gl_FragColor = vec4(uColor * 1.45, fade * pulse * uOpacity);
  }
`;

const DUMMY = new THREE.Object3D();
const TARGET_POS = new THREE.Vector3();

function pseudoRand(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * 120 physically simulated molten-titanium skid-block sparks that ricochet
 * off the wet obsidian floor during Velocity 330 mode or hard Act III braking.
 */
function TitaniumSparks({
  active,
  transitionRef,
}: {
  active: boolean;
  transitionRef: RefObject<TransitionFrame>;
}) {
  const instRef = useRef<THREE.InstancedMesh>(null);
  const seedCursor = useRef(1);
  const hasAliveRef = useRef(false);

  const sparks = useMemo<SparkParticle[]>(() => {
    const arr: SparkParticle[] = [];
    for (let i = 0; i < SPARK_COUNT; i += 1) {
      arr.push({
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: -18,
        life: 0,
        maxLife: 0.4,
      });
    }
    return arr;
  }, []);

  const respawn = (s: SparkParticle, idx: number, offsetZ: number) => {
    const seed = seedCursor.current + idx * 13.37;
    seedCursor.current += 1.07;
    s.x = (pseudoRand(seed) - 0.5) * 0.72;
    s.y = 0.035 + pseudoRand(seed + 1) * 0.025;
    s.z = offsetZ - 1.1 + pseudoRand(seed + 2) * 1.8;
    s.vx = (pseudoRand(seed + 3) - 0.5) * 2.4;
    s.vy = 0.8 + pseudoRand(seed + 4) * 1.9;
    s.vz = -(15.0 + pseudoRand(seed + 5) * 8.0);
    s.maxLife = 0.28 + pseudoRand(seed + 6) * 0.34;
    s.life = s.maxLife;
  };

  useFrame((_, delta) => {
    const inst = instRef.current;
    if (!inst) return;
    const frame = transitionRef.current;
    const brakingBurst = frame.phase === 'entering' && frame.brakeHeat > 6.5 && frame.carZ > -6.5;
    const emitting = active || brakingBurst;
    if (!emitting && !hasAliveRef.current) {
      if (inst.visible) inst.visible = false;
      return;
    }

    const dt = Math.min(delta, 0.05);
    let aliveCount = 0;

    for (let i = 0; i < SPARK_COUNT; i += 1) {
      const s = sparks[i]!;
      if (s.life > 0) {
        s.life -= dt;
        s.vy -= 15.0 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;

        // Real floor ricochet bounce
        if (s.y < 0.015) {
          s.y = 0.015;
          s.vy = Math.abs(s.vy) * 0.52;
          s.vz *= 0.88;
        }

        const lifeRatio = Math.max(0, s.life / s.maxLife);
        DUMMY.position.set(s.x, s.y, s.z);
        TARGET_POS.set(s.x + s.vx * 0.04, s.y + s.vy * 0.04, s.z + s.vz * 0.04);
        DUMMY.lookAt(TARGET_POS);
        DUMMY.scale.set(0.8 + lifeRatio * 0.5, 0.8 + lifeRatio * 0.5, 0.4 + lifeRatio * 1.45);
        DUMMY.updateMatrix();
        inst.setMatrixAt(i, DUMMY.matrix);
        aliveCount += 1;
      } else if (emitting && pseudoRand(seedCursor.current + i) > 0.72) {
        respawn(s, i, frame.active ? frame.carZ : 0);
        DUMMY.position.set(s.x, s.y, s.z);
        DUMMY.scale.set(1, 1, 1);
        DUMMY.updateMatrix();
        inst.setMatrixAt(i, DUMMY.matrix);
        aliveCount += 1;
      } else {
        DUMMY.position.set(0, -10, 0);
        DUMMY.scale.setScalar(0.001);
        DUMMY.updateMatrix();
        inst.setMatrixAt(i, DUMMY.matrix);
      }
    }

    hasAliveRef.current = aliveCount > 0;
    inst.visible = aliveCount > 0 || emitting;
    inst.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={instRef} args={[undefined, undefined, SPARK_COUNT]} visible={false} renderOrder={6}>
      <boxGeometry args={[0.009, 0.009, 0.28]} />
      <meshBasicMaterial
        color="#ffd284"
        transparent
        opacity={0.96}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </instancedMesh>
  );
}

/**
 * Twin helical corkscrew vortex tubes spiraling off the rear wing endplate tips.
 */
function RearWingVortices({ active, color }: { active: boolean; color: string }) {
  const groupRef = useRef<THREE.Group>(null);
  const opacityRef = useRef(0);

  const { leftGeo, rightGeo, material } = useMemo(() => {
    const buildHelix = (sign: 1 | -1) => {
      const pts: THREE.Vector3[] = [];
      const steps = 42;
      for (let i = 0; i <= steps; i += 1) {
        const u = i / steps;
        const z = -2.55 - u * 4.35;
        const radius = 0.02 + u * 0.26;
        const angle = u * Math.PI * 5.2 * sign;
        pts.push(
          new THREE.Vector3(
            sign * (0.56 + u * 0.14) + Math.cos(angle) * radius,
            0.94 + u * 0.12 + Math.sin(angle) * radius,
            z
          )
        );
      }
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 56, 0.008, 4, false);
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: VORTEX_VERTEX,
      fragmentShader: VORTEX_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color(color) },
      },
    });

    return { leftGeo: buildHelix(-1), rightGeo: buildHelix(1), material: mat };
  }, []);

  useEffect(() => {
    (material.uniforms.uColor!.value as THREE.Color).set(color);
  }, [color, material]);

  useEffect(() => {
    return () => {
      leftGeo.dispose();
      rightGeo.dispose();
      material.dispose();
    };
  }, [leftGeo, rightGeo, material]);

  useFrame((state, delta) => {
    if (!active && opacityRef.current <= 0.004) {
      opacityRef.current = 0;
      if (groupRef.current) groupRef.current.visible = false;
      return;
    }
    const dt = Math.min(delta, 0.1);
    const target = active ? 0.85 : 0;
    opacityRef.current += (target - opacityRef.current) * (1 - Math.exp(-dt * 5.5));
    const visible = opacityRef.current > 0.004;
    if (groupRef.current) groupRef.current.visible = visible;
    material.uniforms.uOpacity!.value = opacityRef.current;
    if (visible) {
      material.uniforms.uTime!.value = state.clock.elapsedTime;
    }
  });

  return (
    <group ref={groupRef} visible={false} renderOrder={5}>
      <mesh geometry={leftGeo} material={material} />
      <mesh geometry={rightGeo} material={material} />
    </group>
  );
}

/**
 * Pulsing molten crimson-amber radial glow tucked at the rear exhaust/diffuser.
 */
function ExhaustHeatGlow({
  velocityMode,
  transitionRef,
}: {
  velocityMode: boolean;
  transitionRef: RefObject<TransitionFrame>;
}) {
  const matRef = useRef<THREE.SpriteMaterial>(null);

  const texture = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
      grad.addColorStop(0.0, 'rgba(255, 220, 150, 0.95)');
      grad.addColorStop(0.28, 'rgba(255, 65, 24, 0.72)');
      grad.addColorStop(0.65, 'rgba(255, 20, 20, 0.18)');
      grad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 128, 128);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, []);

  useEffect(() => {
    return () => texture?.dispose();
  }, [texture]);

  useFrame((state) => {
    const mat = matRef.current;
    if (!mat) return;
    const t = state.clock.elapsedTime;
    const frame = transitionRef.current;
    const launchBoost = frame.phase === 'exiting' ? 0.65 : 0;
    const base = velocityMode ? 0.78 + Math.sin(t * 24) * 0.16 : 0.24 + Math.sin(t * 2.2) * 0.08;
    mat.opacity = Math.min(1, base + launchBoost);
  });

  if (!texture) return null;

  return (
    <sprite position={[0, 0.36, -2.68]} scale={[0.92, 0.56, 1]} renderOrder={5}>
      <spriteMaterial
        ref={matRef}
        map={texture}
        transparent
        opacity={0.28}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  );
}

/**
 * Combined Velocity 330 km/h cinema effects suite: bouncing titanium floor
 * sparks, helical rear-wing tip vortices, and pulsing rear exhaust glow.
 */
export function VelocityEffects({
  active,
  accentColor,
  transitionRef,
}: {
  active: boolean;
  accentColor: string;
  transitionRef: RefObject<TransitionFrame>;
}) {
  return (
    <group>
      <TitaniumSparks active={active} transitionRef={transitionRef} />
      <RearWingVortices active={active} color={accentColor} />
      <ExhaustHeatGlow velocityMode={active} transitionRef={transitionRef} />
    </group>
  );
}
