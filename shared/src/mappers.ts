import type {
  OpenF1CarData,
  OpenF1Driver,
  OpenF1Interval,
  OpenF1Lap,
  OpenF1Session,
  OpenF1SessionResult,
  OpenF1Stint,
  OpenF1Weather,
  RawConstructor,
  RawConstructorStanding,
  RawDriver,
  RawDriverStanding,
  RawRace,
  RawResult,
} from './raw';
import type {
  Constructor,
  Driver,
  Interval,
  Lap,
  LiveSession,
  Race,
  RaceResult,
  SessionDriver,
  SessionResultRow,
  Stint,
  Weather,
} from './schemas';
import { getTeamColor, normalizeTeamKey } from './teamColors';

const CONSTRUCTOR_SHORT_NAMES: Record<string, string> = {
  mercedes: 'Mercedes',
  ferrari: 'Ferrari',
  mclaren: 'McLaren',
  red_bull: 'Red Bull',
  rb: 'Racing Bulls',
  toro_rosso: 'Toro Rosso',
  aston_martin: 'Aston Martin',
  alpine: 'Alpine',
  williams: 'Williams',
  haas: 'Haas',
  audi: 'Audi',
  sauber: 'Sauber',
  cadillac: 'Cadillac',
  renault: 'Renault',
  alphatauri: 'AlphaTauri',
};

function toInt(value: string | number | null | undefined, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.trunc(value) : fallback;
  if (typeof value !== 'string') return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

function toFloat(value: string | number | null | undefined, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value !== 'string') return fallback;
  const parsed = Number.parseFloat(value);
  return Number.isNaN(parsed) ? fallback : parsed;
}

/* -------------------------------------------------------------------------- */
/* Jolpica                                                                    */
/* -------------------------------------------------------------------------- */

export function mapRawConstructor(raw: RawConstructor): Constructor {
  const id = raw.constructorId;
  return {
    id,
    name: raw.name,
    shortName: CONSTRUCTOR_SHORT_NAMES[id] ?? raw.name.split(' ')[0] ?? raw.name,
    nationality: raw.nationality,
    color: getTeamColor(id),
  };
}

export function mapRawDriver(
  raw: RawDriver,
  team?: { name: string | null; color: string | null }
): Driver {
  const number = raw.permanentNumber ? Number.parseInt(raw.permanentNumber, 10) : null;
  const code = raw.code ?? raw.familyName.slice(0, 3).toUpperCase();
  return {
    id: raw.driverId,
    code,
    number: number === null || Number.isNaN(number) ? null : number,
    givenName: raw.givenName,
    familyName: raw.familyName,
    fullName: `${raw.givenName} ${raw.familyName}`,
    nationality: raw.nationality,
    teamColor: team?.color ?? null,
    teamName: team?.name ?? null,
  };
}

const SESSION_ORDER = [
  'FirstPractice',
  'SecondPractice',
  'ThirdPractice',
  'SprintQualifying',
  'Sprint',
  'Qualifying',
] as const;

const SESSION_LABELS: Record<(typeof SESSION_ORDER)[number], string> = {
  FirstPractice: 'Practice 1',
  SecondPractice: 'Practice 2',
  ThirdPractice: 'Practice 3',
  SprintQualifying: 'Sprint Qualifying',
  Sprint: 'Sprint',
  Qualifying: 'Qualifying',
};

function mapSessions(raw: RawRace): Race['sessions'] {
  const sessions: Race['sessions'] = [];
  for (const key of SESSION_ORDER) {
    const session = raw[key];
    if (!session) continue;
    sessions.push({
      name: SESSION_LABELS[key],
      isoDateTime: `${session.date}T${session.time ?? '12:00:00Z'}`,
    });
  }
  sessions.push({
    name: 'Race',
    isoDateTime: `${raw.date}T${raw.time ?? '12:00:00Z'}`,
  });
  return sessions.sort((a, b) => a.isoDateTime.localeCompare(b.isoDateTime));
}

