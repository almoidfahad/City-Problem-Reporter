/**
 * CSRF protection — signed double-submit token.
 *
 *  • A random per-browser secret lives in an httpOnly cookie (`csrf_secret`).
 *  • Pages receive `csrfToken` = nonce + HMAC(server secret, browser secret + nonce)
 *    via a <meta> tag / hidden input.
 *  • Unsafe requests (POST/PUT/PATCH/DELETE) must echo the token in the
 *    `X-CSRF-Token` header (fetch/XHR) or `_csrf` body field (plain forms).
 *
 * Requests authenticated purely with an `Authorization: Bearer` header carry no
 * ambient credentials and are exempt, as are cookie-less JSON requests (a
 * cross-site page cannot send JSON without a CORS preflight, which we deny).
 */
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { ApiError } from '../utils/ApiError';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../utils/jwt';

export const CSRF_COOKIE = 'csrf_secret';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function sign(secret: string, nonce: string): string {
  return crypto.createHmac('sha256', env.csrfSecret).update(`${secret}.${nonce}`).digest('base64url');
}

export function createCsrfToken(secret: string): string {
  const nonce = crypto.randomBytes(16).toString('base64url');
  return `${nonce}.${sign(secret, nonce)}`;
}

export function verifyCsrfToken(secret: string | undefined, token: unknown): boolean {
  if (!secret || typeof token !== 'string') return false;
  const [nonce, signature] = token.split('.');
  if (!nonce || !signature) return false;
  const expected = Buffer.from(sign(secret, nonce));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  let secret = req.cookies?.[CSRF_COOKIE] as string | undefined;
  const hadCookies = Boolean(secret || req.cookies?.[ACCESS_COOKIE] || req.cookies?.[REFRESH_COOKIE]);

  if (!secret || secret.length < 32) {
    secret = crypto.randomBytes(32).toString('base64url');
    res.cookie(CSRF_COOKIE, secret, {
      httpOnly: true,
      secure: env.isProd,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 3600 * 1000,
    });
  }

  // Lazily expose a fresh token to views / JSON responses.
  const browserSecret = secret;
  res.locals.csrfToken = createCsrfToken(browserSecret);

  if (SAFE_METHODS.has(req.method)) return next();

  const usesBearer = /^Bearer\s+/i.test(req.get('authorization') ?? '');
  if (usesBearer) return next();

  const isJson = req.is('application/json') === 'application/json';
  if (!hadCookies && isJson) return next();

  const body = req.body as Record<string, unknown> | undefined;
  const token = req.get('x-csrf-token') ?? body?._csrf;
  if (hadCookies && verifyCsrfToken(req.cookies?.[CSRF_COOKIE], token)) return next();

  return next(new ApiError(403, 'Invalid or missing CSRF token. Refresh the page and try again.'));
}
