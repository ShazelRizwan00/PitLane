import { Html } from '@react-three/drei';
import { motion } from 'motion/react';

export interface CalloutDatum {
  id: string;
  anchor: [number, number, number];
  label: string;
  value: string;
  detail?: string;
  /** Chapter (0-based) from which this callout is in play. */
  fromChapter: number;
}

interface CarCalloutsProps {
  callouts: CalloutDatum[];
  chapter: number;
  reducedMotion: boolean;
  hidden?: boolean;
}

/**
 * Callouts anchored to the car itself.
 *
 * drei `Html` keeps them in the DOM — selectable text, real type, no sprite
 * atlas — while `occlude` raycasts against the scene so a marker disappears
 * behind the bodywork instead of floating through it. Every value here comes
 * from the API; nothing is typed by hand.
 */
export function CarCallouts({ callouts, chapter, reducedMotion, hidden = false }: CarCalloutsProps) {
  return (
    <group>
      {callouts.map((callout) => {
        const active = !hidden && chapter >= callout.fromChapter;
        return (
          <Html
            key={callout.id}
            position={callout.anchor}
            occlude
            zIndexRange={[20, 0]}
            style={{ pointerEvents: 'none' }}
          >
            <motion.div
              className="callout"
              initial={false}
              animate={{
                opacity: active ? 1 : 0,
                y: active ? 0 : 8,
              }}
              transition={{ duration: reducedMotion ? 0 : 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              <span className="callout-dot" aria-hidden />
              <span className="callout-label">{callout.label}</span>
              <span className="callout-value">{callout.value}</span>
              {callout.detail ? <span className="callout-detail">{callout.detail}</span> : null}
            </motion.div>
          </Html>
        );
      })}
    </group>
  );
}
