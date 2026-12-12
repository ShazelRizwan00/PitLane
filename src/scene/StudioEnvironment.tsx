import { Environment, Lightformer } from '@react-three/drei';

/**
 * Procedural studio environment.
 *
 * The W17's paint is clearcoat over metal flake: without an environment map it
 * reflects nothing and reads as flat plastic, no matter how many spotlights are
 * aimed at it. A real HDR studio would be a 1–3 MB download for a hero that
 * already ships a 6.6 MB car, so the studio is built from drei `Lightformer`
 * softboxes and rendered to a PMREM cubemap once. The result is the long
 * vertical streaks professional car photography lives on.
 *
 * `frames={1}` renders it on demand: the softboxes never move, so the cube is
 * captured once and then costs nothing.
 */
export function StudioEnvironment({ resolution }: { resolution: number }) {
  return (
    <Environment resolution={resolution} frames={1} background={false}>
      {/* Overhead softbox: the broad top highlight along the engine cover. */}
      <Lightformer
        form="rect"
        intensity={2.6}
        color="#ffffff"
        scale={[16, 6, 1]}
        position={[0, 9, 0.5]}
        rotation-x={Math.PI / 2}
      />

      {/* Two tall side strips: the long horizontal reflections on the sidepods. */}
      <Lightformer
        form="rect"
        intensity={4.4}
        color="#eaf2ff"
        scale={[0.55, 12, 1]}
        position={[7.6, 4, 2.4]}
        rotation-y={-Math.PI / 2}
      />
      <Lightformer
        form="rect"
        intensity={3.2}
        color="#dce8ff"
        scale={[0.55, 12, 1]}
        position={[-7.6, 4, -1.6]}
        rotation-y={Math.PI / 2}
      />

      {/* Front kicker: puts a highlight on the nose and front-wing flaps. */}
      <Lightformer
        form="rect"
        intensity={2.2}
        color="#ffffff"
        scale={[9, 1.1, 1]}
        position={[0, 1.4, 11]}
        rotation-y={0}
      />

      {/* Rim strip behind the car: separates the rear wing from the black. */}
      <Lightformer
        form="rect"
        intensity={5}
        color="#ffffff"
        scale={[11, 0.5, 1]}
        position={[0, 1.1, -8]}
      />

      {/* Warm floor bounce so the underside is not a void. */}
      <Lightformer
        form="rect"
        intensity={1.1}
        color="#ffb08a"
        scale={[12, 0.5, 1]}
        position={[0, -1.9, 3]}
        rotation-x={-Math.PI / 2}
      />

      {/* Cool accent for a hint of colour separation on the trailing edges. */}
      <Lightformer
        form="circle"
        intensity={1.6}
        color="#9fc8ff"
        scale={[3.4, 3.4, 1]}
        position={[-5.5, 5.5, -6]}
      />
    </Environment>
  );
}
