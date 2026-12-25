import { describe, expect, it } from 'vitest';
import {
  formatInTimeMode,
  greatCircleArc,
  haversineKm,
  latLngToSphere,
  resolveTimeZone,
} from './calendarUtils';

describe('calendarUtils', () => {
  it('resolves exact IANA track timezones and UTC fallback', () => {
    expect(resolveTimeZone('albert_park', 'track')).toBe('Australia/Melbourne');
    expect(resolveTimeZone('yas_marina', 'track')).toBe('Asia/Dubai');
    expect(resolveTimeZone('albert_park', 'utc')).toBe('UTC');
    expect(resolveTimeZone('unknown_track', 'track')).toBe('UTC');
  });

  it('formats track time vs UTC accurately including DST offsets', () => {
    // 2026 Australian GP: 2026-03-08T04:00:00Z -> 15:00 AEDT (UTC+11)
    const utc = formatInTimeMode('2026-03-08T04:00:00Z', 'albert_park', 'utc');
    const track = formatInTimeMode('2026-03-08T04:00:00Z', 'albert_park', 'track');
    expect(utc.time).toBe('04:00');
    expect(utc.zoneLabel).toBe('UTC');
    expect(track.time).toBe('15:00');
    expect(track.zoneLabel).toMatch(/AEDT|GMT\+11/);
  });

  it('projects lat/lng onto unit sphere and builds elevated great-circle arcs', () => {
    const [x, y, z] = latLngToSphere(24.4672, 54.6031, 1);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 5);

    const arc = greatCircleArc(
      { lat: -37.8497, lng: 144.968 },
      { lat: 31.3389, lng: 121.22 },
      1.01,
      20
    );
    expect(arc).toHaveLength(21);
    const mid = arc[10]!;
    expect(Math.hypot(mid[0], mid[1], mid[2])).toBeGreaterThan(1.01);
  });

  it('computes realistic Haversine flight distances between venues', () => {
    // Melbourne -> Shanghai (~8,000 km)
    const km = haversineKm(
      { lat: -37.8497, lng: 144.968 },
      { lat: 31.3389, lng: 121.22 }
    );
    expect(km).toBeGreaterThan(7_500);
    expect(km).toBeLessThan(8_500);
  });
});
