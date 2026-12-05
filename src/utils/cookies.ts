/**
 * Auth cookie helpers. Tokens live in httpOnly cookies so client-side JS
 * (and therefore XSS) can never read them.
 */
import type { CookieOptions, Response } from 'express';
import { env } from '../config/env';
import { ACCESS_COOKIE, REFRESH_COOKIE, accessTokenTtlMs, refreshTokenTtlMs } from './jwt';

const base: CookieOptions = {
  httpOnly: true,
  secure: env.isProd,
  sameSite: 'lax',
  path: '/',
};

export function setAccessCookie(res: Response, token: string) {
  res.cookie(ACCESS_COOKIE, token, { ...base, maxAge: accessTokenTtlMs });
}

export function setRefreshCookie(res: Response, token: string) {
  // Refresh token is only ever needed by the server, scoped to the whole site
  // because SSR pages refresh silently.
  res.cookie(REFRESH_COOKIE, token, { ...base, maxAge: refreshTokenTtlMs });
}

export function setAuthCookies(res: Response, tokens: { accessToken: string; refreshToken: string }) {
  setAccessCookie(res, tokens.accessToken);
  setRefreshCookie(res, tokens.refreshToken);
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, base);
  res.clearCookie(REFRESH_COOKIE, base);
}
