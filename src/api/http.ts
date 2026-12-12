import type { ZodTypeAny, z } from 'zod';
import { ApiErrorSchema } from '@shared/schemas';

/**
 * Typed client for the PitLane API.
 *
 * Every response is parsed with the shared zod contract, so a backend change
 * that breaks the wire format fails here with a clear message instead of
 * producing `undefined` deep inside a chart.
 */

export class ApiClientError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}

const BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${BASE_URL}${clean}`;
}

export async function apiGet<T extends ZodTypeAny>(
  path: string,
  schema: T,
  options: { signal?: AbortSignal } = {}
): Promise<z.infer<T>> {
  const url = apiUrl(path);

  let response: Response;
  try {
    response = await fetch(url, {
      signal: options.signal,
      headers: { Accept: 'application/json' },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiClientError(
      'The PitLane API is unreachable. Check that the API host is running.',
      'NETWORK',
      0
    );
  }

  if (!response.ok) {
    let code = `HTTP_${response.status}`;
    let message = `The API responded with ${response.status}.`;
    try {
      const body: unknown = await response.json();
      const parsed = ApiErrorSchema.safeParse(body);
      if (parsed.success) {
        code = parsed.data.error.code;
        message = parsed.data.error.message;
      }
    } catch {
      // Keep the generic message when the body is not JSON.
    }
    throw new ApiClientError(message, code, response.status);
  }

  const payload: unknown = await response.json();
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ApiClientError(
      `The API returned data that does not match the contract${first ? ` (${first.path.join('.')}: ${first.message})` : ''}.`,
      'CONTRACT',
      200
    );
  }
  return parsed.data as z.infer<T>;
}

/** Cache hit state reported by the API, useful for the "stale" indicator. */
export function readCacheState(headers: Headers): 'HIT' | 'MISS' | 'STALE' {
  const value = headers.get('x-cache');
  return value === 'HIT' || value === 'STALE' ? value : 'MISS';
}
