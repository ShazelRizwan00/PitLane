import { z } from 'zod';
import zodToJsonSchema from 'zod-to-json-schema';
import { SourceMetaSchema } from './schemas';

/**
 * Prediction contract (v1.0).
 *
 * The web client never talks to a model directly. The API builds a
 * PredictionRequest, hands it to whichever PredictionProvider is configured,
 * validates the answer against PredictionResult and persists it. Replacing the
 * model is a `PREDICTION_PROVIDER` / `PREDICTION_API_URL` change only.
 */

export const PREDICTION_SCHEMA_VERSION = '1.0' as const;

export const PredictionTargetSchema = z.enum(['race', 'qualifying']);
export type PredictionTarget = z.infer<typeof PredictionTargetSchema>;

export const PredictionDriverInputSchema = z.object({
  driverId: z.string(),
  driverNumber: z.number().int().nullable(),
  code: z.string(),
  constructorId: z.string(),
  constructorName: z.string(),
  gridPosition: z.number().int().nullable(),
  points: z.number(),
  wins: z.number().int(),
  /** Finishing positions, oldest first (most recent 5 rounds). */
  recentForm: z.array(z.number().int()),
});
export type PredictionDriverInput = z.infer<typeof PredictionDriverInputSchema>;

export const PredictionRequestSchema = z.object({
  schemaVersion: z.literal(PREDICTION_SCHEMA_VERSION),
  target: PredictionTargetSchema,
  season: z.number().int(),
  round: z.number().int(),
  raceName: z.string(),
  circuitId: z.string(),
  circuitName: z.string(),
  circuitCountry: z.string(),
  requestedAt: z.string(),
  drivers: z.array(PredictionDriverInputSchema),
  context: z
    .object({
      totalLaps: z.number().int().nullable(),
      isSprint: z.boolean(),
      weather: z.enum(['dry', 'wet', 'mixed']).nullable(),
      trackType: z.string().nullable(),
    })
    .optional(),
});
export type PredictionRequest = z.infer<typeof PredictionRequestSchema>;

export const PredictionEntrySchema = z.object({
  driverId: z.string(),
  driverNumber: z.number().int().nullable(),
  code: z.string(),
  expectedPosition: z.number(),
  winProbability: z.number().min(0).max(1),
  podiumProbability: z.number().min(0).max(1),
  pointsProbability: z.number().min(0).max(1),
  expectedPoints: z.number().min(0),
  confidence: z.number().min(0).max(1),
});
export type PredictionEntry = z.infer<typeof PredictionEntrySchema>;

export const PredictionResultSchema = z.object({
  schemaVersion: z.string(),
  modelVersion: z.string(),
  provider: z.string(),
  isMock: z.boolean(),
  generatedAt: z.string(),
  target: PredictionTargetSchema,
  season: z.number().int(),
  round: z.number().int(),
  entries: z.array(PredictionEntrySchema),
  overallConfidence: z.number().min(0).max(1),
  notes: z.array(z.string()),
  latencyMs: z.number().optional(),
});
export type PredictionResult = z.infer<typeof PredictionResultSchema>;

export const PredictionProviderInfoSchema = z.object({
  id: z.string(),
  label: z.string(),
  configured: z.boolean(),
  isMock: z.boolean(),
});
export type PredictionProviderInfo = z.infer<typeof PredictionProviderInfoSchema>;

export const PredictionSnapshotSchema = z.object({
  id: z.number().int(),
  generatedAt: z.string(),
  provider: z.string(),
  modelVersion: z.string(),
  schemaVersion: z.string(),
  overallConfidence: z.number(),
  isMock: z.boolean(),
});
export type PredictionSnapshot = z.infer<typeof PredictionSnapshotSchema>;

export const PredictionApiResponseSchema = z.object({
  prediction: PredictionResultSchema.nullable(),
  history: z.array(PredictionSnapshotSchema),
  provider: PredictionProviderInfoSchema,
  meta: SourceMetaSchema,
  /** Non-fatal explanation, e.g. "model endpoint not configured". */
  message: z.string().nullable(),
});
export type PredictionApiResponse = z.infer<typeof PredictionApiResponseSchema>;

/** Contract for anything that can answer a PredictionRequest. */
export interface PredictionProvider {
  readonly id: string;
  readonly label: string;
  readonly isMock: boolean;
  isConfigured(): boolean;
  predict(request: PredictionRequest): Promise<PredictionResult>;
}

export const PREDICTION_REQUEST_JSON_SCHEMA = zodToJsonSchema(PredictionRequestSchema, {
  name: 'PredictionRequest',
  target: 'jsonSchema7',
});

export const PREDICTION_RESULT_JSON_SCHEMA = zodToJsonSchema(PredictionResultSchema, {
  name: 'PredictionResult',
  target: 'jsonSchema7',
});

export const PREDICTION_SCHEMA_DOCUMENT = {
  schemaVersion: PREDICTION_SCHEMA_VERSION,
  description:
    'PitLane prediction contract. POST a PredictionRequest to the configured PREDICTION_API_URL and answer with a PredictionResult.',
  endpoints: {
    api: '/api/predictions/:year/:round',
    schema: '/api/model/schema',
  },
  request: PREDICTION_REQUEST_JSON_SCHEMA,
  response: PREDICTION_RESULT_JSON_SCHEMA,
} as const;
