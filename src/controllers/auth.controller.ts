/**
 * Auth controller — thin HTTP layer over auth.service.
 *
 * Browser clients receive tokens as httpOnly cookies only. Non-browser clients
 * (mobile apps, Postman) can send `X-Auth-Mode: token` to also receive the
 * tokens in the JSON body and then authenticate with `Authorization: Bearer`.
 */
import type { Request, Response } from 'express';
import * as authService from '../services/auth.service';
import { ApiError } from '../utils/ApiError';
import { clearAuthCookies, setAccessCookie, setAuthCookies, setRefreshCookie } from '../utils/cookies';
import { clientMeta } from '../utils/http';
import { REFRESH_COOKIE, accessTokenTtlMs } from '../utils/jwt';
import { sendSuccess } from '../utils/response';
import { validated } from '../middlewares/validate';
import type { LoginInput, ProfileInput, RegisterInput } from '../validators/auth.validator';

const wantsTokenInBody = (req: Request) => req.get('x-auth-mode')?.toLowerCase() === 'token';

function authPayload(req: Request, user: unknown, tokens: { accessToken: string; refreshToken?: string }) {
  if (!wantsTokenInBody(req)) return { user };
  return { user, ...tokens, expiresIn: Math.floor(accessTokenTtlMs / 1000) };
}

export async function register(req: Request, res: Response) {
  const input = validated<RegisterInput>(req, 'body');
  const { user, tokens } = await authService.register(input, clientMeta(req));
  setAuthCookies(res, tokens);
  return sendSuccess(res, authPayload(req, user, tokens), 'Registration successful', 201);
}

export async function login(req: Request, res: Response) {
  const input = validated<LoginInput>(req, 'body');
  const { user, tokens } = await authService.login(input, clientMeta(req));
  setAuthCookies(res, tokens);
  return sendSuccess(res, authPayload(req, user, tokens), 'Logged in successfully');
}

export async function logout(req: Request, res: Response) {
  const body = req.body as { refreshToken?: string } | undefined;
  await authService.logout(body?.refreshToken ?? req.cookies?.[REFRESH_COOKIE]);
  clearAuthCookies(res);
  return sendSuccess(res, null, 'Logged out');
}

export async function refresh(req: Request, res: Response) {
  const body = (validated<{ refreshToken?: string }>(req, 'body') ?? {}) as { refreshToken?: string };
  const token = body.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined);
  if (!token) throw ApiError.unauthorized('No refresh token provided');
  try {
    const result = await authService.refresh(token, clientMeta(req));
    setAccessCookie(res, result.accessToken);
    if (result.refreshToken) setRefreshCookie(res, result.refreshToken);
    return sendSuccess(
      res,
      authPayload(req, result.user, { accessToken: result.accessToken, refreshToken: result.refreshToken }),
      'Token refreshed',
    );
  } catch (err) {
    clearAuthCookies(res);
    throw err;
  }
}

export async function me(req: Request, res: Response) {
  return sendSuccess(res, { user: req.user }, 'Current user');
}

export async function updateProfile(req: Request, res: Response) {
  const input = validated<ProfileInput>(req, 'body');
  const user = await authService.updateProfile(req.user!.id, input, req.file);
  // A password change signs out every other device.
  if (input.newPassword) {
    await authService.revokeAllSessions(user.id);
    const tokens = await authService.issueTokens(user, clientMeta(req));
    setAuthCookies(res, tokens);
  }
  return sendSuccess(res, { user }, 'Profile updated');
}
