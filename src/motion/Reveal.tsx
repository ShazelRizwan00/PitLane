import {
  motion,
  useInView,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type Variants,
} from 'motion/react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { easeOutExpo, fadeUp, maskUp, springs, staggerContainer } from './presets';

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

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

/**
 * Spring-damped rolling tabular numeral.
 * Mutates the span's textContent directly via useMotionValueEvent so
 * parent components never re-render per frame.
 */
export function AnimatedNumber({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  className,
}: AnimatedNumberProps) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const spring = useSpring(value, { stiffness: 140, damping: 24, mass: 0.8 });

  useEffect(() => {
    spring.set(value);
  }, [value, spring]);

  useMotionValueEvent(spring, 'change', (latest) => {
    if (reduce || !ref.current) return;
    ref.current.textContent = `${prefix}${latest.toFixed(decimals)}${suffix}`;
  });

  const formatted = `${prefix}${value.toFixed(decimals)}${suffix}`;
  if (reduce) return <span className={className}>{formatted}</span>;

  return (
    <span ref={ref} className={className}>
      {formatted}
    </span>
  );
}

/** Architectural horizontal/vertical mask unveil for editorial headings. */
export function MaskReveal({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, clipPath: 'inset(0% 100% 0% 0%)' }}
      whileInView={{ opacity: 1, clipPath: 'inset(0% 0% 0% 0%)' }}
      viewport={{ once: true, margin: '-8% 0px' }}
      transition={{ duration: 0.72, delay, ease: easeOutExpo }}
    >
      {children}
    </motion.div>
  );
}

/**
 * Interactive 3D pointer-tilt container with live cursor-tracking specular sheen.
 * Collapses to a static wrapper under `prefers-reduced-motion`.
 */
export function TiltCard({
  children,
  className = '',
  maxTilt = 4.5,
}: {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}) {
  const reduce = useReducedMotion();
  const cardRef = useRef<HTMLDivElement | null>(null);
  const rotX = useSpring(0, { stiffness: 260, damping: 26 });
  const rotY = useSpring(0, { stiffness: 260, damping: 26 });

  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  const handleMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / Math.max(1, rect.width);
    const py = (event.clientY - rect.top) / Math.max(1, rect.height);
    el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    rotY.set((px - 0.5) * maxTilt * 2);
    rotX.set((0.5 - py) * maxTilt * 2);
  };

  const handleLeave = () => {
    rotX.set(0);
    rotY.set(0);
  };

  return (
    <motion.div
      ref={cardRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      style={{
        transformPerspective: 900,
        rotateX: rotX,
        rotateY: rotY,
      }}
      className={`group relative ${className}`}
    >
      {children}
      <div className="tilt-sheen" aria-hidden />
    </motion.div>
  );
}

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789·';

/** Rapid pit-wall telemetry text decoder on viewport entry. */
export function ScrambleText({ text, className }: { text: string; className?: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, margin: '-5% 0px' });
  const [display, setDisplay] = useState(text);

  useEffect(() => {
    if (reduce || !inView) {
      setDisplay(text);
      return;
    }
    let frame = 0;
    const totalFrames = 14;
    const timer = window.setInterval(() => {
      frame += 1;
      const progress = frame / totalFrames;
      const resolvedCount = Math.floor(progress * text.length);
      const next = text
        .split('')
        .map((char, idx) => {
          if (char === ' ' || idx < resolvedCount) return char;
          return GLYPHS[Math.floor(Math.random() * GLYPHS.length)] ?? char;
        })
        .join('');
      setDisplay(next);
      if (frame >= totalFrames) {
        window.clearInterval(timer);
        setDisplay(text);
      }
    }, 26);

    return () => window.clearInterval(timer);
  }, [text, inView, reduce]);

  return (
    <span ref={ref} className={className} aria-label={text}>
      {display}
    </span>
  );
}

/** Scroll-linked vertical parallax wrapper for giant architectural watermarks. */
export function ParallaxWatermark({
  text,
  className = '',
}: {
  text: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [-28, 28]);

  return (
    <motion.span
      ref={ref}
      style={reduce ? undefined : { y }}
      className={`monument-num ${className}`}
      aria-hidden
    >
      {text}
    </motion.span>
  );
}
