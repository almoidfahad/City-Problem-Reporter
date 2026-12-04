/**
 * Central error handling.
 *  • API requests → standard JSON shape { success:false, message, errors? }
 *  • Page requests → rendered error page (404 / 403 / generic)
 */
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { isApiRequest } from '../utils/http';
import { logger } from '../utils/logger';
import { sendError } from '../utils/response';
import { formatZodErrors } from './validate';

export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(ApiError.notFound(isApiRequest(req) ? `Route ${req.method} ${req.path} not found` : 'Page not found'));
}

function normalise(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (err instanceof ZodError) return ApiError.unprocessable('Validation failed', formatZodErrors(err));
  const e = err as { type?: string; status?: number; message?: string };
  if (e?.type === 'entity.parse.failed') return ApiError.badRequest('Malformed JSON body');
  if (e?.type === 'entity.too.large') return ApiError.tooLarge('Request body is too large');
  if (typeof e?.status === 'number' && e.status >= 400 && e.status < 500) {
    return new ApiError(e.status, e.message ?? 'Bad request');
  }
  logger.error('Unhandled error', { message: e?.message, stack: (err as Error)?.stack });
  return ApiError.internal(env.isProd ? 'Something went wrong' : (e?.message ?? 'Something went wrong'));
}

// Express recognises error handlers by their 4-argument signature.
export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);
  const apiError = normalise(err);

  if (apiError.statusCode >= 500) {
    logger.error(`${req.method} ${req.originalUrl} → ${apiError.statusCode} ${apiError.message}`);
  }

  if (isApiRequest(req) || req.accepts(['html', 'json']) === 'json') {
    return sendError(res, apiError.statusCode, apiError.message, apiError.errors);
  }

  if (apiError.statusCode === 401) {
    return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
  }

  res.status(apiError.statusCode);
  const view = apiError.statusCode === 404 ? 'public/404' : 'public/error';
  return res.render(view, {
    title: apiError.statusCode === 404 ? 'page.notFound' : 'page.error',
    status: apiError.statusCode,
    message: apiError.message,
  });
}
