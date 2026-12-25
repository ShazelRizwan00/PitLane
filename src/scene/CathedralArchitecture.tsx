import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import type { TransitionFrame } from './carTransition';

const ARCH_COUNT = 8;
const ARCH_START_Z = -16.5;
const ARCH_SPACING = 2.7;

const SCRATCH = {
  targetColor: new THREE.Color(),
  ribColor: new THREE.Color(),
  dummy: new THREE.Object3D(),
};

const MOTE_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aSpeed;
  uniform float uTime;
  uniform float uOffsetZ;
  uniform float uPixelRatio;
  varying float vAlpha;

  void main() {
    vec3 p = position;
    float span = 18.5;
    p.z = mod(p.z - uOffsetZ * aSpeed + 10.5, span) - 10.5;
    p.y += sin(uTime * 0.45 + aPhase * 6.2831) * 0.14;
    vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
    float drift = 0.55 + 0.45 * sin(uTime * 0.7 + aPhase * 6.2831);
    vAlpha = drift * smoothstep(26.0, 4.0, -mvPos.z);
    gl_PointSize = aSize * uPixelRatio * (18.0 / max(1.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const MOTE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vAlpha;

  void main() {
    float d = length(gl_PointCoord - vec2(0.5));
    float soft = smoothstep(0.5, 0.05, d);
    gl_FragColor = vec4(uColor, soft * vAlpha * uOpacity);
  }
`;

/**
 * 8 monumental sweeping brutalist wind-tunnel cathedral arches + recessed
 * HDR overhead spine light blades (2 draw calls total).
 *
 * - Cascades OFF front→back and ON back→front during the 3-act car switch
 * - Chases rapidly backward in a 330 km/h speed-tunnel wave in Velocity mode
 */
export function CathedralTunnelArches({
  accentColor,
  velocityMode = false,
  transitionRef,
}: {
  accentColor: string;
  velocityMode?: boolean;
  transitionRef: RefObject<TransitionFrame>;
}) {
  const archRef = useRef<THREE.InstancedMesh>(null);
  const stripTopRef = useRef<THREE.InstancedMesh>(null);
  const baseTintRef = useRef(new THREE.Color('#fff1d2'));
  const wasAnimatedRef = useRef(true);
  const invalidate = useThree((state) => state.invalidate);

  const archGeometry = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const halfW = 11.8;
    const wallH = 3.2;
    const peakH = 7.2;
    pts.push(new THREE.Vector3(-halfW, -0.05, 0));
    pts.push(new THREE.Vector3(-halfW + 0.3, wallH, 0));
    pts.push(new THREE.Vector3(-halfW * 0.62, peakH * 0.86, 0));
    pts.push(new THREE.Vector3(0, peakH, 0));
    pts.push(new THREE.Vector3(halfW * 0.62, peakH * 0.86, 0));
    pts.push(new THREE.Vector3(halfW - 0.3, wallH, 0));
    pts.push(new THREE.Vector3(halfW, -0.05, 0));
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.TubeGeometry(curve, 32, 0.15, 6, false);
  }, []);

  useEffect(() => {
    return () => archGeometry.dispose();
  }, [archGeometry]);

  useEffect(() => {
    const arches = archRef.current;
    const topStrips = stripTopRef.current;
    if (!arches || !topStrips) return;

    const d = SCRATCH.dummy;
    for (let i = 0; i < ARCH_COUNT; i += 1) {
      const z = ARCH_START_Z + i * ARCH_SPACING;

      d.position.set(0, 0, z);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      arches.setMatrixAt(i, d.matrix);

      // Overhead spine blade tucked cleanly beneath the arch apex
      d.position.set(0, 6.92, z + 0.08);
      d.rotation.set(0, 0, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      topStrips.setMatrixAt(i, d.matrix);

      SCRATCH.ribColor.copy(baseTintRef.current).multiplyScalar(1.45);
      topStrips.setColorAt(i, SCRATCH.ribColor);
    }

    arches.instanceMatrix.needsUpdate = true;
    topStrips.instanceMatrix.needsUpdate = true;
    if (topStrips.instanceColor) topStrips.instanceColor.needsUpdate = true;
  }, []);

  useFrame((state, delta) => {
    const topStrips = stripTopRef.current;
    if (!topStrips) return;

    const dt = Math.min(delta, 0.2);
    const t = state.clock.elapsedTime;
    const frame = transitionRef.current;

    SCRATCH.targetColor.set('#fff3d4').lerp(SCRATCH.ribColor.set(accentColor), 0.3);
    const diff =
      Math.abs(baseTintRef.current.r - SCRATCH.targetColor.r) +
      Math.abs(baseTintRef.current.g - SCRATCH.targetColor.g) +
      Math.abs(baseTintRef.current.b - SCRATCH.targetColor.b);

    const needsUpdate = diff > 0.006 || frame.active || velocityMode;
    if (!needsUpdate && !wasAnimatedRef.current) return;

    if (diff > 0.006) {
      baseTintRef.current.lerp(SCRATCH.targetColor, 1 - Math.exp(-dt * 4.2));
    }

    for (let i = 0; i < ARCH_COUNT; i += 1) {
      // Map arches across the 7 transition wave levels
      const mappedIdx = Math.min(6, Math.round((i / (ARCH_COUNT - 1)) * 6));
      let level = frame.active ? (frame.cathedralLevels[mappedIdx] ?? 1) : 1;

      if (velocityMode) {
        // Hypnotic 330 km/h speed-tunnel wave chasing backward along the ceiling
        const chase = Math.sin(t * 14.0 + i * 0.95) * 0.5 + 0.5;
        level *= 0.42 + chase ** 2.2 * 1.45;
      }

      SCRATCH.ribColor.copy(baseTintRef.current).multiplyScalar(1.42 * level);
      topStrips.setColorAt(i, SCRATCH.ribColor);
    }

    if (topStrips.instanceColor) topStrips.instanceColor.needsUpdate = true;
    wasAnimatedRef.current = needsUpdate;

    if (needsUpdate) invalidate();
  });

  return (
    <group>
      <instancedMesh ref={archRef} args={[archGeometry, undefined, ARCH_COUNT]}>
        <meshStandardMaterial color="#0b101d" roughness={0.44} metalness={0.82} />
      </instancedMesh>
      <instancedMesh ref={stripTopRef} args={[undefined, undefined, ARCH_COUNT]}>
        <boxGeometry args={[7.2, 0.032, 0.06]} />
        {/* Pure white so Three.js multiplies cleanly with per-instance HDR color */}
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/**
 * Twin recessed pit-lane runway light channels leading straight onto the
 * wet obsidian turntable reflection zone + subtle floor threshold ticks.
 */
export function RunwayLightChannels({
  accentColor,
  secondaryColor,
  velocityMode = false,
}: {
  accentColor: string;
  secondaryColor: string;
  velocityMode?: boolean;
}) {
  const tickRef = useRef<THREE.InstancedMesh>(null);
  const tickMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const tickCount = 18;

  const channelMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: accentColor,
        transparent: true,
        opacity: 0.52,
        toneMapped: false,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    return () => channelMaterial.dispose();
  }, [channelMaterial]);

  useEffect(() => {
    const inst = tickRef.current;
    if (!inst) return;
    const d = SCRATCH.dummy;
    for (let i = 0; i < tickCount; i += 1) {
      const z = -12.5 + i * 1.45;
      // Leave clean breathing room inside the core car footprint
      const isOutside = Math.abs(z) > 3.6;
      d.position.set(0, 0.0025, z);
      d.rotation.set(-Math.PI / 2, 0, 0);
      d.scale.set(isOutside ? 1 : 0.001, 1, 1);
      d.updateMatrix();
      inst.setMatrixAt(i, d.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.2);
    const t = state.clock.elapsedTime;
    const damp = 1 - Math.exp(-dt * 4.5);
    const boost = velocityMode ? 1.5 + Math.sin(t * 16) * 0.3 : 1.05;

    SCRATCH.targetColor.set(accentColor).multiplyScalar(1.35 * boost);
    const channelDiff =
      Math.abs(channelMaterial.color.r - SCRATCH.targetColor.r) +
      Math.abs(channelMaterial.color.g - SCRATCH.targetColor.g) +
      Math.abs(channelMaterial.color.b - SCRATCH.targetColor.b);
    if (velocityMode || channelDiff > 0.005) {
      channelMaterial.color.lerp(SCRATCH.targetColor, damp);
    }

    if (tickMatRef.current) {
      SCRATCH.targetColor.set(secondaryColor).multiplyScalar(0.9 * boost);
      const tickDiff =
        Math.abs(tickMatRef.current.color.r - SCRATCH.targetColor.r) +
        Math.abs(tickMatRef.current.color.g - SCRATCH.targetColor.g) +
        Math.abs(tickMatRef.current.color.b - SCRATCH.targetColor.b);
      if (velocityMode || tickDiff > 0.005) {
        tickMatRef.current.color.lerp(SCRATCH.targetColor, damp);
      }
    }
  });

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[-1.48, 0.0025, -2]} material={channelMaterial}>
        <planeGeometry args={[0.022, 28]} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.48, 0.0025, -2]} material={channelMaterial}>
        <planeGeometry args={[0.022, 28]} />
      </mesh>
      <instancedMesh ref={tickRef} args={[undefined, undefined, tickCount]}>
        <planeGeometry args={[2.2, 0.018]} />
        <meshBasicMaterial
          ref={tickMatRef}
          color={secondaryColor}
          transparent
          opacity={0.28}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  );
}

/**
 * Towering dark brutalist slate monolith wall framing the rear of the
 * cathedral with twin vertical HDR light slits reflected across the wet floor.
 */
export function BrutalistMonolithWall({
  accentColor,
  secondaryColor,
}: {
  accentColor: string;
  secondaryColor: string;
}) {
  const leftSlitRef = useRef<THREE.MeshBasicMaterial>(null);
  const rightSlitRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.2);
    const damp = 1 - Math.exp(-dt * 4.0);
    if (leftSlitRef.current) {
      SCRATCH.targetColor.set(secondaryColor).multiplyScalar(1.15);
      const diff =
        Math.abs(leftSlitRef.current.color.r - SCRATCH.targetColor.r) +
        Math.abs(leftSlitRef.current.color.g - SCRATCH.targetColor.g) +
        Math.abs(leftSlitRef.current.color.b - SCRATCH.targetColor.b);
      if (diff > 0.005) {
        leftSlitRef.current.color.lerp(SCRATCH.targetColor, damp);
      }
    }
    if (rightSlitRef.current) {
      SCRATCH.targetColor.set(accentColor).multiplyScalar(1.15);
      const diff =
        Math.abs(rightSlitRef.current.color.r - SCRATCH.targetColor.r) +
        Math.abs(rightSlitRef.current.color.g - SCRATCH.targetColor.g) +
        Math.abs(rightSlitRef.current.color.b - SCRATCH.targetColor.b);
      if (diff > 0.005) {
        rightSlitRef.current.color.lerp(SCRATCH.targetColor, damp);
      }
    }
  });

  return (
    <group position={[0, 6.2, -16.8]}>
      {/* Main dark architectural slate wall */}
      <mesh>
        <boxGeometry args={[34, 14, 0.4]} />
        <meshStandardMaterial color="#060913" roughness={0.76} metalness={0.32} />
      </mesh>
      {/* Subtle architectural vertical light slits framing the wide cathedral */}
      <mesh position={[-9.6, 0, 0.24]}>
        <planeGeometry args={[0.06, 11.4]} />
        <meshBasicMaterial ref={leftSlitRef} color={secondaryColor} toneMapped={false} />
      </mesh>
      <mesh position={[9.6, 0, 0.24]}>
        <planeGeometry args={[0.06, 11.4]} />
        <meshBasicMaterial ref={rightSlitRef} color={accentColor} toneMapped={false} />
      </mesh>
    </group>
  );
}

const MOTE_COUNT = 140;

/**
 * 140 drifting soft bokeh volumetric mist motes suspended inside the
 * cathedral light shafts (1 draw call). Gently drifts at idle and accelerates
 * backward during Velocity 330 mode or car-change slipstream bursts.
 */
export function AtmosphereMotes({
  accentColor,
  velocityMode = false,
  transitionRef,
}: {
  accentColor: string;
  velocityMode?: boolean;
  transitionRef: RefObject<TransitionFrame>;
}) {
  const pointsRef = useRef<THREE.Points>(null);
  const offsetZRef = useRef(0);

  const { geometry, material } = useMemo(() => {
    const positions = new Float32Array(MOTE_COUNT * 3);
    const sizes = new Float32Array(MOTE_COUNT);
    const phases = new Float32Array(MOTE_COUNT);
    const speeds = new Float32Array(MOTE_COUNT);

    for (let i = 0; i < MOTE_COUNT; i += 1) {
      const a = Math.sin(i * 12.9898) * 43758.5453;
      const b = Math.sin(i * 78.233) * 19341.123;
      const c = Math.sin(i * 39.425) * 28411.719;
      const rx = a - Math.floor(a);
      const ry = b - Math.floor(b);
      const rz = c - Math.floor(c);
      positions[i * 3] = (rx - 0.5) * 11.5;
      positions[i * 3 + 1] = 0.25 + ry * 4.4;
      positions[i * 3 + 2] = -9.5 + rz * 17.5;
      sizes[i] = 1.6 + rx * 3.8;
      phases[i] = ry;
      speeds[i] = 0.75 + (i % 5) * 0.14;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

    const mat = new THREE.ShaderMaterial({
      vertexShader: MOTE_VERTEX,
      fragmentShader: MOTE_FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOffsetZ: { value: 0 },
        uPixelRatio: { value: typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1) },
        uColor: { value: new THREE.Color('#dce8ff') },
        uOpacity: { value: 0.34 },
      },
    });

    return { geometry: geo, material: mat };
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.08);
    const t = state.clock.elapsedTime;
    material.uniforms.uTime!.value = t;

    const uColor = material.uniforms.uColor!.value as THREE.Color;
    SCRATCH.targetColor.set('#e8f0ff').lerp(SCRATCH.ribColor.set(accentColor), 0.32);
    const colorDiff =
      Math.abs(uColor.r - SCRATCH.targetColor.r) +
      Math.abs(uColor.g - SCRATCH.targetColor.g) +
      Math.abs(uColor.b - SCRATCH.targetColor.b);
    if (colorDiff > 0.004) {
      uColor.lerp(SCRATCH.targetColor, 1 - Math.exp(-dt * 3.5));
    }

    const burst = transitionRef.current.windBurst;
    const speed = velocityMode ? 5.8 : 0.22 + burst * 4.8;
    offsetZRef.current = (offsetZRef.current + dt * speed) % 1850;
    material.uniforms.uOffsetZ!.value = offsetZRef.current;

    material.uniforms.uOpacity!.value = velocityMode ? 0.56 : 0.3 + burst * 0.28;
  });

  return <points ref={pointsRef} geometry={geometry} material={material} renderOrder={2} />;
}
