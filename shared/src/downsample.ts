/**
 * Largest-Triangle-Three-Buckets downsampling.
 *
 * OpenF1 car data arrives at ~3.7Hz per driver, which is far more points than a
 * chart or a JSON payload needs. LTTB keeps the shape of the trace (braking
 * spikes, top-speed plateaus) instead of averaging them away.
 */
export function downsampleLttb<T>(
  data: readonly T[],
  threshold: number,
  x: (point: T) => number,
  y: (point: T) => number
): T[] {
  const length = data.length;
  if (threshold >= length || threshold <= 2) return [...data];

  const sampled: T[] = [];
  const bucketSize = (length - 2) / (threshold - 2);
  const first = data[0];
  const last = data[length - 1];
  if (!first || !last) return [...data];

  sampled.push(first);
  let a = 0;

  for (let i = 0; i < threshold - 2; i += 1) {
    const avgRangeStart = Math.floor((i + 1) * bucketSize) + 1;
    const avgRangeEnd = Math.min(Math.floor((i + 2) * bucketSize) + 1, length);
    let avgX = 0;
    let avgY = 0;
    let avgCount = 0;
    for (let j = avgRangeStart; j < avgRangeEnd; j += 1) {
      const point = data[j];
      if (!point) continue;
      avgX += x(point);
      avgY += y(point);
      avgCount += 1;
    }
    if (avgCount === 0) continue;
    avgX /= avgCount;
    avgY /= avgCount;

    const rangeStart = Math.floor(i * bucketSize) + 1;
    const rangeEnd = Math.floor((i + 1) * bucketSize) + 1;
    const pointA = data[a] ?? first;
    const ax = x(pointA);
    const ay = y(pointA);

    let maxArea = -1;
    let chosen = data[rangeStart] ?? pointA;
    for (let j = rangeStart; j < Math.min(rangeEnd, length); j += 1) {
      const point = data[j];
      if (!point) continue;
      const area = Math.abs((ax - avgX) * (y(point) - ay) - (ax - x(point)) * (avgY - ay)) * 0.5;
      if (area > maxArea) {
        maxArea = area;
        chosen = point;
      }
    }

    sampled.push(chosen);
    a = Math.max(0, data.indexOf(chosen));
  }

  sampled.push(last);
  return sampled;
}
