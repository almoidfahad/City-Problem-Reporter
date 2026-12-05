/**
 * Zod validation middleware. Parses body / query / params BEFORE the
 * controller runs and stores the typed result on `req.validated`
 * (Express 5 makes req.query read-only, so we never mutate it).
 */
import type { NextFunction, Request, Response } from 'express';
import { z, type ZodType } from 'zod';
import { ApiError } from '../utils/ApiError';

interface Schemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

/** Convert Zod issues into `{ field: message }` (first message per field). */
export function formatZodErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_root';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export function validate(schemas: Schemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    req.validated = req.validated ?? {};
    const errors: Record<string, string> = {};
    for (const part of ['params', 'query', 'body'] as const) {
      const schema = schemas[part];
      if (!schema) continue;
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) req.validated[part] = result.data;
      else Object.assign(errors, formatZodErrors(result.error));
    }
    if (Object.keys(errors).length) return next(ApiError.unprocessable('Please fix the highlighted fields', errors));
    return next();
  };
}

/** Typed accessor for validated data inside controllers. */
export function validated<T>(req: Request, part: 'body' | 'query' | 'params'): T {
  return req.validated?.[part] as T;
}
