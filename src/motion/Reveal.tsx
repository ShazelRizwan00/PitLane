import { motion, useReducedMotion, type Variants } from 'motion/react';
import type { ReactNode } from 'react';
import { fadeUp, maskUp, springs, staggerContainer } from './presets';

interface RevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
  variant?: 'fade' | 'mask';
  once?: boolean;
}

/** Scroll-triggered reveal. Collapses to a plain div under reduced motion. */
export function Reveal({ children, className, delay = 0, variant = 'fade', once = true }: RevealProps) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;

  const variants: Variants = variant === 'mask' ? maskUp : fadeUp;
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={{ once, margin: '-8% 0px -8% 0px' }}
      variants={variants}
      transition={{ delay }}
    >
      {children}
    </motion.div>
  );
}

interface StaggerProps {
  children: ReactNode;
  className?: string;
  delayChildren?: number;
  staggerChildren?: number;
}

/** Parent for staggered children (use `<RevealItem>` inside). */
export function Stagger({ children, className, delayChildren = 0.04, staggerChildren = 0.06 }: StaggerProps) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, margin: '-6% 0px' }}
      variants={staggerContainer(staggerChildren, delayChildren)}
    >
      {children}
    </motion.div>
  );
}

export function RevealItem({ children, className }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} variants={fadeUp}>
      {children}
    </motion.div>
  );
}

interface WordsProps {
  text: string;
  className?: string;
  wordClassName?: string;
  delay?: number;
}

/** Per-word cinematic heading reveal. Screen readers get a single string. */
export function Words({ text, className, wordClassName, delay = 0 }: WordsProps) {
  const reduce = useReducedMotion();
  if (reduce) return <span className={className}>{text}</span>;

  return (
    <motion.span
      className={className}
      initial="hidden"
      animate="visible"
      variants={staggerContainer(0.055, delay)}
      aria-label={text}
    >
      {text.split(' ').map((word, index) => (
        <span key={`${word}-${index}`} className="inline-block overflow-hidden align-bottom">
          <motion.span
            className={`inline-block ${wordClassName ?? ''}`}
            variants={{
              hidden: { y: '110%', opacity: 0 },
              visible: { y: '0%', opacity: 1, transition: springs.glide },
            }}
          >
            {word}
            {index < text.split(' ').length - 1 ? '\u00A0' : ''}
          </motion.span>
        </span>
      ))}
    </motion.span>
  );
}
