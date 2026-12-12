import { motion, useReducedMotion, useScroll } from 'motion/react';
import { useRef, type ReactNode } from 'react';

/**
 * Sticky section head.
 *
 * The head pins under the nav while its section scrolls, and a hairline under it
 * fills with that section's scroll progress — so the visitor always knows where
 * they are without a progress bar bolted onto the page. The reveal is on the
 * inner block: a transform on the sticky ancestor would break pinning.
 */
export function SectionHeading({
  index,
  eyebrow,
  title,
  description,
  action,
}: {
  index: string;
  eyebrow: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  const scope = useRef<HTMLElement | null>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: scope,
    offset: ['start 18%', 'end 25%'],
  });

  return (
    <div
      className="sticky top-16 z-20 -mt-px mb-8 border-b border-line bg-ink"
      ref={(node) => {
        scope.current = (node?.closest('section') ?? node?.parentElement ?? null) as HTMLElement | null;
      }}
    >
      <motion.div
        className="flex flex-wrap items-end justify-between gap-6 pb-4 pt-4"
        initial={reduce ? undefined : { opacity: 0, y: 10 }}
        whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-8% 0px' }}
        transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="flex items-start gap-5">
          <span className="num pt-1 text-[11px] tracking-[0.2em] text-ash-dim">{index}</span>
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 className="display mt-3 max-w-[24ch] text-chalk">{title}</h2>
            {description ? (
              <p className="mt-3 max-w-xl text-[12.5px] leading-relaxed text-ash">{description}</p>
            ) : null}
          </div>
        </div>
        {action}
      </motion.div>

      <motion.div
        className="h-px origin-left bg-accent/80"
        style={{ scaleX: reduce ? 1 : scrollYProgress }}
        aria-hidden
      />
    </div>
  );
}
