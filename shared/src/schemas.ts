import { z } from 'zod';

/**
 * Wire contracts for the PitLane API.
 *
 * These schemas are the single source of truth: the server serialises against
 * them and the web client parses responses with them, so a contract drift
 * fails at the boundary instead of deep inside a component.
 */

export const SourceMetaSchema = z.object({
  provider: z.enum(['jolpica', 'openf1', 'derived', 'mock']),
  fetchedAt: z.string(),
  cached: z.boolean(),
  stale: z.boolean(),
});
export type SourceMeta = z.infer<typeof SourceMetaSchema>;

export const DriverSchema = z.object({
  id: z.string(),
  code: z.string(),
  number: z.number().int().nullable(),
  givenName: z.string(),
  familyName: z.string(),
  fullName: z.string(),
  nationality: z.string(),
  teamColor: z.string().nullable(),
  teamName: z.string().nullable(),
});
export type Driver = z.infer<typeof DriverSchema>;

export const ConstructorSchema = z.object({
  id: z.string(),
  name: z.string(),
  shortName: z.string(),
  nationality: z.string(),
  color: z.string(),
});
export type Constructor = z.infer<typeof ConstructorSchema>;

export const CircuitSchema = z.object({
  id: z.string(),
  name: z.string(),
  locality: z.string(),
  country: z.string(),
  lat: z.number(),
  long: z.number(),
});
export type Circuit = z.infer<typeof CircuitSchema>;

export const SessionScheduleSchema = z.object({
  name: z.string(),
  isoDateTime: z.string(),
});
export type SessionSchedule = z.infer<typeof SessionScheduleSchema>;

export const RaceResultSchema = z.object({
  position: z.number().int(),
  positionText: z.string(),
  points: z.number(),
  driver: DriverSchema,
  constructor: ConstructorSchema,
  grid: z.number().int(),
  laps: z.number().int(),
  status: z.string(),
  timeFormatted: z.string().nullable(),
  fastestLapRank: z.number().int().nullable(),
  fastestLapTime: z.string().nullable(),
  averageSpeed: z.number().nullable(),
  positionsGained: z.number().int(),
});
export type RaceResult = z.infer<typeof RaceResultSchema>;

export const RaceSchema = z.object({
  season: z.number().int(),
  round: z.number().int(),
  name: z.string(),
  circuit: CircuitSchema,
  date: z.string(),
  time: z.string().nullable(),
  isoDateTime: z.string(),
  isCompleted: z.boolean(),
  hasSprint: z.boolean(),
  hasResults: z.boolean(),
  sessions: z.array(SessionScheduleSchema),
  results: z.array(RaceResultSchema).nullable(),
});
export type Race = z.infer<typeof RaceSchema>;

export const DriverStandingSchema = z.object({
  position: z.number().int(),
  positionText: z.string(),
  points: z.number(),
  wins: z.number().int(),
  podiums: z.number().int(),
  driver: DriverSchema,
  constructor: ConstructorSchema,
  pointsHistory: z.array(z.number()),
});
export type DriverStanding = z.infer<typeof DriverStandingSchema>;

export const ConstructorStandingSchema = z.object({
  position: z.number().int(),
  positionText: z.string(),
  points: z.number(),
  wins: z.number().int(),
  podiums: z.number().int(),
  constructor: ConstructorSchema,
  pointsHistory: z.array(z.number()),
});
export type ConstructorStanding = z.infer<typeof ConstructorStandingSchema>;

export const SeasonStatsSchema = z.object({
  season: z.number().int(),
  round: z.number().int(),
  racesScheduled: z.number().int(),
  racesCompleted: z.number().int(),
  sprintsScheduled: z.number().int(),
  differentWinners: z.number().int(),
  differentPodiumFinishers: z.number().int(),
  totalPodiums: z.number().int(),
  dnfs: z.number().int(),
  fastestLaps: z.number().int(),
  mostWins: z
    .object({ id: z.string(), name: z.string(), wins: z.number().int() })
    .nullable(),
  driverTitleMargin: z.number(),
  constructorTitleMargin: z.number(),
  averageGridGain: z.number(),
  seasonProgress: z.number(),
});
export type SeasonStats = z.infer<typeof SeasonStatsSchema>;

