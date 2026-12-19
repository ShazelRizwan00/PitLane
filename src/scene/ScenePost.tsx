import { Bloom, ChromaticAberration, DepthOfField, EffectComposer, SMAA, Vignette } from '@react-three/postprocessing';
import { BlendFunction } from 'postprocessing';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { TierSettings } from './quality';

/**
 * The lens.
 *
 * Everything here is a named constant so the look can be argued about with
 * numbers instead of adjectives. Bloom is deliberately *threshold*-driven, not
 * selective: the scene only puts pixels above `BLOOM_THRESHOLD` where light is
 * genuinely emitted — the W17's rear light and brake discs (raised to HDR
 * emissive on load) and the showroom platform ring. Bodywork highlights sit
 * below it, so paint stays paint.
 */
export const POST = {
  bloomIntensity: 0.66,
  bloomThreshold: 1.28,
  bloomSmoothing: 0.2,
  bloomRadius: 0.75,
  bokehScale: 2.1,
  focusDistance: 9.2,
  focusRange: 5.4,
  aberration: 0.00045,
  vignetteOffset: 0.28,
  vignetteDarkness: 0.56,
} as const;

export function ScenePost({ settings }: { settings: TierSettings }) {
  const aberrationOffset = useMemo(
    () => new THREE.Vector2(POST.aberration, POST.aberration),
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
      {settings.chromaticAberration ? (
        <ChromaticAberration offset={aberrationOffset} radialModulation modulationOffset={0.35} />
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
