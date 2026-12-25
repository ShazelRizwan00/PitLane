import { useMemo } from 'react';
import type { Race } from '@shared/schemas';
import { WORLD_POLYGONS } from './worldPolygons';

function project([lng, lat]: [number, number]): [number, number] {
  return [((lng + 180) / 360) * 1000, ((90 - lat) / 180) * 500];
}

/**
 * Lightweight flat animated SVG world map used automatically on phones (< 768px)
 * and weak/reduced-quality devices in place of the WebGL 3D globe.
 */
export function FlatWorldMap({
  rounds,
  activeRound,
  accentColor,
  phase,
}: {
  rounds: Race[];
  activeRound: number;
  accentColor: string;
  phase: 'liftoff' | 'journey' | 'finale';
}) {
  const landPaths = useMemo(
    () =>
      WORLD_POLYGONS.map((poly) =>
        poly
          .map((pt, idx) => {
            const [x, y] = project(pt);
            return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
          })
          .join(' ') + ' Z'
      ),
    []
  );

  const stops = useMemo(
    () =>
      rounds.map((r) => {
        const [x, y] = project([r.circuit.long, r.circuit.lat]);
        return { round: r.round, x, y };
      }),
    [rounds]
  );

  const arcs = useMemo(() => {
    const out: { d: string; roundTo: number }[] = [];
    for (let i = 1; i < stops.length; i += 1) {
      const a = stops[i - 1]!;
      const b = stops[i]!;
      // Avoid giant horizontal jump lines across the dateline for Pacific legs
      if (Math.abs(b.x - a.x) > 580) continue;
      const mx = (a.x + b.x) / 2;
      const my = Math.min(a.y, b.y) - Math.min(72, Math.hypot(b.x - a.x, b.y - a.y) * 0.28);
      out.push({
        d: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${mx.toFixed(1)} ${Math.max(10, my).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
        roundTo: b.round,
      });
    }
    return out;
  }, [stops]);

  const activeStop = stops.find((s) => s.round === activeRound) ?? stops[0];

  const viewBox = useMemo(() => {
    if (phase === 'journey' && activeStop) {
      const w = 360;
      const h = 420;
      const x = Math.max(0, Math.min(1000 - w, activeStop.x - w / 2));
      const y = Math.max(0, Math.min(500 - h, activeStop.y - h * 0.36));
      return `${x.toFixed(1)} ${y.toFixed(1)} ${w} ${h}`;
    }
    return '0 0 1000 500';
  }, [phase, activeStop]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#04060E]">
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background: `radial-gradient(circle at 50% 45%, ${accentColor}26, transparent 62%)`,
        }}
        aria-hidden
      />
      <svg
        viewBox={viewBox}
        className="h-full w-full transition-[viewBox] duration-700 ease-out"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="World tour route map showing all 23 F1 venues"
      >
        {/* Subtle graticule */}
        {[125, 250, 375].map((y) => (
          <line key={`h-${y}`} x1={0} x2={1000} y1={y} y2={y} stroke="rgba(243,239,230,0.05)" strokeWidth={0.8} />
        ))}
        {[200, 400, 600, 800].map((x) => (
          <line key={`v-${x}`} x1={x} x2={x} y1={0} y2={500} stroke="rgba(243,239,230,0.05)" strokeWidth={0.8} />
        ))}

        {/* Landmasses */}
        {landPaths.map((d, i) => (
          <path key={i} d={d} fill="#0c1528" stroke="rgba(243,239,230,0.14)" strokeWidth={0.9} />
        ))}

        {/* Flight arcs */}
        {arcs.map((arc) => {
          const lit = phase === 'finale' || arc.roundTo <= activeRound;
          return (
            <path
              key={arc.roundTo}
              d={arc.d}
              fill="none"
              stroke={lit ? accentColor : 'rgba(243,239,230,0.2)'}
              strokeOpacity={lit ? 0.78 : 0.35}
              strokeWidth={lit ? 1.6 : 0.9}
              strokeDasharray={lit ? undefined : '4 5'}
            />
          );
        })}

        {/* 23 Venue dots */}
        {stops.map((stop) => {
          const isActive = stop.round === activeRound;
          const lit = phase === 'finale' || stop.round <= activeRound;
          return (
            <g key={stop.round}>
              {isActive ? (
                <circle
                  cx={stop.x}
                  cy={stop.y}
                  r={14}
                  fill="none"
                  stroke={accentColor}
                  strokeWidth={1.6}
                  opacity={0.75}
                />
              ) : null}
              <circle
                cx={stop.x}
                cy={stop.y}
                r={isActive ? 5 : lit ? 3 : 2.2}
                fill={isActive ? '#f3efe6' : lit ? accentColor : 'rgba(243,239,230,0.55)'}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
