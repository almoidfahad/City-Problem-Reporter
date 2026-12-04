/**
 * Authentication service — registration, login, refresh-token rotation,
 * logout and profile management. Users live in our own `users` table.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { supabaseAdmin } from '../config/supabase';
import { ApiError } from '../utils/ApiError';
import { db } from '../utils/db';
import { logger } from '../utils/logger';
import {
  refreshTokenTtlMs,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/jwt';
import type { PublicUser, User, UserUpdate } from '../types/supabase.types';
import { deleteAvatar, uploadAvatar } from './storage.service';

const BCRYPT_ROUNDS = 12;
/** Columns that are safe to return to clients (everything except the password hash). */
export const PUBLIC_USER_COLUMNS = 'id,name,email,phone,role,avatar_url,is_banned,created_at,updated_at';
/** A refresh token that was rotated less than this long ago is still accepted (parallel requests). */
const ROTATION_GRACE_MS = 30_000;

// A real bcrypt hash used to keep login timing constant when the e-mail does not exist.
const DUMMY_HASH = bcrypt.hashSync('timing-attack-protection', BCRYPT_ROUNDS);

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface ClientMeta {
  ip?: string;
  userAgent?: string;
}

export interface RefreshResult {
  user: PublicUser;
  accessToken: string;
  /** Undefined when an already-rotated token was used inside the grace window. */
  refreshToken?: string;
}

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

export function toPublicUser(user: User | PublicUser): PublicUser {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password: _password, ...rest } = user as User;
  return rest;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function findUserById(id: string): Promise<PublicUser | null> {
  return db(
    supabaseAdmin.from('users').select(PUBLIC_USER_COLUMNS).eq('id', id).maybeSingle(),
    'Load user',
  );
}

async function findUserByEmailWithPassword(email: string): Promise<User | null> {
  return db(supabaseAdmin.from('users').select('*').eq('email', email.toLowerCase()).maybeSingle(), 'Find user');
}

/** Issue a new access + refresh token pair and persist the refresh token hash. */
export async function issueTokens(user: PublicUser, meta: ClientMeta = {}): Promise<AuthTokens> {
  const jti = crypto.randomUUID();
  const refreshToken = signRefreshToken({ sub: user.id, jti });
  await db(
    supabaseAdmin.from('refresh_tokens').insert({
      id: jti,
      user_id: user.id,
      token_hash: sha256(refreshToken),
      user_agent: meta.userAgent?.slice(0, 300) ?? null,
      ip: meta.ip ?? null,
      expires_at: new Date(Date.now() + refreshTokenTtlMs).toISOString(),
    }),
    'Store refresh token',
  );
  return { accessToken: signAccessToken({ sub: user.id, role: user.role }), refreshToken };
}

export async function register(
  input: { name: string; email: string; password: string; phone?: string | null },
  meta: ClientMeta,
): Promise<{ user: PublicUser; tokens: AuthTokens }> {
  const email = input.email.toLowerCase();
  const existing = await db(
    supabaseAdmin.from('users').select('id').eq('email', email).maybeSingle(),
    'Check e-mail',
  );
  if (existing) throw ApiError.conflict('An account with this e-mail already exists');

  const password = await hashPassword(input.password);
  const user = await db(
    supabaseAdmin
      .from('users')
      .insert({ name: input.name, email, password, phone: input.phone || null, role: 'CITIZEN' })
      .select(PUBLIC_USER_COLUMNS)
      .single(),
    'Create user',
  );
  const tokens = await issueTokens(user, meta);
  logger.info('New user registered', { userId: user.id });
  return { user, tokens };
}

export async function login(
  input: { email: string; password: string },
  meta: ClientMeta,
): Promise<{ user: PublicUser; tokens: AuthTokens }> {
  const user = await findUserByEmailWithPassword(input.email);
  const valid = await bcrypt.compare(input.password, user?.password ?? DUMMY_HASH);
  if (!user || !valid) throw ApiError.unauthorized('Invalid e-mail or password');
  if (user.is_banned) throw ApiError.forbidden('This account has been suspended. Contact the city office.');

  const publicUser = toPublicUser(user);
  const tokens = await issueTokens(publicUser, meta);
  return { user: publicUser, tokens };
}

