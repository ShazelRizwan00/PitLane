import { useReducedMotion, useScroll, useVelocity } from 'motion/react';
import { useEffect, useRef, type ReactNode } from 'react';

const SPOTLIGHT_SIZE = 560;

/**
 * A soft accent light that follows the pointer.
 *
 * Deliberately cheap: no `mix-blend-mode` (that forces a full-viewport composite
 * on every pointer move over the WebGL canvas), no spring, and one rAF-throttled
 * transform write. CSS hides it unless the scene reports the `cinematic` tier, so
 * it never runs on a machine that is already short of frames.
 */
export function CursorSpotlight() {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reduce) return;
    const fine = window.matchMedia('(pointer: fine) and (min-width: 1024px)');
    if (!fine.matches) return;
    const element = ref.current;
    if (!element) return;

    let frame = 0;
    let x = -SPOTLIGHT_SIZE;
    let y = -SPOTLIGHT_SIZE;

    const paint = () => {
      frame = 0;
      element.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    };

    const onMove = (event: PointerEvent) => {
      x = event.clientX - SPOTLIGHT_SIZE / 2;
      y = event.clientY - SPOTLIGHT_SIZE / 2;
      if (frame === 0) frame = window.requestAnimationFrame(paint);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [reduce]);

  if (reduce) return null;

  return <div ref={ref} className="cursor-spotlight" aria-hidden />;
}

/**
 * Marquee whose speed reacts to scroll velocity: flick the page and the rail
 * accelerates, stop and it settles back to its slow drift. The animation itself
 * stays in CSS (compositor-only transform), so the reduced-motion override still
 * switches it off.
 */
export function VelocityMarquee({
  children,
  className,
  duration = 42,
}: {
  children: ReactNode;
  className?: string;
  duration?: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const reduce = useReducedMotion();
  const { scrollY } = useScroll();
  const velocity = useVelocity(scrollY);

  useEffect(() => {
    const element = ref.current;
    if (!element || reduce) return;
    const unsubscribe = velocity.on('change', (value) => {
      const speed = Math.min(3600, Math.abs(value));
      // 3600 px/s of scroll roughly halves the duration.
      const next = Math.max(duration * 0.35, duration / (1 + speed / 2600));
      element.style.setProperty('--marquee-duration', `${next.toFixed(2)}s`);
    });
    return () => unsubscribe();
  }, [velocity, reduce, duration]);

  return (
    <div className={className} ref={ref}>
      {children}
    </div>
  );
}
