import * as THREE from 'three';

export interface CarShaderUniforms {
  uTime: { value: number };
  uRimColor: { value: THREE.Color };
  uRimStrength: { value: number };
  uScanZ: { value: number };
  uScanWidth: { value: number };
  uScanIntensity: { value: number };
  uScanColor: { value: THREE.Color };
}

export function createCarShaderUniforms(accentHex = '#ff1e32'): CarShaderUniforms {
  return {
    uTime: { value: 0 },
    uRimColor: { value: new THREE.Color(accentHex) },
    uRimStrength: { value: 0.42 },
    uScanZ: { value: 99 },
    uScanWidth: { value: 0.36 },
    uScanIntensity: { value: 0 },
    uScanColor: { value: new THREE.Color(accentHex) },
  };
}

/**
 * Injects non-destructive cinema shader FX directly into the car's PBR
 * `MeshStandardMaterial` while preserving 100% of authored 4K decals,
 * normal maps, and metallic-roughness maps:
 *
 * 1. Micro Fresnel rim sculpting tinted by the active era accent
 * 2. Bodywork-reactive HDR laser cut-line & micro-grid burned directly onto
 *    the car's 3D surface as the holographic scan plane sweeps nose-to-tail
 */
export function injectCarCinemaShader(
  material: THREE.MeshStandardMaterial,
  uniforms: CarShaderUniforms
): void {
  material.customProgramCacheKey = () => 'pitlane-car-cinema-v1';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uRimColor = uniforms.uRimColor;
    shader.uniforms.uRimStrength = uniforms.uRimStrength;
    shader.uniforms.uScanZ = uniforms.uScanZ;
    shader.uniforms.uScanWidth = uniforms.uScanWidth;
    shader.uniforms.uScanIntensity = uniforms.uScanIntensity;
    shader.uniforms.uScanColor = uniforms.uScanColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec3 vCinemaWorldPos;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vec4 cinemaWp = modelMatrix * vec4(transformed, 1.0);
        vCinemaWorldPos = cinemaWp.xyz;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        uniform float uScanZ;
        uniform float uScanWidth;
        uniform float uScanIntensity;
        uniform vec3 uScanColor;
        varying vec3 vCinemaWorldPos;
        `
      )
      .replace(
        '#include <tonemapping_fragment>',
        /* glsl */ `
        // 1) Micro Fresnel rim sculpting for satin-navy aero silhouettes
        float cinemaNdv = abs(dot(normalize(vNormal), normalize(vViewPosition)));
        float cinemaRim = pow(1.0 - clamp(cinemaNdv, 0.0, 1.0), 3.6);
        gl_FragColor.rgb += uRimColor * cinemaRim * uRimStrength;

        // 2) Bodywork-reactive HDR laser cut-line & micro-grid
        if (uScanIntensity > 0.005) {
          float cinemaDist = abs(vCinemaWorldPos.z - uScanZ);
          float cinemaLine = exp(-pow(cinemaDist / 0.028, 2.0)) * 3.6;
          float cinemaBand = exp(-pow(cinemaDist / max(0.04, uScanWidth), 2.0));
          float gx = smoothstep(0.84, 0.98, sin(vCinemaWorldPos.x * 36.0) * 0.5 + 0.5);
          float gy = smoothstep(0.84, 0.98, sin(vCinemaWorldPos.y * 36.0) * 0.5 + 0.5);
          float cinemaGrid = max(gx, gy);
          float cinemaGlow = (cinemaLine + cinemaBand * (0.42 + cinemaGrid * 0.72)) * uScanIntensity;
          gl_FragColor.rgb += uScanColor * cinemaGlow;
        }

        #include <tonemapping_fragment>
        `
      );
  };
}
