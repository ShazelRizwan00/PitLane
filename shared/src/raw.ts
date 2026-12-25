/**
 * Raw upstream payload shapes.
 *
 * Jolpica (Ergast-compatible) and OpenF1 both return loosely typed JSON.
 * These interfaces describe only the fields we consume; every consumer must
 * treat each field as possibly missing because upstream is not contractual.
 */

/* -------------------------------------------------------------------------- */
/* Jolpica / Ergast                                                           */
/* -------------------------------------------------------------------------- */

export interface RawLocation {
  lat: string;
  long: string;
  locality: string;
  country: string;
}

export interface RawCircuit {
  circuitId: string;
  url?: string;
  circuitName: string;
  Location: RawLocation;
}

export interface RawDriver {
  driverId: string;
  permanentNumber?: string;
  code?: string;
  url?: string;
  givenName: string;
  familyName: string;
  dateOfBirth?: string;
  nationality: string;
}

export interface RawConstructor {
  constructorId: string;
  url?: string;
  name: string;
  nationality: string;
}

export interface RawSessionSchedule {
  date: string;
  time?: string;
}

export interface RawRace {
  season: string;
  round: string;
  url?: string;
  raceName: string;
  Circuit: RawCircuit;
  date: string;
  time?: string;
  FirstPractice?: RawSessionSchedule;
  SecondPractice?: RawSessionSchedule;
  ThirdPractice?: RawSessionSchedule;
  Qualifying?: RawSessionSchedule;
  Sprint?: RawSessionSchedule;
  SprintQualifying?: RawSessionSchedule;
  Results?: RawResult[];
  SprintResults?: RawResult[];
}

export interface RawResultTime {
  millis?: string;
  time?: string;
}

export interface RawFastestLap {
  rank?: string;
  lap?: string;
  Time?: { time: string };
  AverageSpeed?: { units: string; speed: string };
}

export interface RawResult {
  number: string;
  position: string;
  positionText: string;
  points: string;
  Driver: RawDriver;
  Constructor: RawConstructor;
  grid: string;
  laps: string;
  status: string;
  Time?: RawResultTime;
  FastestLap?: RawFastestLap;
}

export interface RawDriverStanding {
  position: string;
  positionText: string;
  points: string;
  wins: string;
  Driver: RawDriver;
  Constructors: RawConstructor[];
}

export interface RawConstructorStanding {
  position: string;
  positionText: string;
  points: string;
  wins: string;
  Constructor: RawConstructor;
}

export interface RawRaceTable {
  season?: string;
  round?: string;
  Races?: RawRace[];
}

export interface RawStandingsList {
  season: string;
  round: string;
  DriverStandings?: RawDriverStanding[];
  ConstructorStandings?: RawConstructorStanding[];
}

export interface RawStandingsTable {
  season?: string;
  round?: string;
  StandingsLists?: RawStandingsList[];
}

export interface RawMRData {
  xmlns?: string;
  series?: string;
  url?: string;
  limit: string;
  offset: string;
  total: string;
  RaceTable?: RawRaceTable;
  StandingsTable?: RawStandingsTable;
}

/* -------------------------------------------------------------------------- */
/* OpenF1                                                                     */
/* -------------------------------------------------------------------------- */

export interface OpenF1Session {
  session_key: number;
  session_type: string;
  session_name: string;
  date_start: string;
  date_end: string;
  meeting_key: number;
  circuit_key: number;
  circuit_short_name: string;
  country_code: string;
  country_name: string;
  location: string;
  gmt_offset: string;
  year: number;
  is_cancelled: boolean;
}

export interface OpenF1Driver {
  driver_number: number;
  broadcast_name: string;
  full_name: string;
  first_name: string;
  last_name: string;
  name_acronym: string;
  team_name: string;
  team_colour: string;
  headshot_url: string | null;
  session_key: number;
  meeting_key: number;
}

export interface OpenF1Lap {
  date_start: string | null;
  driver_number: number;
  duration_sector_1: number | null;
  duration_sector_2: number | null;
  duration_sector_3: number | null;
  i1_speed: number | null;
  i2_speed: number | null;
  is_pit_out_lap: boolean;
  lap_duration: number | null;
  lap_number: number;
  meeting_key: number;
  segments_sector_1?: number[] | null;
  segments_sector_2?: number[] | null;
  segments_sector_3?: number[] | null;
  session_key: number;
  st_speed: number | null;
}

export interface OpenF1CarData {
  brake: number | null;
  date: string;
  driver_number: number;
  drs: number | null;
  meeting_key: number;
  n_gear: number | null;
  rpm: number | null;
  session_key: number;
  speed: number | null;
  throttle: number | null;
}

export interface OpenF1Interval {
  date: string;
  driver_number: number;
  gap_to_leader: number | string | null;
  interval: number | string | null;
  meeting_key: number;
  session_key: number;
}

export interface OpenF1Stint {
  compound: string;
  driver_number: number;
  lap_end: number;
  lap_start: number;
  meeting_key: number;
  session_key: number;
  stint_number: number;
  tyre_age_at_start: number;
}

export interface OpenF1Weather {
  air_temperature: number;
  date: string;
  humidity: number;
  meeting_key: number;
  pressure: number;
  rainfall: number;
  session_key: number;
  track_temperature: number;
  wind_direction: number;
  wind_speed: number;
}

export interface OpenF1SessionResult {
  dnf: boolean;
  dns: boolean;
  dsq: boolean;
  driver_number: number;
  duration: number | (number | null)[] | null;
  gap_to_leader: number | string | (number | string | null)[] | null;
  number_of_laps: number;
  meeting_key: number;
  position: number | null;
  session_key: number;
}

export interface OpenF1Position {
  date: string;
  driver_number: number;
  meeting_key: number;
  position: number;
  session_key: number;
}
