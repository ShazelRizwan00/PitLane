import {
  PREDICTION_SCHEMA_VERSION,
  PredictionResultSchema,
  type PredictionProvider,
  type PredictionRequest,
  type PredictionResult,
} from '../../../shared/src/prediction';
import { ApiError } from '../lib/errors';
import { fetchJson } from '../lib/http';
import type { AppConfig } from '../config';

/**
 * Remote model provider.
 *
 * POSTs the PredictionRequest as JSON with a bearer token and validates the
 * answer against the published contract. A malformed or missing answer becomes
 * PROVIDER_UNAVAILABLE — the site never invents probabilities.
 */
export function createHttpProvider(config: AppConfig): PredictionProvider {
  const configured = Boolean(config.PREDICTION_API_URL);

  return {
    id: 'http',
    label: 'Remote prediction model',
    isMock: false,
    isConfigured: () => configured,

    predict: async (request: PredictionRequest): Promise<PredictionResult> => {
      if (!config.PREDICTION_API_URL) {
        throw new ApiError(
          'PROVIDER_UNAVAILABLE',
          'No prediction model endpoint is configured.',
          'Set PREDICTION_API_URL (and optionally PREDICTION_API_TOKEN) on the API host.'
        );
      }

      const startedAt = Date.now();
      let payload: unknown;
      try {
        payload = await fetchJson<unknown>(config.PREDICTION_API_URL, {
          method: 'POST',
          body: request,
          timeoutMs: config.PREDICTION_TIMEOUT_MS,
          retries: 1,
          headers: config.PREDICTION_API_TOKEN
            ? { Authorization: `Bearer ${config.PREDICTION_API_TOKEN}` }
            : {},
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Prediction model request failed.';
        throw new ApiError('PROVIDER_UNAVAILABLE', 'The prediction model did not answer.', message);
      }

      const parsed = PredictionResultSchema.safeParse(payload);
      if (!parsed.success) {
        const detail = parsed.error.issues
          .slice(0, 3)
          .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
          .join('; ');
        throw new ApiError(
          'PROVIDER_UNAVAILABLE',
          'The prediction model answered with a payload that does not match the contract.',
          detail
        );
      }

      return {
        ...parsed.data,
        provider: 'http',
        isMock: false,
        schemaVersion: parsed.data.schemaVersion || PREDICTION_SCHEMA_VERSION,
        latencyMs: Date.now() - startedAt,
      };
    },
  };
}