export function mapRawResult(raw: RawResult): RaceResult {
  const constructor = mapRawConstructor(raw.Constructor);
  const position = toInt(raw.position);
  const grid = toInt(raw.grid);
  const fastestLapRank = raw.FastestLap?.rank ? toInt(raw.FastestLap.rank) : null;
  const averageSpeed = raw.FastestLap?.AverageSpeed?.speed
    ? toFloat(raw.FastestLap.AverageSpeed.speed)
    : null;

  return {
    position,
    positionText: raw.positionText,
    points: toFloat(raw.points),
    driver: mapRawDriver(raw.Driver, { name: constructor.name, color: constructor.color }),
    constructor,
    grid,
    laps: toInt(raw.laps),
    status: raw.status,
    timeFormatted: raw.Time?.time ?? null,
    fastestLapRank,
    fastestLapTime: raw.FastestLap?.Time?.time ?? null,
    averageSpeed,
    positionsGained: grid > 0 && position > 0 ? grid - position : 0,
  };
}

export function mapRawRace(raw: RawRace, now = Date.now()): Race {
  const season = toInt(raw.season, 2026);
  const time = raw.time ?? null;
  const isoDateTime = `${raw.date}T${time ?? '12:00:00Z'}`;
  const timestamp = new Date(isoDateTime).getTime();
  const isCompleted = !Number.isNaN(timestamp) && timestamp < now;
  const results = Array.isArray(raw.Results) && raw.Results.length > 0
    ? raw.Results.map(mapRawResult)
    : null;

  return {
    season,
    round: toInt(raw.round, 1),
    name: raw.raceName,
    circuit: {
      id: raw.Circuit.circuitId,
      name: raw.Circuit.circuitName,
      locality: raw.Circuit.Location.locality,
      country: raw.Circuit.Location.country,
      lat: toFloat(raw.Circuit.Location.lat),
      long: toFloat(raw.Circuit.Location.long),
    },
    date: raw.date,
    time,
    isoDateTime,
    isCompleted,
    hasSprint: Boolean(raw.Sprint),
    hasResults: results !== null,
    sessions: mapSessions(raw),
    results,
  };
}

export function mapRawDriverStanding(raw: RawDriverStanding): {
  position: number;
  positionText: string;
  points: number;
  wins: number;
  driver: Driver;
  constructor: Constructor;
} {
  const primary = raw.Constructors[0];
  const constructor: Constructor = primary
    ? mapRawConstructor(primary)
    : { id: 'unknown', name: 'Independent', shortName: 'Independent', nationality: '—', color: getTeamColor(null) };

  return {
    position: toInt(raw.position),
    positionText: raw.positionText,
    points: toFloat(raw.points),
    wins: toInt(raw.wins),
    driver: mapRawDriver(raw.Driver, { name: constructor.name, color: constructor.color }),
    constructor,
  };
}

export function mapRawConstructorStanding(raw: RawConstructorStanding): {
  position: number;
  positionText: string;
  points: number;
  wins: number;
  constructor: Constructor;
} {
  return {
    position: toInt(raw.position),
    positionText: raw.positionText,
    points: toFloat(raw.points),
    wins: toInt(raw.wins),
    constructor: mapRawConstructor(raw.Constructor),
  };
}

/* -------------------------------------------------------------------------- */
/* OpenF1                                                                     */
/* -------------------------------------------------------------------------- */

function hexColor(value: string | null | undefined, fallbackTeam: string): string {
  if (!value) return getTeamColor(fallbackTeam);
  const hex = value.startsWith('#') ? value : `#${value}`;
  return /^#[0-9a-f]{6}$/i.test(hex) ? hex : getTeamColor(fallbackTeam);
}

