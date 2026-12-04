/**
 * JWT helpers — short-lived access tokens + long-lived refresh tokens,
 * each signed with its own secret.
 */
import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import type { UserRole } from '../types/supabase.types';

const ISSUER = 'city-problem-reporter';
const ACCESS_AUDIENCE = 'cpr:access';
const REFRESH_AUDIENCE = 'cpr:refresh';

export interface AccessTokenPayload {
  sub: string;
  role: UserRole;
}

export interface RefreshTokenPayload {
  sub: string;
  jti: string;
}

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

/** Parse durations like "15m", "2h", "7d", "30s" into milliseconds. */
export function durationToMs(value: string): number {
  const match = /^(\d+)\s*(ms|s|m|h|d)?$/.exec(value.trim());
  if (!match) return 15 * 60 * 1000;
  const n = Number(match[1]);
  const unit = match[2] ?? 's';
  const factor = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit] ?? 1000;
  return n * factor;
}

export const accessTokenTtlMs = durationToMs(env.JWT_ACCESS_EXPIRES);
export const refreshTokenTtlMs = env.JWT_REFRESH_EXPIRES_DAYS * 86_400_000;

export function signAccessToken(payload: AccessTokenPayload): string {
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: Math.floor(accessTokenTtlMs / 1000),
    issuer: ISSUER,
    audience: ACCESS_AUDIENCE,
  };
  return jwt.sign({ role: payload.role }, env.JWT_SECRET, { ...options, subject: payload.sub });
}

export function signRefreshToken(payload: RefreshTokenPayload): string {
  return jwt.sign({}, env.JWT_REFRESH_SECRET, {
    algorithm: 'HS256',
    expiresIn: Math.floor(refreshTokenTtlMs / 1000),
    issuer: ISSUER,
    audience: REFRESH_AUDIENCE,
    subject: payload.sub,
    jwtid: payload.jti,
  });
}

/** Returns the payload or null when the token is invalid/expired. */
export function verifyAccessToken(token: string): AccessTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: ACCESS_AUDIENCE,
    }) as jwt.JwtPayload;
    if (!decoded.sub || (decoded.role !== 'ADMIN' && decoded.role !== 'CITIZEN')) return null;
    return { sub: decoded.sub, role: decoded.role };
  } catch {
    return null;
  }
}

export function verifyRefreshToken(token: string): RefreshTokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: REFRESH_AUDIENCE,
    }) as jwt.JwtPayload;
    if (!decoded.sub || !decoded.jti) return null;
    return { sub: decoded.sub, jti: decoded.jti };
  } catch {
    return null;
  }
}
