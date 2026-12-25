import { Environment, Lightformer } from '@react-three/drei';

/**
 * High-contrast commercial automotive studio environment.
 *
 * Sculpted to carve satin-navy Red Bull carbon bodywork and gleam cleanly
 * across the rain-slicked wet obsidian floor:
 * - Razor-crisp overhead titanium spine light blade
 * - Dual asymmetric side shoulder softbox strips (ice-white + warm gold)
 * - Front nose low kicker + rear wing separation rim blade
 * - Dynamic era-tinted rear cathedral kicker circle
 */
export function StudioEnvironment({
  resolution,
  accentColor = '#ff1e32',
}: {
  resolution: number;
  accentColor?: string;
}) {
  return (
    <Environment resolution={resolution} frames={1} background={false}>
      {/* Primary overhead spine blade */}
      <Lightformer
        form="rect"
        intensity={4.2}
        color="#f7f9ff"
        scale={[1.4, 15, 1]}
        position={[0, 9.0, 0.2]}
        rotation-x={Math.PI / 2}
        rotation-z={Math.PI / 2}
      />

      {/* Secondary soft overhead wing fill */}
      <Lightformer
        form="rect"
        intensity={2.2}
        color="#dce8ff"
        scale={[14, 4.4, 1]}
        position={[0, 8.2, 1.4]}
        rotation-x={Math.PI / 2}
      />

      {/* Side shoulder strips sculpting sidepods & halo */}
      <Lightformer
        form="rect"
        intensity={5.0}
        color="#eef4ff"
        scale={[0.55, 12, 1]}
        position={[7.4, 3.6, 2.2]}
        rotation-y={-Math.PI / 2}
      />
      <Lightformer
        form="rect"
        intensity={3.8}
        color="#ffe6a0"
        scale={[0.55, 12, 1]}
        position={[-7.4, 3.6, -1.4]}
        rotation-y={Math.PI / 2}
      />

      {/* Low front nose kicker */}
      <Lightformer
        form="rect"
        intensity={3.0}
        color="#ffffff"
        scale={[9.5, 1.0, 1]}
        position={[0, 1.35, 11.2]}
      />

      {/* Rear rim blade separating dark carbon rear wing from cathedral mist */}
      <Lightformer
        form="rect"
        intensity={6.0}
        color="#ffffff"
        scale={[12, 0.5, 1]}
        position={[0, 1.25, -8.5]}
      />

      {/* Subtle warm floor bounce */}
      <Lightformer
        form="rect"
        intensity={0.9}
        color="#ffd000"
        scale={[12, 0.55, 1]}
        position={[0, -2.0, 2.8]}
        rotation-x={-Math.PI / 2}
      />

      {/* Cool floor counter-bounce */}
      <Lightformer
        form="rect"
        intensity={0.75}
        color="#1ec8ff"
        scale={[10, 0.5, 1]}
        position={[0, -1.9, -2.5]}
        rotation-x={-Math.PI / 2}
      />

      {/* Dynamic era-accent rear rim kicker */}
      <Lightformer
        form="circle"
        intensity={2.8}
        color={accentColor}
        scale={[4.5, 4.5, 1]}
        position={[-5.2, 5.0, -6.2]}
      />
    </Environment>
  );
}