export function mapOpenF1Session(raw: OpenF1Session, now = Date.now()): LiveSession {
  const start = new Date(raw.date_start).getTime();
  const end = new Date(raw.date_end).getTime();
  return {
    sessionKey: raw.session_key,
    meetingKey: raw.meeting_key,
    name: raw.session_name,
    type: raw.session_type,
    year: raw.year,
    circuitShortName: raw.circuit_short_name,
    countryName: raw.country_name,
    location: raw.location,
    dateStart: raw.date_start,
    dateEnd: raw.date_end,
    isCancelled: raw.is_cancelled,
    isLive: !raw.is_cancelled && start <= now && now <= end,
  };
}

export function mapOpenF1Driver(raw: OpenF1Driver): SessionDriver {
  return {
    number: raw.driver_number,
    code: raw.name_acronym ?? raw.last_name.slice(0, 3).toUpperCase(),
    fullName: raw.full_name,
    firstName: raw.first_name,
    lastName: raw.last_name,
    teamName: raw.team_name,
    teamColor: hexColor(raw.team_colour, raw.team_name),
    headshotUrl: raw.headshot_url ?? null,
  };
}

export function mapOpenF1Lap(raw: OpenF1Lap): Lap {
  return {
    driverNumber: raw.driver_number,
    lapNumber: raw.lap_number,
    duration: raw.lap_duration,
    sector1: raw.duration_sector_1,
    sector2: raw.duration_sector_2,
    sector3: raw.duration_sector_3,
    i1Speed: raw.i1_speed,
    i2Speed: raw.i2_speed,
    stSpeed: raw.st_speed,
    isPitOutLap: Boolean(raw.is_pit_out_lap),
    dateStart: raw.date_start,
  };
}

/** OpenF1 mixes numbers and `"+1 LAP"` / `"+2 LAPS"` / `"DNF"` strings for gaps. */
export function parseGap(value: number | string | null | undefined): { value: number | null; label: string } {
  if (value === null || value === undefined) return { value: null, label: '—' };
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { value: null, label: '—' };
    return { value, label: value === 0 ? 'LEADER' : `+${value.toFixed(3)}` };
  }
  const text = value.trim();
  if (text.length === 0) return { value: null, label: '—' };

  const lapMatch = /^([+-]?\d+)\s*laps?$/i.exec(text);
  if (lapMatch?.[1]) {
    const count = Math.abs(Number.parseInt(lapMatch[1], 10));
    return { value: null, label: count === 1 ? '+1 lap' : `+${count} laps` };
  }

  const upper = text.toUpperCase();
  if (upper === 'DNF' || upper === 'DNS' || upper === 'DSQ' || upper === 'NC' || upper === 'RET') {
    return { value: null, label: upper };
  }
  if (upper === 'LEADER' || upper === 'LAP 1') {
    return { value: 0, label: 'LEADER' };
  }

  if (/^[+-]?\d+(\.\d+)?$/.test(text)) {
    const parsed = Number.parseFloat(text);
    if (Number.isFinite(parsed)) {
      return { value: parsed, label: parsed === 0 ? 'LEADER' : `+${parsed.toFixed(3)}` };
    }
  }

  return { value: null, label: upper };
}

/** Extract lap count from formatted labels such as `"+1 lap"` or `"+2 laps"`. */
export function parseLapsDown(label: string): number | null {
  const match = /^\+?(\d+)\s*laps?$/i.exec(label.trim());
  return match?.[1] ? Number.parseInt(match[1], 10) : null;
}

export function mapOpenF1Interval(raw: OpenF1Interval): Interval {
  const gap = parseGap(raw.gap_to_leader);
  const interval = parseGap(raw.interval);
  return {
    driverNumber: raw.driver_number,
    date: raw.date,
    gapToLeader: gap.value,
    gapToLeaderLabel: gap.label,
    interval: interval.value,
    intervalLabel: interval.label,
  };
}

export function mapOpenF1Stint(raw: OpenF1Stint): Stint {
  return {
    driverNumber: raw.driver_number,
    stintNumber: raw.stint_number,
    lapStart: raw.lap_start,
    lapEnd: raw.lap_end,
    compound: raw.compound.toUpperCase(),
    tyreAgeAtStart: raw.tyre_age_at_start,
  };
}

