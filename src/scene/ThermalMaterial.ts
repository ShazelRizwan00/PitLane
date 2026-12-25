import * as THREE from 'three';

const THERMAL_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vec4 mvPos = viewMatrix * wp;
    vNormalView = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const THERMAL_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAccentColor;
  varying vec3 vWorldPos;
  varying vec3 vNormalView;
  varying vec3 vViewDir;

  void main() {
    vec3 p = vWorldPos;
    float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
    float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.4);

    // Base dark wind-tunnel CFD carbon substrate
    vec3 base = vec3(0.015, 0.025, 0.055);

    // Aero downforce pressure zones (front wing, floor/sidepod undercut, rear wing/diffuser)
    float frontAero = smoothstep(1.35, 2.55, p.z) * (1.0 - smoothstep(0.45, 0.88, p.y));
    float sidepodAero = smoothstep(0.32, 0.78, abs(p.x)) * (1.0 - smoothstep(0.4, 0.72, p.y)) * smoothstep(-1.7, 1.4, p.z);
    float rearAero = smoothstep(-1.35, -2.55, p.z) * smoothstep(0.2, 0.95, p.y);
    float pressure = clamp(frontAero * 0.95 + sidepodAero * 0.7 + rearAero * 0.9, 0.0, 1.0);

    // Animated streamwise pressure-wave contour lines
    float flowWave = pow(fract(p.z * 2.2 + uTime * 1.4), 6.0);
    vec3 cCyan = vec3(0.0, 0.9, 1.0);
    vec3 cCobalt = vec3(0.11, 0.3, 1.0);
    vec3 cViolet = vec3(0.61, 0.3, 1.0);
    vec3 aeroCol = mix(cCobalt, cCyan, smoothstep(0.15, 0.75, pressure));
    aeroCol = mix(aeroCol, cViolet, smoothstep(0.68, 1.0, pressure) * 0.65);

    // Thermal zones: engine cover / exhaust plenum + front & rear brake ducts
    float engineCore = exp(-pow(p.x / 0.38, 2.0))
      * smoothstep(-2.35, -1.6, p.z) * (1.0 - smoothstep(-0.35, 0.15, p.z))
      * smoothstep(0.18, 0.65, p.y);
    float brakeFront = smoothstep(0.54, 0.78, abs(p.x)) * exp(-pow((p.z - 1.65) / 0.42, 2.0)) * (1.0 - smoothstep(0.55, 0.85, p.y));
    float brakeRear = smoothstep(0.54, 0.78, abs(p.x)) * exp(-pow((p.z + 1.65) / 0.42, 2.0)) * (1.0 - smoothstep(0.55, 0.85, p.y));
    float pulse = 0.88 + 0.12 * sin(uTime * 5.2 + p.z * 3.0);
    float heat = clamp((engineCore * 1.05 + (brakeFront + brakeRear) * 1.15) * pulse, 0.0, 1.25);

    vec3 cCrimson = vec3(1.0, 0.12, 0.2);
    vec3 cAmber = vec3(1.0, 0.67, 0.0);
    vec3 cWhiteHot = vec3(1.85, 1.72, 1.45);
    vec3 heatCol = mix(cCrimson, cAmber, smoothstep(0.25, 0.75, heat));
    heatCol = mix(heatCol, cWhiteHot, smoothstep(0.82, 1.22, heat));

    // Elevation & longitudinal blueprint wireframe grid
    float yLine = smoothstep(0.95, 0.995, sin(p.y * 46.0) * 0.5 + 0.5);
    float zLine = smoothstep(0.95, 0.995, sin(p.z * 28.0) * 0.5 + 0.5);
    float grid = max(yLine * 0.8, zLine * 0.65);

    vec3 color = base;
    color = mix(color, aeroCol * (1.1 + flowWave * 0.85), pressure * 0.82);
    color = mix(color, heatCol * 1.35, clamp(heat * 0.95, 0.0, 1.0));
    color += mix(cCyan, uAccentColor, 0.35) * grid * 0.24;
    color += mix(aeroCol, cCyan, 0.5) * fresnel * 0.75;

    // Subtle elevation specular highlight so aero curves stay crisp
    float spec = pow(clamp(dot(normalize(vNormalView), normalize(vec3(0.4, 0.85, 0.5))), 0.0, 1.0), 18.0);
    color += vec3(0.9, 0.96, 1.0) * spec * 0.25;

    gl_FragColor = vec4(color, 0.96);
  }
`;

/**
 * Custom animated F1 CFD Aero-Thermal heatmap shader.
 * Visualizes high-pressure downforce zones (cyan/cobalt/violet) and molten
 * engine/brake thermal cores (crimson/amber/white-hot) across the 3D chassis.
 */
export function createThermalCfdMaterial(accentColor = '#ff1e32'): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: THERMAL_VERTEX,
    fragmentShader: THERMAL_FRAGMENT,
    transparent: false,
    depthWrite: true,
    side: THREE.DoubleSide,
    toneMapped: false,
    uniforms: {
      uTime: { value: 0 },
      uAccentColor: { value: new THREE.Color(accentColor) },
    },
  });
}