/**
 * Rotate a refresh token. Implements reuse detection: presenting a token that
 * was revoked (outside the short grace window) revokes every session of that user.
 */
export async function refresh(token: string, meta: ClientMeta = {}): Promise<RefreshResult> {
  const payload = verifyRefreshToken(token);
  if (!payload) throw ApiError.unauthorized('Session expired, please log in again');

  const record = await db(
    supabaseAdmin.from('refresh_tokens').select('*').eq('id', payload.jti).maybeSingle(),
    'Load refresh token',
  );
  if (!record || record.user_id !== payload.sub || record.token_hash !== sha256(token)) {
    throw ApiError.unauthorized('Session expired, please log in again');
  }
  if (new Date(record.expires_at).getTime() < Date.now()) {
    throw ApiError.unauthorized('Session expired, please log in again');
  }

  const user = await findUserById(payload.sub);
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  if (user.is_banned) throw ApiError.forbidden('This account has been suspended');

  if (record.revoked_at) {
    const revokedAgo = Date.now() - new Date(record.revoked_at).getTime();
    if (record.replaced_by && revokedAgo < ROTATION_GRACE_MS) {
      // Concurrent request raced the rotation — hand out an access token only.
      return { user, accessToken: signAccessToken({ sub: user.id, role: user.role }) };
    }
    logger.warn('Refresh token reuse detected — revoking all sessions', { userId: user.id });
    await revokeAllSessions(user.id);
    throw ApiError.unauthorized('Session expired, please log in again');
  }

  const tokens = await issueTokens(user, meta);
  const newJti = verifyRefreshToken(tokens.refreshToken)?.jti ?? null;
  await db(
    supabaseAdmin
      .from('refresh_tokens')
      .update({ revoked_at: new Date().toISOString(), replaced_by: newJti })
      .eq('id', record.id),
    'Rotate refresh token',
  );
  return { user, ...tokens };
}

/** Revoke a single refresh token (logout). Invalid tokens are ignored. */
export async function logout(token: string | undefined): Promise<void> {
  if (!token) return;
  const payload = verifyRefreshToken(token);
  if (!payload) return;
  await db(
    supabaseAdmin
      .from('refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', payload.jti)
      .is('revoked_at', null),
    'Revoke refresh token',
  );
}

export async function revokeAllSessions(userId: string): Promise<void> {
  await db(
    supabaseAdmin
      .from('refresh_tokens')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('revoked_at', null),
    'Revoke sessions',
  );
}

export async function updateProfile(
  userId: string,
  input: {
    name?: string;
    phone?: string | null;
    currentPassword?: string;
    newPassword?: string;
    removeAvatar?: boolean;
  },
  avatarFile?: Express.Multer.File,
): Promise<PublicUser> {
  const current = await db(supabaseAdmin.from('users').select('*').eq('id', userId).maybeSingle(), 'Load user');
  if (!current) throw ApiError.notFound('User not found');

  const patch: UserUpdate = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.phone !== undefined) patch.phone = input.phone || null;

  if (input.newPassword) {
    const ok = input.currentPassword ? await bcrypt.compare(input.currentPassword, current.password) : false;
    if (!ok) {
      throw ApiError.unprocessable('Validation failed', { currentPassword: 'Current password is incorrect' });
    }
    patch.password = await hashPassword(input.newPassword);
  }

  let uploadedAvatar: string | null = null;
  if (avatarFile) {
    uploadedAvatar = await uploadAvatar(avatarFile, userId);
    patch.avatar_url = uploadedAvatar;
  } else if (input.removeAvatar) {
    patch.avatar_url = null;
  }

  if (Object.keys(patch).length === 0) return toPublicUser(current);

  let updated: PublicUser;
  try {
    updated = await db(
      supabaseAdmin.from('users').update(patch).eq('id', userId).select(PUBLIC_USER_COLUMNS).single(),
      'Update profile',
    );
  } catch (err) {
    if (uploadedAvatar) await deleteAvatar(uploadedAvatar); // don't leave orphans behind
    throw err;
  }

  // Old avatar is replaced/removed → clean it up from storage.
  if ('avatar_url' in patch && current.avatar_url && current.avatar_url !== patch.avatar_url) {
    await deleteAvatar(current.avatar_url);
  }
  return updated;
}
