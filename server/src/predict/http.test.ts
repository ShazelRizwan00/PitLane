import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PredictionRequestSchema,
  PredictionResultSchema,
  type PredictionRequest,
} from '../../../shared/src/prediction';
import { createHttpProvider } from './http';
import type { AppConfig } from '../config';

/**
 * The remote-model provider is the seam between the API and a real model
 * (the PitLane plan-3 service in the sibling repository). These tests pin the
 * three things that can silently break when a model is connected:
 *
 *  1. a contract-valid answer is accepted, labelled and passed through;
 *  2. a malformed answer becomes PROVIDER_UNAVAILABLE instead of a forecast;
 *  3. the bearer token is sent, and a missing endpoint says what to set.
 */

const request: PredictionRequest = PredictionRequestSchema.parse({
  schemaVersion: '1.0',
  target: 'race',
  season: 2026,
  round: 14,
  raceName: 'Spanish Grand Prix',
  circuitId: 'catalunya',
  circuitName: 'Circuit de Barcelona-Catalunya',
  circuitCountry: 'Spain',
  requestedAt: '2026-12-13T00:00:00.000Z',
  drivers: [
    {
      driverId: 'norris',
      driverNumber: 1,
      code: 'NOR',
      constructorId: 'mclaren',
      constructorName: 'McLaren',
      gridPosition: 1,
      points: 410,
      wins: 9,
      recentForm: [1, 2, 1, 3, 2],
    },
    {
      driverId: 'max_verstappen',
      driverNumber: 3,
      code: 'VER',
      constructorId: 'red_bull',
      constructorName: 'Red Bull',
      gridPosition: 3,
      points: 380,
      wins: 7,
      recentForm: [2, 1, 4, 1, 5],
    },
  ],
  context: { totalLaps: null, isSprint: false, weather: null, trackType: null },
});

/** A shape-valid `PredictionResult` in the order a real provider answers (predicted order, not driver order). */
function goldenResult() {
  return PredictionResultSchema.parse({
    schemaVersion: '1.0',
    modelVersion: 'p3-final-24ef86b6',
    provider: 'http',
    isMock: false,
    generatedAt: '2026-12-13T00:00:01.000Z',
    target: 'race',
    season: 2026,
    round: 14,
    entries: [
      {
        driverId: 'norris',
        driverNumber: 1,
        code: 'NOR',
        expectedPosition: 4.76,
        winProbability: 0.275,
        podiumProbability: 0.668,
        pointsProbability: 0.869,
        expectedPoints: 15.5,
        confidence: 0.3284,
      },
      {
        driverId: 'max_verstappen',
        driverNumber: 3,
        code: 'VER',
        expectedPosition: 5.89,
        winProbability: 0.15,
        podiumProbability: 0.485,
        pointsProbability: 0.842,
        expectedPoints: 12.8,
        confidence: 0.2431,
      },
    ],
    overallConfidence: 0.2858,
    notes: ['PitLane plan-3 frozen pre-race model.'],
  });
}

interface Harness {
  server: Server;
  url: string;
  requests: { headers: IncomingMessage['headers']; body: string }[];
  respond: (status: number, body: unknown) => void;
}

async function startHarness(): Promise<Harness> {
  let status = 200;
  let body: unknown = goldenResult();
  const requests: Harness['requests'] = [];

  const server: Server = createServer((incoming: IncomingMessage, outgoing: ServerResponse) => {
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
    incoming.on('end', () => {
      requests.push({ headers: incoming.headers, body: Buffer.concat(chunks).toString('utf8') });
      outgoing.writeHead(status, { 'Content-Type': 'application/json' });
      outgoing.end(JSON.stringify(body));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  return {
    server,
    url: `http://127.0.0.1:${port}/predict`,
    requests,
    respond: (nextStatus, nextBody) => {
      status = nextStatus;
      body = nextBody;
    },
  };
}

function config(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: 0,
    CORS_ORIGIN: 'http://localhost:5173',
    DATABASE_URL: ':memory:',
    JOLPICA_BASE_URL: 'https://api.jolpi.ca/ergast/f1',
    OPENF1_BASE_URL: 'https://api.openf1.org/v1',
    SEASON: 2026,
    UPSTREAM_TIMEOUT_MS: 8000,
    UPSTREAM_RETRIES: 2,
    RATE_LIMIT_PER_MINUTE: 240,
    TELEMETRY_MAX_POINTS: 600,
    PREDICTION_PROVIDER: 'http',
    PREDICTION_API_URL: undefined,
    PREDICTION_API_TOKEN: undefined,
    PREDICTION_MODEL_VERSION: 'baseline-0.1.0',
    PREDICTION_TIMEOUT_MS: 60000,
    LOG_LEVEL: 'silent',
    corsOrigins: [],
    databasePath: ':memory:',
    ...overrides,
  } as AppConfig;
}

describe('http prediction provider', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await startHarness();
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => harness.server.close(() => resolve()));
  });

  it('accepts a contract-valid answer and labels it as a real model', async () => {
    harness.respond(200, goldenResult());
    const provider = createHttpProvider(config({ PREDICTION_API_URL: harness.url }));
    const result = await provider.predict(request);

    expect(() => PredictionResultSchema.parse(result)).not.toThrow();
    expect(result.provider).toBe('http');
    expect(result.isMock).toBe(false);
    expect(result.modelVersion).toBe('p3-final-24ef86b6');
    expect(result.entries.map((entry) => entry.driverId)).toEqual(['norris', 'max_verstappen']);
    expect(result.entries[0]?.expectedPosition).toBe(4.76);
    expect(result.overallConfidence).toBeCloseTo(0.2858, 4);
    expect(typeof result.latencyMs).toBe('number');

    const forwarded = harness.requests.at(-1);
    expect(forwarded?.body).toContain('"schemaVersion":"1.0"');
    expect(forwarded?.headers['content-type']).toContain('application/json');
  });

  it('sends the bearer token when one is configured', async () => {
    harness.respond(200, goldenResult());
    const provider = createHttpProvider(config({ PREDICTION_API_URL: harness.url, PREDICTION_API_TOKEN: 'devtoken' }));
    await provider.predict(request);
    expect(harness.requests.at(-1)?.headers.authorization).toBe('Bearer devtoken');
  });

  it('turns a payload that does not match the contract into PROVIDER_UNAVAILABLE', async () => {
    harness.respond(200, { ...goldenResult(), entries: [{ driverId: 'norris' }] });
    const provider = createHttpProvider(config({ PREDICTION_API_URL: harness.url }));

    await expect(provider.predict(request)).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
      status: 503,
    });
  });

  it('turns a non-2xx answer into PROVIDER_UNAVAILABLE', async () => {
    harness.respond(422, { error: { code: 'UNSUPPORTED_TARGET', message: 'race target only' } });
    const provider = createHttpProvider(config({ PREDICTION_API_URL: harness.url }));

    await expect(provider.predict(request)).rejects.toMatchObject({ code: 'PROVIDER_UNAVAILABLE' });
  });

  it('reports an unconfigured endpoint without calling anything', async () => {
    const provider = createHttpProvider(config());
    expect(provider.isConfigured()).toBe(false);
    await expect(provider.predict(request)).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
      message: expect.stringContaining('No prediction model endpoint'),
    });
  });
});
