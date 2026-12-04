/**
 * Authentication middlewares.
 *
 *  loadUser    – runs on every request. Reads the access token from the
 *                `Authorization: Bearer` header or the httpOnly cookie, loads the
 *                user from the DB (so bans / role changes apply immediately) and
 *                transparently refreshes an expired access token using the
 *                refresh-token cookie.
 *  requireAuth – guards routes that need a logged-in user (401 JSON for the API,
 *                redirect to /login for pages).
 */
import type { NextFunction, Request, Response } from 'express';
import * as authService from '../services/auth.service';
import { ApiError } from '../utils/ApiError';
import { clearAuthCookies, setAccessCookie, setRefreshCookie } from '../utils/cookies';
import { clientMeta, isApiRequest } from '../utils/http';
import { ACCESS_COOKIE, REFRESH_COOKIE, verifyAccessToken } from '../utils/jwt';
import { logger } from '../utils/logger';

function bearerToken(req: Request): string | undefined {
  const header = req.get('authorization');
  if (header && /^Bearer\s+/i.test(header)) return header.replace(/^Bearer\s+/i, '').trim();
  return undefined;
}

export async function loadUser(req: Request, res: Response, next: NextFunction) {
  const bearer = bearerToken(req);
  const token = bearer ?? (req.cookies?.[ACCESS_COOKIE] as string | undefined);

  try {
    if (token) {
      const payload = verifyAccessToken(token);
      if (payload) {
        const user = await authService.findUserById(payload.sub);
        if (user && !user.is_banned) {
          req.user = user;
          res.locals.user = user;
          return next();
        }
        // Valid signature but user deleted/banned → wipe the session.
        if (!bearer) clearAuthCookies(res);
        if (user?.is_banned && !bearer) res.flash('error', 'flash.banned');
        return next();
      }
    }

    // Header-based clients must refresh explicitly via POST /api/auth/refresh.
    if (bearer) return next();

    const refreshToken = req.cookies?.[REFRESH_COOKIE] as string | undefined;
    if (!refreshToken) return next();

    try {
      const result = await authService.refresh(refreshToken, clientMeta(req));
      setAccessCookie(res, result.accessToken);
      if (result.refreshToken) setRefreshCookie(res, result.refreshToken);
      req.user = result.user;
      res.locals.user = result.user;
    } catch (err) {
      clearAuthCookies(res);
      if (!(err instanceof ApiError) || err.statusCode >= 500) throw err;
    }
    return next();
  } catch (err) {
    // A DB outage should not take public pages down — treat the visitor as a guest.
    logger.error('loadUser failed', { message: (err as Error).message });
    return next();
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (req.user) return next();
  if (isApiRequest(req)) return next(ApiError.unauthorized());
  return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
}

/** Pages like /login and /register redirect logged-in users to their dashboard. */
export function guestOnly(req: Request, res: Response, next: NextFunction) {
  if (!req.user) return next();
  return res.redirect(req.user.role === 'ADMIN' ? '/admin' : '/dashboard');
}
