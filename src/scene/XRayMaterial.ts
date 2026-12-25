import * as THREE from 'three';

const XRAY_VERTEX = /* glsl */ `
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vec4 mvPos = viewMatrix * worldPos;
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const XRAY_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uEdgeColor;
  uniform vec3 uCoreColor;
  uniform vec3 uAccentColor;
  uniform float uDensity;
  varying vec3 vNormalView;
  varying vec3 vViewDir;
  varying vec3 vWorldPos;

  void main() {
    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.15);

    // Subtle longitudinal + elevation blueprint scan lines
    float zGrid = smoothstep(0.92, 0.99, sin(vWorldPos.z * 26.0) * 0.5 + 0.5);
    float yGrid = smoothstep(0.94, 0.99, sin(vWorldPos.y * 40.0) * 0.5 + 0.5);
    float grid = max(zGrid, yGrid * 0.7);

    // Gentle traveling holographic pulse along the chassis spine
    float wave = 0.5 + 0.5 * sin(vWorldPos.z * 1.4 - uTime * 2.1);
    float pulse = pow(wave, 5.0) * 0.38;

    vec3 rim = mix(uEdgeColor, uAccentColor, smoothstep(0.72, 1.0, fresnel) * 0.4);
    vec3 color = mix(uCoreColor, rim, clamp(fresnel * 1.18 + grid * 0.5 + pulse, 0.0, 1.0));
    float alpha = clamp((0.08 + fresnel * 0.78 + grid * 0.18 + pulse * 0.25) * uDensity, 0.08, 0.95);

    gl_FragColor = vec4(color * (1.05 + fresnel * 0.6 + pulse * 0.45), alpha);
  }
`;

/**
 * Custom Fresnel holographic X-Ray hull shader.
 * Renders outer aerodynamic bodywork as a glowing translucent cyan/era-tinted
 * CAD shell with a gentle breathing scan pulse so internal brakes, steering
 * wheel, harness, KERS, and wheel hubs shine through.
 */
export function createXRayHullMaterial(options?: {
  edgeColor?: string;
  accentColor?: string;
  density?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: XRAY_VERTEX,
    fragmentShader: XRAY_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uEdgeColor: { value: new THREE.Color(options?.edgeColor ?? '#1ec8ff') },
      uCoreColor: { value: new THREE.Color('#041024') },
      uAccentColor: { value: new THREE.Color(options?.accentColor ?? '#ff1e32') },
      uDensity: { value: options?.density ?? 1.0 },
    },
  });
}