export function mapOpenF1Weather(raw: OpenF1Weather): Weather {
  return {
    date: raw.date,
    airTemperature: raw.air_temperature,
    trackTemperature: raw.track_temperature,
    humidity: raw.humidity,
    pressure: raw.pressure,
    windSpeed: raw.wind_speed,
    windDirection: raw.wind_direction,
    rainfall: raw.rainfall,
  };
}

export function mapOpenF1SessionResult(raw: OpenF1SessionResult): SessionResultRow {
  const duration = typeof raw.duration === 'number' ? raw.duration : Array.isArray(raw.duration)
    ? raw.duration.find((value): value is number => typeof value === 'number') ?? null
    : null;
  const gapSource = Array.isArray(raw.gap_to_leader) ? raw.gap_to_leader.find((entry) => entry !== null) ?? null : raw.gap_to_leader;
  const position =
    typeof raw.position === 'number' && Number.isFinite(raw.position) && raw.position > 0
      ? raw.position
      : null;

  let gap: { value: number | null; label: string };
  if (raw.dsq) {
    gap = { value: null, label: 'DSQ' };
  } else if (raw.dns) {
    gap = { value: null, label: 'DNS' };
  } else if (raw.dnf) {
    gap = { value: null, label: 'DNF' };
  } else {
    gap = parseGap(gapSource);
  }

  return {
    position,
    driverNumber: raw.driver_number,
    numberOfLaps: raw.number_of_laps,
    dnf: raw.dnf,
    dns: raw.dns,
    dsq: raw.dsq,
    bestLap: duration,
    gapToLeader: gap.value,
    gapLabel: gap.label,
  };
}

/** Retain classified finishers plus DNF/DNS/DSQ rows so the full grid is preserved. */
export function isRankedSessionResult(raw: OpenF1SessionResult): boolean {
  return (
    (typeof raw.position === 'number' && Number.isFinite(raw.position) && raw.position > 0) ||
    Boolean(raw.dnf || raw.dns || raw.dsq)
  );
}

/** Last sample per driver wins: OpenF1 returns the full time series. */
export function latestIntervalsPerDriver(rows: OpenF1Interval[]): Interval[] {
  const byDriver = new Map<number, OpenF1Interval>();
  for (const row of rows) {
    const existing = byDriver.get(row.driver_number);
    if (!existing || existing.date <= row.date) byDriver.set(row.driver_number, row);
  }
  return [...byDriver.values()].map(mapOpenF1Interval);
}

/**
 * Clamp invalid sensor-offline sentinels emitted by OpenF1 (e.g. `104` on
 * throttle and brake when a car is idle or powered down).
 */
export function sanitizePercentSensor(raw: number | null | undefined): { value: number; invalid: boolean } {
  if (raw === null || raw === undefined || !Number.isFinite(raw)) {
    return { value: 0, invalid: false };
  }
  if (raw < 0 || raw > 100) {
    return { value: 0, invalid: true };
  }
  return { value: raw, invalid: false };
}

export function mapTelemetryPoints(rows: OpenF1CarData[]): {
  t: number;
  date: string;
  speed: number;
  throttle: number;
  brake: number;
  gear: number;
  drs: number;
  rpm: number;
}[] {
  if (rows.length === 0) return [];
  const first = rows[0];
  const startMs = first ? new Date(first.date).getTime() : 0;
  return rows.map((row) => ({
    t: Math.max(0, Math.round(new Date(row.date).getTime() - startMs) / 1000),
    date: row.date,
    speed: row.speed ?? 0,
    throttle: sanitizePercentSensor(row.throttle).value,
    brake: sanitizePercentSensor(row.brake).value,
    gear: row.n_gear ?? 0,
    drs: row.drs ?? 0,
    rpm: row.rpm ?? 0,
  }));
}

/** Normalise a team name from OpenF1 so it can index the shared palette. */
export function teamKeyFromName(name: string): string {
  return normalizeTeamKey(name);
}
