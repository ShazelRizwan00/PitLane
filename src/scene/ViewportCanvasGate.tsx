import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Mounts secondary WebGL stages only while near/inside the viewport so
 * offscreen 3D canvases consume zero GPU and never compete with the Hero stage.
 */
export function ViewportCanvasGate({
  children,
  className = '',
  minHeight = '340px',
  label = 'Initializing 3D telemetry stage',
}: {
  children: ReactNode;
  className?: string;
  minHeight?: string;
  label?: string;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = hostRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setVisible(Boolean(entry?.isIntersecting));
      },
      { rootMargin: '220px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={hostRef} className={`relative overflow-hidden bg-ink ${className}`} style={{ minHeight }}>
      {visible ? (
        children
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(60%_50%_at_50%_50%,#10131c_0%,#050608_78%)]">
          <span className="eyebrow text-ash-dim">{label}</span>
        </div>
      )}
    </div>
  );
}
