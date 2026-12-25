import type { Race, SeasonRoundResults } from '@shared/schemas';
import type { QualityPreference } from '@/scene/quality';

export type TimeMode = 'track' | 'local' | 'utc';

/** Authoritative IANA timezones for F1 circuits (supports automatic DST). */
export const CIRCUIT_TIMEZONES: Record<string, string> = {
  albert_park: 'Australia/Melbourne',
  shanghai: 'Asia/Shanghai',
  suzuka: 'Asia/Tokyo',
  bahrain: 'Asia/Bahrain',
  jeddah: 'Asia/Riyadh',
  miami: 'America/New_York',
  imola: 'Europe/Rome',
  monaco: 'Europe/Monaco',
  catalunya: 'Europe/Madrid',
  villeneuve: 'America/Toronto',
  red_bull_ring: 'Europe/Vienna',
  silverstone: 'Europe/London',
  spa: 'Europe/Brussels',
  hungaroring: 'Europe/Budapest',
  zandvoort: 'Europe/Amsterdam',
  monza: 'Europe/Rome',
  madring: 'Europe/Madrid',
  baku: 'Asia/Baku',
  sepang: 'Asia/Kuala_Lumpur',
  marina_bay: 'Asia/Singapore',
  americas: 'America/Chicago',
  rodriguez: 'America/Mexico_City',
  interlagos: 'America/Sao_Paulo',
  vegas: 'America/Los_Angeles',
  losail: 'Asia/Qatar',
  yas_marina: 'Asia/Dubai',
};

export function resolveTimeZone(circuitId: string, mode: TimeMode): string {
  if (mode === 'utc') return 'UTC';
  if (mode === 'track') return CIRCUIT_TIMEZONES[circuitId] ?? 'UTC';
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function formatInTimeMode(
  iso: string | null | undefined,
  circuitId: string,
  mode: TimeMode
): { date: string; time: string; zoneLabel: string } {
  if (!iso) return { date: '—', time: '—', zoneLabel: mode.toUpperCase() };
  const dateObj = new Date(iso);
  if (Number.isNaN(dateObj.getTime())) {
    return { date: '—', time: '—', zoneLabel: mode.toUpperCase() };
  }
  const tz = resolveTimeZone(circuitId, mode);
  const date = new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: tz,
  }).format(dateObj);
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: tz,
  }).format(dateObj);

  let zoneLabel = 'UTC';
  if (mode !== 'utc') {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        timeZoneName: 'short',
      }).formatToParts(dateObj);
      zoneLabel = parts.find((p) => p.type === 'timeZoneName')?.value ?? tz;
    } catch {
      zoneLabel = tz;
    }
  }
  return { date, time, zoneLabel };
}

export interface PodiumDriver {
  position: number;
  code: string;
  fullName: string;
  shortName: string;
  teamName: string;
  teamColor: string;
}

export interface RoundPodiumSummary {
  winner: PodiumDriver;
  podium: PodiumDriver[];
}

export function getRoundPodium(
  round: number,
  seasonResults: SeasonRoundResults[] | undefined
): RoundPodiumSummary | null {
  const entry = seasonResults?.find((r) => r.round === round);
  if (!entry || entry.results.length === 0) return null;
  const top3 = [...entry.results]
    .sort((a, b) => a.position - b.position)
    .slice(0, 3)
    .map((r) => ({
      position: r.position,
      code: r.driver.code,
      fullName: r.driver.fullName,
      shortName: `${r.driver.givenName.slice(0, 1)}. ${r.driver.familyName}`,
      teamName: r.constructor.shortName || r.constructor.name,
      teamColor: r.constructor.color || '#29b6ff',
    }));
  const winner = top3[0];
  if (!winner) return null;
  return { winner, podium: top3 };
}

/** Convert geographic lat/lng (degrees) to right-handed Three.js sphere coordinates. */
export function latLngToSphere(
  lat: number,
  lng: number,
  radius = 1
): [number, number, number] {
  const phi = ((90 - lat) * Math.PI) / 180;
  const theta = ((lng + 180) * Math.PI) / 180;
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return [x, y, z];
}

/** Great-circle arc points elevated slightly above the globe surface to prevent z-fighting. */
export function greatCircleArc(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  radius = 1.008,
  segments = 36
): [number, number, number][] {
  const va = latLngToSphere(a.lat, a.lng, 1);
  const vb = latLngToSphere(b.lat, b.lng, 1);
  const dot = Math.min(1, Math.max(-1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  const omega = Math.acos(dot);
  const sinOmega = Math.sin(omega);
  const distRatio = omega / Math.PI;
  const peakLift = 0.015 + Math.min(0.22, distRatio * 0.34);

  const pts: [number, number, number][] = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    let x: number;
    let y: number;
    let z: number;
    if (sinOmega < 1e-5) {
      x = va[0] + (vb[0] - va[0]) * t;
      y = va[1] + (vb[1] - va[1]) * t;
      z = va[2] + (vb[2] - va[2]) * t;
    } else {
      const s1 = Math.sin((1 - t) * omega) / sinOmega;
      const s2 = Math.sin(t * omega) / sinOmega;
      x = va[0] * s1 + vb[0] * s2;
      y = va[1] * s1 + vb[1] * s2;
      z = va[2] * s1 + vb[2] * s2;
    }
    const len = Math.hypot(x, y, z) || 1;
    const lift = Math.sin(t * Math.PI) * peakLift;
    const r = radius + lift;
    pts.push([(x / len) * r, (y / len) * r, (z / len) * r]);
  }
  return pts;
}

export function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function totalSeasonDistanceKm(rounds: Race[]): number {
  let total = 0;
  for (let i = 1; i < rounds.length; i += 1) {
    const prev = rounds[i - 1]!;
    const curr = rounds[i]!;
    total += haversineKm(
      { lat: prev.circuit.lat, lng: prev.circuit.long },
      { lat: curr.circuit.lat, lng: curr.circuit.long }
    );
  }
  return Math.round(total);
}

/** 3-letter broadcast stop code for the Season Rail. */
export function roundShortCode(race: Race): string {
  const byCircuit: Record<string, string> = {
    albert_park: 'AUS',
    shanghai: 'CHN',
    suzuka: 'JPN',
    bahrain: 'BHR',
    jeddah: 'KSA',
    miami: 'MIA',
    imola: 'EMI',
    monaco: 'MON',
    catalunya: 'BCN',
    villeneuve: 'CAN',
    red_bull_ring: 'AUT',
    silverstone: 'GBR',
    spa: 'BEL',
    hungaroring: 'HUN',
    zandvoort: 'NED',
    monza: 'ITA',
    madring: 'ESP',
    baku: 'AZE',
    sepang: 'MAL',
    marina_bay: 'SIN',
    americas: 'USA',
    rodriguez: 'MEX',
    interlagos: 'BRA',
    vegas: 'LVG',
    losail: 'QAT',
    yas_marina: 'UAE',
  };
  return byCircuit[race.circuit.id] ?? race.circuit.country.slice(0, 3).toUpperCase();
}

export function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function shouldUseFlatMap(width: number, qualityPref: QualityPreference): boolean {
  if (qualityPref === 'reduced') return true;
  if (width < 768) return true;
  if (typeof navigator !== 'undefined' && typeof window !== 'undefined') {
    const cores = navigator.hardwareConcurrency ?? 8;
    const dpr = window.devicePixelRatio ?? 1;
    if (cores <= 4 && dpr <= 1) return true;
  }
  return false;
}
