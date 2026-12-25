/**
 * Shared-scale points sparkline (0 → leaderMax).
 * Every driver's sparkline uses the exact same ceiling so a 10-point curve
 * never looks visually equal to a 442-point championship curve.
 */
export function SharedSparkline({
  values,
  maxPoints,
  color,
  width = 88,
  height = 28,
  dashed = false,
}: {
  values: number[];
  maxPoints: number;
  color: string;
  width?: number;
  height?: number;
  dashed?: boolean;
}) {
  if (values.length < 2) {
    return <span className="num text-[10px] text-ash-dim">—</span>;
  }
  const safeMax = Math.max(1, maxPoints);
  const pad = 2;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2;

  const pts = values
    .map((v, idx) => {
      const x = pad + (idx / (values.length - 1)) * plotW;
      const y = pad + plotH - (Math.max(0, v) / safeMax) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const lastX = pad + plotW;
  const lastVal = values[values.length - 1] ?? 0;
  const lastY = pad + plotH - (Math.max(0, lastVal) / safeMax) * plotH;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className="block overflow-visible"
      aria-hidden
    >
      <line
        x1={pad}
        x2={width - pad}
        y1={height - pad}
        y2={height - pad}
        stroke="rgba(243,239,230,0.1)"
        strokeWidth={0.8}
      />
      <polyline
        points={pts}
        fill="none"
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
        strokeLinecap="round"
        strokeDasharray={dashed ? '3 2.5' : undefined}
      />
      <circle cx={lastX} cy={lastY} r={1.9} fill={color} />
    </svg>
  );
}
