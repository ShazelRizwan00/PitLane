import { Bloom, ChromaticAberration, DepthOfField, EffectComposer, SMAA, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { TierSettings } from './quality';

/**
 * The cinema lens.
 *
 * Bloom is deliberately threshold-driven so paint stays crisp while emitted
 * HDR highlights (rear lights, molten brake rotors, titanium sparks, cathedral
 * light blades, vertical monolith slits, and laser cut-line) radiate cleanly.
 * Chromatic aberration engages strictly during Velocity 330 mode so static
 * 4K studio decals stay razor-sharp.
 */
export const POST = {
  bloomIntensity: 0.72,
  bloomThreshold: 1.2,
  bloomSmoothing: 0.22,
  bloomRadius: 0.78,
  bokehScale: 2.1,
  focusDistance: 9.2,
  focusRange: 5.4,
  aberration: 0.0007,
  noiseOpacity: 0.024,
  vignetteOffset: 0.26,
  vignetteDarkness: 0.58,
} as const;

export function ScenePost({
  settings,
  velocityMode = false,
}: {
  settings: TierSettings;
  velocityMode?: boolean;
}) {
  const aberrationOffset = useMemo(
    () => new THREE.Vector2(POST.aberration, POST.aberration * 0.6),
    []
  );

  if (!settings.composer) return null;

  return (
    <EffectComposer
      multisampling={0}
      enableNormalPass={false}
      frameBufferType={THREE.HalfFloatType}
    >
      <Bloom
        intensity={POST.bloomIntensity}
        luminanceThreshold={POST.bloomThreshold}
        luminanceSmoothing={POST.bloomSmoothing}
        mipmapBlur
        radius={POST.bloomRadius}
        resolutionScale={settings.bloomScale}
      />
      {settings.depthOfField ? (
        <DepthOfField
          worldFocusDistance={POST.focusDistance}
          worldFocusRange={POST.focusRange}
          bokehScale={POST.bokehScale}
          resolutionScale={settings.dofScale}
        />
      ) : null}
      {velocityMode ? (
        <ChromaticAberration offset={aberrationOffset} radialModulation modulationOffset={0.32} />
      ) : null}
      <Vignette
        offset={POST.vignetteOffset}
        darkness={POST.vignetteDarkness}
        eskil={false}
        blendFunction={BlendFunction.NORMAL}
      />
      {settings.smaa ? <SMAA /> : null}
    </EffectComposer>
  );
}
