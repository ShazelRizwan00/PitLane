import { motion, useReducedMotion, useScroll } from 'motion/react';
import { useRef, type ReactNode } from 'react';

/**
 * Asymmetric Swiss Motorsport editorial section heading with a clean
 * scroll-linked Racing Crimson hairline.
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
    offset: ['start 85%', 'end 30%'],
  });

  return (
    <div
      className="relative mb-10 border-b border-line"
      ref={(node) => {
        scope.current = (node?.closest('section') ?? node?.parentElement ?? null) as HTMLElement | null;
      }}
    >
      <motion.div
        className="flex flex-wrap items-end justify-between gap-6 pb-5"
        initial={reduce ? undefined : { opacity: 0, y: 12 }}
        whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
        viewport={{ once: true, margin: '-8% 0px' }}
        transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="flex items-start gap-4 sm:gap-5">
          <span className="num rounded-[3px] border border-line bg-ink-raised px-2 py-0.5 text-[11px] font-medium text-gold">
            {index}
          </span>
          <div>
            <p className="eyebrow text-ash">{eyebrow}</p>
            <h2 className="display mt-2 max-w-[24ch] text-chalk">{title}</h2>
            {description ? (
              <p className="mt-2.5 max-w-xl text-[13.5px] leading-relaxed text-ash">{description}</p>
            ) : null}
          </div>
        </div>
        {action}
      </motion.div>

      <motion.div
        className="h-[1.5px] origin-left bg-accent"
        style={{ scaleX: reduce ? 1 : scrollYProgress }}
        aria-hidden
      />
    </div>
  );
}