/* -------------------------------------------------------------------------- */
/* Live timing (OpenF1)                                                      */
/* -------------------------------------------------------------------------- */

export const LiveSessionSchema = z.object({
  sessionKey: z.number().int(),
  meetingKey: z.number().int(),
  name: z.string(),
  type: z.string(),
  year: z.number().int(),
  circuitShortName: z.string(),
  countryName: z.string(),
  location: z.string(),
  dateStart: z.string(),
  dateEnd: z.string(),
  isCancelled: z.boolean(),
  isLive: z.boolean(),
});
export type LiveSession = z.infer<typeof LiveSessionSchema>;

export const SessionDriverSchema = z.object({
  number: z.number().int(),
  code: z.string(),
  fullName: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  teamName: z.string(),
  teamColor: z.string(),
  headshotUrl: z.string().nullable(),
});
export type SessionDriver = z.infer<typeof SessionDriverSchema>;

export const LapSchema = z.object({
  driverNumber: z.number().int(),
  lapNumber: z.number().int(),
  duration: z.number().nullable(),
  sector1: z.number().nullable(),
  sector2: z.number().nullable(),
  sector3: z.number().nullable(),
  i1Speed: z.number().nullable(),
  i2Speed: z.number().nullable(),
  stSpeed: z.number().nullable(),
  isPitOutLap: z.boolean(),
  dateStart: z.string().nullable(),
});
export type Lap = z.infer<typeof LapSchema>;

export const TelemetryPointSchema = z.object({
  t: z.number(),
  date: z.string(),
  speed: z.number(),
  throttle: z.number(),
  brake: z.number(),
  gear: z.number().int(),
  drs: z.number().int(),
  rpm: z.number(),
});
export type TelemetryPoint = z.infer<typeof TelemetryPointSchema>;

export const TelemetrySeriesSchema = z.object({
  driverNumber: z.number().int(),
  sessionKey: z.number().int(),
  lapNumber: z.number().int().nullable().optional(),
  invalidSensorCount: z.number().int().optional(),
  points: z.array(TelemetryPointSchema),
  maxSpeed: z.number(),
  averageSpeed: z.number(),
  drsOpenPercent: z.number(),
  fullThrottlePercent: z.number(),
  downsampledFrom: z.number().int(),
});
export type TelemetrySeries = z.infer<typeof TelemetrySeriesSchema>;

export const IntervalSchema = z.object({
  driverNumber: z.number().int(),
  date: z.string(),
  gapToLeader: z.number().nullable(),
  gapToLeaderLabel: z.string(),
  interval: z.number().nullable(),
  intervalLabel: z.string(),
});
export type Interval = z.infer<typeof IntervalSchema>;

export const StintSchema = z.object({
  driverNumber: z.number().int(),
  stintNumber: z.number().int(),
  lapStart: z.number().int(),
  lapEnd: z.number().int(),
  compound: z.string(),
  tyreAgeAtStart: z.number().int(),
});
export type Stint = z.infer<typeof StintSchema>;

export const WeatherSchema = z.object({
  date: z.string(),
  airTemperature: z.number(),
  trackTemperature: z.number(),
  humidity: z.number(),
  pressure: z.number(),
  windSpeed: z.number(),
  windDirection: z.number(),
  rainfall: z.number(),
});
export type Weather = z.infer<typeof WeatherSchema>;

export const SessionResultRowSchema = z.object({
  position: z.number().int().nullable(),
  driverNumber: z.number().int(),
  numberOfLaps: z.number().int(),
  dnf: z.boolean(),
  dns: z.boolean(),
  dsq: z.boolean(),
  bestLap: z.number().nullable(),
  gapToLeader: z.number().nullable(),
  gapLabel: z.string(),
});
export type SessionResultRow = z.infer<typeof SessionResultRowSchema>;

/* -------------------------------------------------------------------------- */
/* Responses                                                                 */
/* -------------------------------------------------------------------------- */

export const CalendarResponseSchema = z.object({
  season: z.number().int(),
  rounds: z.array(RaceSchema),
  meta: SourceMetaSchema,
});
export type CalendarResponse = z.infer<typeof CalendarResponseSchema>;

