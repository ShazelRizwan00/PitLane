import type { FastifyReply, FastifyRequest } from 'fastify';
import { z, type ZodTypeAny } from 'zod';
import type { SourceMeta } from '../../../shared/src/schemas';
import { ApiError } from '../lib/errors';

export function cacheHeader(meta: SourceMeta): string {
  if (!meta.cached) return 'MISS';
  return meta.stale ? 'STALE' : 'HIT';
}

/**
 * Serialises through the shared contract so we cannot ship a payload the web
 * client is unable to parse.
 */
export function sendContract<T>(reply: FastifyReply, schema: ZodTypeAny, payload: T, meta?: SourceMeta): FastifyReply {
  if (meta) reply.header('x-cache', cacheHeader(meta));
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
      .join('; ');
    throw new ApiError('INTERNAL', 'Response did not match the published contract.', detail);
  }
  return reply.send(parsed.data);
}

export function yearFrom(request: FastifyRequest): number {
  const value = (request.params as { year?: string }).year;
  const parsed = z.coerce.number().int().min(1950).max(2100).safeParse(value);
  if (!parsed.success) {
    throw new ApiError('VALIDATION', 'Invalid season year. Expected a four digit year.');
  }
  return parsed.data;
}

export function roundFrom(request: FastifyRequest): number {
  const value = (request.params as { round?: string }).round;
  const parsed = z.coerce.number().int().min(1).max(40).safeParse(value);
  if (!parsed.success) {
    throw new ApiError('VALIDATION', 'Invalid round number.');
  }
  return parsed.data;
}

export function sessionKeyFrom(request: FastifyRequest): number {
  const value = (request.params as { key?: string }).key;
  const parsed = z.coerce.number().int().positive().safeParse(value);
  if (!parsed.success) {
    throw new ApiError('VALIDATION', 'Invalid session key.');
  }
  return parsed.data;
}
