/**
 * Operator smoke test for the connected prediction model.
 *
 *   npm run model:check
 *   npm run model:check -- --season 2026 --round 20
 *   npm run model:check -- --url https://your-model.example.com/predict --token secret
 *
 * It POSTs a captured `PredictionRequest` (the shape the gateway sends, see
 * `scripts/fixtures/prediction-request.json`) straight to `PREDICTION_API_URL`, then validates the answer with the same
 * zod contract the API enforces before a snapshot is stored. Nothing here touches the database, so this answers "is the
 * model alive and contract-compliant?" without booting Fastify.
 *
 * Exit codes: 0 = the model answered and the answer validates; 1 = it did not.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PredictionRequestSchema, PredictionResultSchema } from '../shared/src/prediction';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const DEFAULT_FIXTURE = resolve(HERE, 'fixtures/prediction-request.json');

function loadEnvFile(path: string): void {
  if (!existsSync(path)) return;
  try {
    process.loadEnvFile(path);
  } catch {
    // A malformed optional env file must not stop a smoke test.
  }
}

interface Options {
  url: string | null;
  token: string | null;
  file: string;
  season: number | null;
  round: number | null;
  timeoutMs: number;
}

function parseArgs(argv: string[]): Options {
  const options: Options = {
    url: process.env.PREDICTION_API_URL ?? null,
    token: process.env.PREDICTION_API_TOKEN ?? null,
    file: DEFAULT_FIXTURE,
    season: null,
    round: null,
    timeoutMs: Number(process.env.PREDICTION_TIMEOUT_MS ?? 60000),
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    switch (flag) {
      case '--url':
        options.url = value ?? null;
        i += 1;
        break;
      case '--token':
        options.token = value ?? null;
        i += 1;
        break;
      case '--file':
        options.file = resolve(value ?? DEFAULT_FIXTURE);
        i += 1;
        break;
      case '--season':
        options.season = Number(value);
        i += 1;
        break;
      case '--round':
        options.round = Number(value);
        i += 1;
        break;
      case '--timeout':
        options.timeoutMs = Number(value);
        i += 1;
        break;
      case '--help':
      case '-h':
        console.log(
          'usage: npm run model:check -- [--url URL] [--token TOKEN] [--file FIXTURE] [--season Y] [--round N] [--timeout MS]'
        );
        process.exit(0);
        break;
      default:
        if (flag?.startsWith('--')) {
          console.error(`unknown flag ${flag}`);
          process.exit(1);
        }
    }
  }
  return options;
}

async function main(): Promise<number> {
  loadEnvFile(resolve(ROOT, 'server/.env'));
  loadEnvFile(resolve(ROOT, '.env'));
  const options = parseArgs(process.argv.slice(2));

  if (!options.url) {
    console.error('PREDICTION_API_URL is not set. Pass --url, or set it in server/.env.');
    return 1;
  }

  const fixture = JSON.parse(readFileSync(options.file, 'utf8')) as Record<string, unknown>;
  if (options.season !== null) fixture.season = options.season;
  if (options.round !== null) fixture.round = options.round;
  fixture.target = 'race';
  fixture.requestedAt = new Date().toISOString();

  const parsedRequest = PredictionRequestSchema.safeParse(fixture);
  if (!parsedRequest.success) {
    console.error(`fixture ${options.file} is not a valid PredictionRequest:`);
    for (const issue of parsedRequest.error.issues.slice(0, 5)) {
      console.error(`  ${issue.path.join('.') || 'root'}: ${issue.message}`);
    }
    return 1;
  }

  console.log(`POST ${options.url}`);
  console.log(
    `  ${parsedRequest.data.season} R${parsedRequest.data.round} ${parsedRequest.data.raceName} · ` +
      `${parsedRequest.data.drivers.length} drivers · target ${parsedRequest.data.target}`
  );

  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(options.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: JSON.stringify(parsedRequest.data),
      signal: AbortSignal.timeout(options.timeoutMs),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`FAIL · the model did not answer within ${options.timeoutMs} ms: ${reason}`);
    console.error('  A free-tier container may be cold-starting: run it again.');
    return 1;
  }

  const roundTripMs = Date.now() - startedAt;
  const body: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const errorBody = body as { error?: { code?: string; message?: string } } | null;
    console.error(`FAIL · HTTP ${response.status} after ${roundTripMs} ms`);
    if (errorBody?.error) console.error(`  ${errorBody.error.code}: ${errorBody.error.message}`);
    else console.error(`  ${JSON.stringify(body)?.slice(0, 400)}`);
    return 1;
  }

  const parsed = PredictionResultSchema.safeParse(body);
  if (!parsed.success) {
    console.error(`FAIL · the answer does not match the prediction contract (HTTP ${response.status}):`);
    for (const issue of parsed.error.issues.slice(0, 5)) {
      console.error(`  ${issue.path.join('.') || 'root'}: ${issue.message}`);
    }
    return 1;
  }

  const result = parsed.data;
  console.log(
    `OK · ${result.modelVersion} · provider ${result.provider} · mock ${result.isMock} · ` +
      `${roundTripMs} ms round trip${result.latencyMs ? ` (${result.latencyMs} ms in the model)` : ''}`
  );
  console.log(
    `  ${result.entries.length} entries · overall confidence ${(result.overallConfidence * 100).toFixed(1)}% · ` +
      `schema ${result.schemaVersion}`
  );

  const requested = new Set(parsedRequest.data.drivers.map((driver) => driver.driverId));
  const unknown = result.entries.filter((entry) => !requested.has(entry.driverId)).map((entry) => entry.driverId);
  if (unknown.length > 0) console.log(`  note: ${unknown.join(', ')} answered but were not requested`);

  const ordered = [...result.entries].sort((a, b) => a.expectedPosition - b.expectedPosition);
  console.log('\n  exp  driver        win%  podium%  points%  exp pts  conf');
  for (const entry of ordered.slice(0, 10)) {
    const cells = [
      entry.expectedPosition.toFixed(2).padStart(5),
      `${entry.code || entry.driverId}`.padEnd(12),
      `${(entry.winProbability * 100).toFixed(1)}%`.padStart(6),
      `${(entry.podiumProbability * 100).toFixed(1)}%`.padStart(8),
      `${(entry.pointsProbability * 100).toFixed(1)}%`.padStart(8),
      entry.expectedPoints.toFixed(1).padStart(8),
      `${(entry.confidence * 100).toFixed(0)}%`.padStart(6),
    ];
    console.log(`  ${cells.join('  ')}`);
  }

  if (result.notes.length > 0) {
    console.log('\n  notes');
    for (const note of result.notes) console.log(`  - ${note}`);
  }
  return 0;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  }
);