export const ResultsResponseSchema = z.object({
  season: z.number().int(),
  race: RaceSchema,
  results: z.array(RaceResultSchema),
  meta: SourceMetaSchema,
});
export type ResultsResponse = z.infer<typeof ResultsResponseSchema>;

export const SeasonRoundResultsSchema = z.object({
  round: z.number().int(),
  raceName: z.string(),
  results: z.array(RaceResultSchema),
});
export type SeasonRoundResults = z.infer<typeof SeasonRoundResultsSchema>;

export const SeasonResultsResponseSchema = z.object({
  season: z.number().int(),
  rounds: z.array(SeasonRoundResultsSchema),
  meta: SourceMetaSchema,
});
export type SeasonResultsResponse = z.infer<typeof SeasonResultsResponseSchema>;

export const DriverStandingsResponseSchema = z.object({
  season: z.number().int(),
  round: z.number().int(),
  standings: z.array(DriverStandingSchema),
  meta: SourceMetaSchema,
});
export type DriverStandingsResponse = z.infer<typeof DriverStandingsResponseSchema>;

export const ConstructorStandingsResponseSchema = z.object({
  season: z.number().int(),
  round: z.number().int(),
  standings: z.array(ConstructorStandingSchema),
  meta: SourceMetaSchema,
});
export type ConstructorStandingsResponse = z.infer<typeof ConstructorStandingsResponseSchema>;

export const SeasonStatsResponseSchema = z.object({
  stats: SeasonStatsSchema,
  meta: SourceMetaSchema,
});
export type SeasonStatsResponse = z.infer<typeof SeasonStatsResponseSchema>;

export const SessionsResponseSchema = z.object({
  sessions: z.array(LiveSessionSchema),
  meta: SourceMetaSchema,
});
export type SessionsResponse = z.infer<typeof SessionsResponseSchema>;

export const SessionLapsResponseSchema = z.object({
  sessionKey: z.number().int(),
  laps: z.array(LapSchema),
  meta: SourceMetaSchema,
});
export type SessionLapsResponse = z.infer<typeof SessionLapsResponseSchema>;

export const SessionDriversResponseSchema = z.object({
  sessionKey: z.number().int(),
  drivers: z.array(SessionDriverSchema),
  meta: SourceMetaSchema,
});
export type SessionDriversResponse = z.infer<typeof SessionDriversResponseSchema>;

export const SessionSummaryResponseSchema = z.object({
  session: LiveSessionSchema,
  drivers: z.array(SessionDriverSchema),
  laps: z.array(LapSchema),
  intervals: z.array(IntervalSchema),
  stints: z.array(StintSchema),
  weather: WeatherSchema.nullable(),
  result: z.array(SessionResultRowSchema),
  meta: SourceMetaSchema,
});
export type SessionSummaryResponse = z.infer<typeof SessionSummaryResponseSchema>;

export const TelemetryResponseSchema = z.object({
  series: TelemetrySeriesSchema,
  meta: SourceMetaSchema,
});
export type TelemetryResponse = z.infer<typeof TelemetryResponseSchema>;

export const TrackOutlinePointSchema = z.object({
  x: z.number(),
  y: z.number(),
});
export type TrackOutlinePoint = z.infer<typeof TrackOutlinePointSchema>;

export const TrackOutlineResponseSchema = z.object({
  sessionKey: z.number().int().nullable(),
  circuitShortName: z.string().nullable(),
  driverNumber: z.number().int().nullable(),
  lapNumber: z.number().int().nullable(),
  points: z.array(TrackOutlinePointSchema),
  meta: SourceMetaSchema,
});
export type TrackOutlineResponse = z.infer<typeof TrackOutlineResponseSchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  uptimeSeconds: z.number(),
  version: z.string(),
  database: z.object({ status: z.enum(['ok', 'error']), predictionRuns: z.number().int() }),
  cache: z.object({ entries: z.number().int(), hits: z.number().int(), misses: z.number().int() }),
  prediction: z.object({ provider: z.string(), configured: z.boolean(), isMock: z.boolean() }),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof ApiErrorSchema>;
