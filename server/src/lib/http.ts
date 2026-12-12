import { ApiError } from './errors';

/**
 * JSON over HTTP with a hard timeout, bounded retries and per-host concurrency.
 *
 * Upstream F1 data sources are volunteer-run; a hung socket must never hang a
 * request in our own API.
 */

const HOST_CONCURRENCY = 2;
const HOST_MIN_INTERVAL_MS = 320;
const inFlight = new Map<string, number>();
const queues = new Map<string, (() => void)[]>();
const lastStart = new Map<string, number>();

/** Spacing keeps us inside Jolpica's "4 calls per second" budget. */
async function throttle(host: string): Promise<void> {
  const last = lastStart.get(host) ?? 0;
  const now = Date.now();
  const wait = last + HOST_MIN_INTERVAL_MS - now;
  lastStart.set(host, Math.max(last + HOST_MIN_INTERVAL_MS, now));
  if (wait > 0) await sleep(wait);
}

async function acquire(host: string): Promise<void> {
  const current = inFlight.get(host) ?? 0;
  if (current < HOST_CONCURRENCY) {
    inFlight.set(host, current + 1);
    return;
  }
  await new Promise<void>((resolve) => {
    const queue = queues.get(host) ?? [];
    queue.push(resolve);
    queues.set(host, queue);
  });
  inFlight.set(host, (inFlight.get(host) ?? 0) + 1);
}

function release(host: string): void {
  inFlight.set(host, Math.max(0, (inFlight.get(host) ?? 1) - 1));
  const queue = queues.get(host);
  const next = queue?.shift();
  if (next) next();
}

export interface FetchJsonOptions {
  timeoutMs: number;
  retries: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  method?: 'GET' | 'POST';
  body?: unknown;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchJson<T>(url: string, options: FetchJsonOptions): Promise<T> {
  const host = new URL(url).host;
  let lastError: ApiError | null = null;

  for (let attempt = 0; attempt <= options.retries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs);
    const onAbort = () => controller.abort();
    options.signal?.addEventListener('abort', onAbort, { once: true });

    await acquire(host);
    await throttle(host);
    try {
      const response = await fetch(url, {
        method: options.method ?? 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'PitLane/2.0 (+https://github.com)',
          ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...options.headers,
        },
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      });

      if (!response.ok) {
        const retryable = response.status >= 500 || response.status === 429;
        lastError =
          response.status === 429
            ? new ApiError(
                'UPSTREAM_ERROR',
                'The F1 data service is rate limiting requests. Retrying shortly.',
                'upstream-429'
              )
            : new ApiError('UPSTREAM_ERROR', `Upstream responded ${response.status} for ${host}.`);
        if (response.status === 404) {
          throw new ApiError('NOT_FOUND', 'The requested F1 data does not exist upstream.');
        }
        if (!retryable) throw lastError;
      } else {
        const text = await response.text();
        if (text.trim().length === 0) return [] as unknown as T;
        try {
          return JSON.parse(text) as T;
        } catch {
          throw new ApiError('UPSTREAM_ERROR', `Upstream returned malformed JSON from ${host}.`);
        }
      }
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'NOT_FOUND') throw error;
        lastError = error;
      } else if (error instanceof Error && error.name === 'AbortError') {
        lastError = new ApiError('UPSTREAM_TIMEOUT', `Upstream request to ${host} timed out.`);
      } else {
        lastError = new ApiError('UPSTREAM_ERROR', `Could not reach ${host}.`);
      }
    } finally {
      clearTimeout(timeout);
      options.signal?.removeEventListener('abort', onAbort);
      release(host);
    }

    if (attempt < options.retries) {
      await sleep(200 * 2 ** attempt + Math.random() * 120);
    }
  }

  throw lastError ?? new ApiError('UPSTREAM_ERROR', 'Upstream request failed.');
}
