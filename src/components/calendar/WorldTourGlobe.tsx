import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Race } from '@shared/schemas';
import { greatCircleArc, latLngToSphere } from './calendarUtils';
import { CITY_LIGHT_CLUSTERS, WORLD_POLYGONS } from './worldPolygons';

export interface WorldTourGlobeProps {
  rounds: Race[];
  activeRound: number;
  accentColor: string;
  phase: 'liftoff' | 'journey' | 'finale';
}

/**
 * Generates an offline high-contrast equirectangular night-Earth CanvasTexture
 * (oceans, real continent silhouettes, graticule hairlines, and city light clusters)
 * plus a matching land/lights mask for the custom GLSL day/night terminator shader.
 */
function buildEarthTextures(): { colorMap: THREE.CanvasTexture; lightsMap: THREE.CanvasTexture } {
  const W = 2048;
  const H = 1024;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = W;
  colorCanvas.height = H;
  const ctx = colorCanvas.getContext('2d')!;

  // Deep midnight ocean base
  const ocean = ctx.createLinearGradient(0, 0, 0, H);
  ocean.addColorStop(0, '#071124');
  ocean.addColorStop(0.5, '#040916');
  ocean.addColorStop(1, '#081226');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, W, H);

  // Subtle lat/long graticule hairlines
  ctx.strokeStyle = 'rgba(180,200,235,0.06)';
  ctx.lineWidth = 1;
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * H;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  for (let lng = -180; lng <= 180; lng += 30) {
    const x = ((lng + 180) / 360) * W;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }

  // Real continent outlines
  ctx.fillStyle = '#0d192f';
  ctx.strokeStyle = 'rgba(215, 226, 245, 0.22)';
  ctx.lineWidth = 1.6;
  for (const poly of WORLD_POLYGONS) {
    ctx.beginPath();
    poly.forEach(([lng, lat], idx) => {
      const x = ((lng + 180) / 360) * W;
      const y = ((90 - lat) / 180) * H;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Night city lights layer
  const lightsCanvas = document.createElement('canvas');
  lightsCanvas.width = W;
  lightsCanvas.height = H;
  const lctx = lightsCanvas.getContext('2d')!;
  lctx.fillStyle = '#000000';
  lctx.fillRect(0, 0, W, H);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (const [lng, lat] of CITY_LIGHT_CLUSTERS) {
    const cx = ((lng + 180) / 360) * W;
    const cy = ((90 - lat) / 180) * H;
    const glow = lctx.createRadialGradient(cx, cy, 0, cx, cy, 24);
    glow.addColorStop(0, 'rgba(255, 214, 145, 0.95)');
    glow.addColorStop(0.35, 'rgba(255, 178, 92, 0.42)');
    glow.addColorStop(1, 'rgba(255, 140, 40, 0)');
    lctx.fillStyle = glow;
    lctx.beginPath();
    lctx.arc(cx, cy, 24, 0, Math.PI * 2);
    lctx.fill();

    // Scatter realistic micro urban lights around major metros
    for (let i = 0; i < 16; i += 1) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 1.6) * 28;
      const lx = cx + Math.cos(ang) * dist * 1.4;
      const ly = cy + Math.sin(ang) * dist;
      lctx.fillStyle = `rgba(255, 226, 175, ${0.4 + rand() * 0.55})`;
      lctx.fillRect(lx, ly, 1.8, 1.8);
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 4;
  const lightsMap = new THREE.CanvasTexture(lightsCanvas);
  lightsMap.colorSpace = THREE.SRGBColorSpace;
  return { colorMap, lightsMap };
}

function Starfield() {
  const geometry = useMemo(() => {
    const count = 900;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    let seed = 42;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < count; i += 1) {
      const r = 10 + rand() * 14;
      const u = rand() * 2 - 1;
      const theta = rand() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      positions[i * 3] = r * s * Math.cos(theta);
      positions[i * 3 + 1] = r * u;
      positions[i * 3 + 2] = r * s * Math.sin(theta);

      const tint = rand();
      colors[i * 3] = tint > 0.7 ? 1.0 : 0.86;
      colors[i * 3 + 1] = tint > 0.7 ? 0.94 : 0.9;
      colors[i * 3 + 2] = tint > 0.7 ? 0.82 : 1.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <points geometry={geometry}>
      <pointsMaterial size={0.045} vertexColors transparent opacity={0.68} sizeAttenuation depthWrite={false} />
    </points>
  );
}

function GlobeContent({ rounds, activeRound, accentColor, phase }: WorldTourGlobeProps) {
  const { camera } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);
  const targetAccent = useMemo(() => new THREE.Color(accentColor || '#29b6ff'), [accentColor]);
  const currentAccent = useRef(new THREE.Color(accentColor || '#29b6ff'));

  const { colorMap, lightsMap } = useMemo(() => buildEarthTextures(), []);
  useEffect(
    () => () => {
      colorMap.dispose();
      lightsMap.dispose();
    },
    [colorMap, lightsMap]
  );

  // Earth GLSL material with realistic solar day/night edge & glowing city lights
  const earthMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColorMap: { value: colorMap },
          uLightsMap: { value: lightsMap },
          uSunDir: { value: new THREE.Vector3(0.75, 0.35, 0.6).normalize() },
          uAccent: { value: new THREE.Color('#29b6ff') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          varying vec3 vNormalWorld;
          varying vec3 vPosWorld;
          void main() {
            vUv = uv;
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vPosWorld = worldPos.xyz;
            vNormalWorld = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uColorMap;
          uniform sampler2D uLightsMap;
          uniform vec3 uSunDir;
          uniform vec3 uAccent;
          varying vec2 vUv;
          varying vec3 vNormalWorld;
          varying vec3 vPosWorld;
          void main() {
            vec3 n = normalize(vNormalWorld);
            vec3 v = normalize(cameraPosition - vPosWorld);
            float ndl = dot(n, normalize(uSunDir));
            float dayMix = smoothstep(-0.22, 0.36, ndl);
            float twilight = exp(-pow(ndl * 4.5, 2.0));

            vec3 base = texture2D(uColorMap, vUv).rgb;
            vec3 lights = texture2D(uLightsMap, vUv).rgb;

            // Lit hemisphere catches soft cool floodlight + subtle winner tint
            vec3 dayCol = base * (1.28 + 0.35 * max(0.0, ndl)) + uAccent * 0.045 * dayMix;
            vec3 nightCol = base * 0.52 + lights * (1.0 - dayMix * 0.72) * 1.15;

            vec3 col = mix(nightCol, dayCol, dayMix);
            // Warm twilight rim right across the day/night terminator
            col += vec3(0.95, 0.55, 0.28) * twilight * 0.14;

            // Subtle Fresnel rim wash matching winner team colour
            float fresnel = pow(1.0 - max(0.0, dot(n, v)), 3.2);
            col += mix(vec3(0.18, 0.42, 0.85), uAccent, 0.65) * fresnel * 0.46;

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    [colorMap, lightsMap]
  );

  // Atmospheric outer Fresnel limb halo
  const atmoMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uAccent: { value: new THREE.Color('#29b6ff') },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: /* glsl */ `
          varying vec3 vNormalWorld;
          varying vec3 vPosWorld;
          void main() {
            vec4 worldPos = modelMatrix * vec4(position, 1.0);
            vPosWorld = worldPos.xyz;
            vNormalWorld = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uAccent;
          varying vec3 vNormalWorld;
          varying vec3 vPosWorld;
          void main() {
            vec3 n = normalize(vNormalWorld);
            vec3 v = normalize(cameraPosition - vPosWorld);
            float viewDot = clamp(dot(-n, v), 0.0, 1.0);
            float rim = pow(viewDot, 2.8) * smoothstep(0.0, 0.25, viewDot);
            vec3 col = mix(vec3(0.18, 0.50, 0.98), uAccent, 0.52);
            gl_FragColor = vec4(col, rim * 0.55);
          }
        `,
      }),
    []
  );

  useEffect(
    () => () => {
      earthMat.dispose();
      atmoMat.dispose();
    },
    [earthMat, atmoMat]
  );

  // Build geodesic route tube geometries connecting all 23 stops
  const arcMeshes = useMemo(() => {
    const out: { geo: THREE.TubeGeometry; roundTo: number }[] = [];
    for (let i = 1; i < rounds.length; i += 1) {
      const a = rounds[i - 1]!;
      const b = rounds[i]!;
      const pts = greatCircleArc(
        { lat: a.circuit.lat, lng: a.circuit.long },
        { lat: b.circuit.lat, lng: b.circuit.long },
        1.006,
        34
      ).map(([x, y, z]) => new THREE.Vector3(x, y, z));
      const curve = new THREE.CatmullRomCurve3(pts);
      out.push({ geo: new THREE.TubeGeometry(curve, 34, 0.0028, 6, false), roundTo: b.round });
    }
    return out;
  }, [rounds]);

  useEffect(() => () => arcMeshes.forEach((a) => a.geo.dispose()), [arcMeshes]);

  const venuePositions = useMemo(
    () =>
      rounds.map((r) => ({
        round: r.round,
        pos: new THREE.Vector3(...latLngToSphere(r.circuit.lat, r.circuit.long, 1.012)),
        normal: new THREE.Vector3(...latLngToSphere(r.circuit.lat, r.circuit.long, 1)).normalize(),
      })),
    [rounds]
  );

  const activeVenue =
    venuePositions.find((v) => v.round === activeRound) ?? venuePositions[0] ?? null;

  const camTarget = useRef(new THREE.Vector3(0, 0.4, 3.25));
  const lookTarget = useRef(new THREE.Vector3(0, 0, 0));
  const driftRef = useRef(0);

  useFrame((state, delta) => {
    const dt = Math.min(0.05, delta);
    currentAccent.current.lerp(targetAccent, 1 - Math.exp(-dt * 4.5));
    earthMat.uniforms.uAccent!.value.copy(currentAccent.current);
    atmoMat.uniforms.uAccent!.value.copy(currentAccent.current);

    // Move solar terminator gently for cinematic depth
    const sunAng = 0.55 + Math.sin(state.clock.elapsedTime * 0.08) * 0.12;
    earthMat.uniforms.uSunDir!.value.set(Math.cos(sunAng), 0.32, Math.sin(sunAng)).normalize();

    if (phase === 'liftoff') {
      driftRef.current += dt * 0.11;
      camTarget.current.set(Math.sin(driftRef.current) * 3.85, 0.85, Math.cos(driftRef.current) * 3.85);
      lookTarget.current.set(0, -0.06, 0);
    } else if (phase === 'finale') {
      driftRef.current += dt * 0.09;
      camTarget.current.set(Math.sin(driftRef.current) * 4.05, 0.98, Math.cos(driftRef.current) * 4.05);
      lookTarget.current.set(0, 0, 0);
    } else if (activeVenue) {
      // Frame the whole region & winner-tinted horizon cleanly beside the foreground text
      const n = activeVenue.normal;
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
      if (right.lengthSq() < 0.01) right.set(1, 0, 0);
      camTarget.current
        .copy(n)
        .multiplyScalar(2.78)
        .addScaledVector(right, 0.42);
      lookTarget.current.copy(n).multiplyScalar(0.14).addScaledVector(right, -0.18);
    }

    const alpha = 1 - Math.exp(-dt * 4.6);
    camera.position.lerp(camTarget.current, alpha);
    camera.lookAt(lookTarget.current);

    if (pulseRingRef.current) {
      const s = 1 + ((state.clock.elapsedTime * 0.9) % 1) * 2.1;
      pulseRingRef.current.scale.setScalar(s);
      const mat = pulseRingRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, 0.85 * (1 - ((state.clock.elapsedTime * 0.9) % 1)));
    }
  });

  const ringQuat = useMemo(() => {
    if (!activeVenue) return new THREE.Quaternion();
    return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), activeVenue.normal);
  }, [activeVenue]);

  return (
    <>
      <Starfield />
      <group ref={groupRef}>
        {/* Dark Earth */}
        <mesh material={earthMat}>
          <sphereGeometry args={[1, 64, 64]} />
        </mesh>

        {/* Atmospheric Limb Glow */}
        <mesh material={atmoMat}>
          <sphereGeometry args={[1.09, 48, 48]} />
        </mesh>

        {/* Geodesic 23-stop Route Arcs */}
        {arcMeshes.map(({ geo, roundTo }) => {
          const lit = phase === 'finale' || roundTo <= activeRound;
          return (
            <mesh key={roundTo} geometry={geo}>
              <meshBasicMaterial
                color={lit ? accentColor : '#f3efe6'}
                transparent
                opacity={lit ? 0.88 : 0.22}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </mesh>
          );
        })}

        {/* 23 Real GPS Venue City-Light Beacons */}
        {venuePositions.map((venue) => {
          const isActive = venue.round === activeRound;
          const lit = phase === 'finale' || venue.round <= activeRound;
          return (
            <mesh key={venue.round} position={venue.pos}>
              <sphereGeometry args={[isActive ? 0.024 : 0.011, 14, 14]} />
              <meshBasicMaterial color={isActive ? '#f3efe6' : lit ? accentColor : '#ffdca2'} />
            </mesh>
          );
        })}

        {/* Active Arrival Pulse Ring */}
        {activeVenue ? (
          <mesh ref={pulseRingRef} position={activeVenue.pos} quaternion={ringQuat}>
            <ringGeometry args={[0.022, 0.029, 32]} />
            <meshBasicMaterial
              color={accentColor}
              transparent
              opacity={0.75}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ) : null}
      </group>
    </>
  );
}

export default function WorldTourGlobe(props: WorldTourGlobeProps) {
  return (
    <Canvas
      dpr={[1, 2]}
      camera={{ position: [0, 0.85, 3.85], fov: 40, near: 0.1, far: 60 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      style={{ background: '#04060e' }}
    >
      <GlobeContent {...props} />
    </Canvas>
  );
}
