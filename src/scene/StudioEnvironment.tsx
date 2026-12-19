import { Environment, Lightformer } from '@react-three/drei';

/**
 * Procedural Milton Keynes Night-Launch studio environment.
 *
 * Tuned specifically to sculpt the matte midnight-navy Red Bull RB22 carbon
 * bodywork and sunburst yellow airbox with crisp titanium-white overhead blades,
 * electric-cyan side strips, and a racing-crimson rear rim accent.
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
      {/* Overhead titanium-white light blade for matte navy sculpting */}
      <Lightformer
        form="rect"
        intensity={3.4}
        color="#f5f8ff"
        scale={[16, 5.4, 1]}
        position={[0, 9.2, 0.5]}
        rotation-x={Math.PI / 2}
      />

      {/* Tall side softboxes: cool blue + warm sunburst gold sidepod reflections */}
      <Lightformer
        form="rect"
        intensity={4.5}
        color="#e8f2ff"
        scale={[0.6, 12, 1]}
        position={[7.6, 4, 2.4]}
        rotation-y={-Math.PI / 2}
      />
      <Lightformer
        form="rect"
        intensity={3.5}
        color="#ffe9a8"
        scale={[0.6, 12, 1]}
        position={[-7.6, 4, -1.6]}
        rotation-y={Math.PI / 2}
      />

      {/* Front nose kicker */}
      <Lightformer
        form="rect"
        intensity={2.6}
        color="#ffffff"
        scale={[9, 1.2, 1]}
        position={[0, 1.5, 11]}
        rotation-y={0}
      />

      {/* Rear rim strip separating dark carbon rear wing from midnight space */}
      <Lightformer
        form="rect"
        intensity={5.4}
        color="#ffffff"
        scale={[11, 0.55, 1]}
        position={[0, 1.15, -8.2]}
      />

      {/* Subtle warm sunburst floor bounce */}
      <Lightformer
        form="rect"
        intensity={0.8}
        color="#ffd000"
        scale={[12, 0.6, 1]}
        position={[0, -1.9, 3]}
        rotation-x={-Math.PI / 2}
      />

      {/* Dynamic racing-crimson / team rim accent */}
      <Lightformer
        form="circle"
        intensity={2.4}
        color={accentColor}
        scale={[4.0, 4.0, 1]}
        position={[-5.5, 5.2, -6]}
      />
    </Environment>
  );
}
