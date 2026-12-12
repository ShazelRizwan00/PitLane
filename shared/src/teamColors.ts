/**
 * PitLane 2026 constructor livery palette.
 * Colours are data: one fixed mapping shared by web and API.
 */

export const TEAM_COLORS: Record<string, string> = {
  mercedes: '#27F4D2',
  ferrari: '#E8002D',
  mclaren: '#FF8000',
  red_bull: '#3671C6',
  rb: '#6692FF',
  aston_martin: '#229971',
  alpine: '#FF87BC',
  williams: '#64C4FF',
  haas: '#B6BABD',
  audi: '#EE3344',
  cadillac: '#D1D5DB',
  sauber: '#52E252',
};

export const FALLBACK_TEAM_COLOR = '#FF2D1C';

/** Normalise a constructor id or name to a palette key. */
export function normalizeTeamKey(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function getTeamColor(constructorId: string | null | undefined): string {
  const key = normalizeTeamKey(constructorId);
  if (!key) return FALLBACK_TEAM_COLOR;
  return TEAM_COLORS[key] ?? FALLBACK_TEAM_COLOR;
}
