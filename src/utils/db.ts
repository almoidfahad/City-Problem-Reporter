/**
 * Helpers that wrap Supabase calls and translate database / network errors
 * into friendly ApiErrors. Every service goes through these so no raw
 * PostgREST message ever leaks to end users.
 */
import type { PostgrestError } from '@supabase/supabase-js';
import { ApiError } from './ApiError';
import { logger } from './logger';

type DbErrorLike = Pick<PostgrestError, 'message'> & Partial<Pick<PostgrestError, 'code' | 'details' | 'hint'>>;

/** Map a PostgREST / Postgres error to an ApiError with a user-friendly message. */
export function mapDbError(error: DbErrorLike, context = 'Database operation'): ApiError {
  const code = error.code ?? '';
  switch (code) {
    case '23505':
      return ApiError.conflict('A record with the same unique value already exists');
    case '23503':
      return ApiError.badRequest('Referenced record does not exist');
    case '23502':
      return ApiError.badRequest('A required field is missing');
    case '23514':
      return ApiError.badRequest('A value is out of the allowed range');
    case '22P02':
    case '22023':
      return ApiError.badRequest('Invalid identifier or value format');
    case 'PGRST116':
      return ApiError.notFound('Record not found');
    case 'PGRST301':
    case '42501':
      logger.error(`${context}: permission denied — check SUPABASE_SERVICE_ROLE_KEY`, { code });
      return ApiError.internal('Server is not allowed to access the database');
    case '42P01':
    case 'PGRST205':
      logger.error(`${context}: table missing — did you run supabase/schema.sql?`, { code, message: error.message });
      return ApiError.internal('Database schema is not initialised');
    default:
      break;
  }
  // supabase-js reports network failures with an empty code and "fetch failed"
  if (!code && /fetch failed|network|ECONNREFUSED|ENOTFOUND|timeout/i.test(error.message)) {
    logger.error(`${context}: cannot reach Supabase`, { message: error.message });
    return ApiError.unavailable('Database is temporarily unreachable. Please try again shortly.');
  }
  logger.error(`${context} failed`, { code, message: error.message, details: error.details, hint: error.hint });
  return ApiError.internal('A database error occurred');
}

/**
 * Await a Supabase query, throw a mapped ApiError on failure and return `data`.
 * Also catches thrown exceptions (e.g. DNS failure) so callers only ever see ApiErrors.
 */
/** Data type of the *successful* branch of a supabase-js response union. */
type SuccessData<R> = R extends { error: null; data: infer D } ? D : never;
type DbResponse = { data: unknown; error: PostgrestError | null };

export async function db<R extends DbResponse>(query: PromiseLike<R>, context?: string): Promise<SuccessData<R>> {
  let result: R;
  try {
    result = await query;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw mapDbError({ message: (err as Error)?.message ?? String(err) }, context);
  }
  if (result.error) throw mapDbError(result.error, context);
  return result.data as SuccessData<R>;
}

/** Like `db()` but also returns the exact row count (requires `{ count: 'exact' }`). */
export async function dbWithCount<R extends DbResponse & { count: number | null }>(
  query: PromiseLike<R>,
  context?: string,
): Promise<{ data: SuccessData<R>; count: number }> {
  let result: R;
  try {
    result = await query;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    throw mapDbError({ message: (err as Error)?.message ?? String(err) }, context);
  }
  // PGRST103 = requested page is past the last row → treat as an empty page.
  if (result.error?.code === 'PGRST103') return { data: [] as SuccessData<R>, count: result.count ?? 0 };
  if (result.error) throw mapDbError(result.error, context);
  return { data: result.data as SuccessData<R>, count: result.count ?? 0 };
}

/** Run a HEAD count query and return just the number. */
export async function dbCount(
  query: PromiseLike<{ error: PostgrestError | null; count: number | null }>,
  context?: string,
): Promise<number> {
  let result: { error: PostgrestError | null; count: number | null };
  try {
    result = await query;
  } catch (err) {
    throw mapDbError({ message: (err as Error)?.message ?? String(err) }, context);
  }
  if (result.error) throw mapDbError(result.error, context);
  return result.count ?? 0;
}

/**
 * Make a free-text search term safe for PostgREST `or()` / `ilike` filters
 * (commas, parentheses and wildcards have special meaning there).
 */
export function sanitizeSearch(term: string): string {
  return term
    .replace(/[%_*,()\\:"'.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
}

/** Build pagination metadata. */
export function paginationMeta(page: number, limit: number, total: number) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, totalPages, hasNext: page < totalPages, hasPrev: page > 1 };
}

export type Pagination = ReturnType<typeof paginationMeta>;
