/**
 * Admin service — user management and the admin audit log.
 */
import { supabaseAdmin } from '../config/supabase';
import { ApiError } from '../utils/ApiError';
import { db, dbWithCount, paginationMeta, sanitizeSearch } from '../utils/db';
import { logger } from '../utils/logger';
import type { AdminLog, Json, PublicUser, UserRole } from '../types/supabase.types';
import type { AdminUsersQuery } from '../validators/complaint.validator';
import { PUBLIC_USER_COLUMNS, revokeAllSessions } from './auth.service';

export type AdminAction =
  | 'COMPLAINT_UPDATE'
  | 'COMPLAINT_BULK_STATUS'
  | 'COMPLAINT_DELETE'
  | 'USER_ROLE'
  | 'USER_BAN'
  | 'USER_UNBAN'
  | 'EXPORT_CSV';

export interface UserWithCount extends PublicUser {
  complaint_count: number;
}

export interface AdminLogWithAdmin extends AdminLog {
  admin: { id: string; name: string; email: string } | null;
}

/** Record an admin action. Never throws — auditing must not break the action itself. */
export async function logAdminAction(
  adminId: string,
  action: AdminAction,
  targetType: 'complaint' | 'user' | 'system',
  targetId: string | null,
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db(
      supabaseAdmin.from('admin_logs').insert({
        admin_id: adminId,
        action,
        target_type: targetType,
        target_id: targetId,
        details: details as Json,
      }),
      'Write admin log',
    );
  } catch (err) {
    logger.error('Failed to write admin log', { action, message: (err as Error).message });
  }
}

export async function listUsers(query: AdminUsersQuery) {
  const { page, limit } = query;
  let q = supabaseAdmin
    .from('users')
    .select(`${PUBLIC_USER_COLUMNS}, complaints(count)`, { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * limit, page * limit - 1);
  if (query.role) q = q.eq('role', query.role);
  if (query.banned) q = q.eq('is_banned', query.banned === 'true');
  if (query.q) {
    const term = sanitizeSearch(query.q);
    if (term) q = q.or(`name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
  }
  const { data, count } = await dbWithCount(q, 'List users');
  const rows = (data ?? []) as unknown as (PublicUser & { complaints: { count: number }[] | null })[];
  const items: UserWithCount[] = rows.map(({ complaints, ...user }) => ({
    ...user,
    complaint_count: complaints?.[0]?.count ?? 0,
  }));
  return { items, pagination: paginationMeta(page, limit, count) };
}

async function getUser(id: string): Promise<PublicUser> {
  const user = await db(supabaseAdmin.from('users').select(PUBLIC_USER_COLUMNS).eq('id', id).maybeSingle(), 'Load user');
  if (!user) throw ApiError.notFound('User not found');
  return user;
}

export async function setRole(admin: PublicUser, userId: string, role: UserRole): Promise<PublicUser> {
  if (admin.id === userId) throw ApiError.badRequest('You cannot change your own role');
  const target = await getUser(userId);
  if (target.role === role) return target;
  const updated = await db(
    supabaseAdmin.from('users').update({ role }).eq('id', userId).select(PUBLIC_USER_COLUMNS).single(),
    'Update role',
  );
  await logAdminAction(admin.id, 'USER_ROLE', 'user', userId, { email: target.email, from: target.role, to: role });
  return updated;
}

export async function setBan(admin: PublicUser, userId: string, banned: boolean): Promise<PublicUser> {
  if (admin.id === userId) throw ApiError.badRequest('You cannot ban yourself');
  const target = await getUser(userId);
  if (target.is_banned === banned) return target;
  const updated = await db(
    supabaseAdmin.from('users').update({ is_banned: banned }).eq('id', userId).select(PUBLIC_USER_COLUMNS).single(),
    'Update ban status',
  );
  // Kick a banned user out of every active session immediately.
  if (banned) await revokeAllSessions(userId);
  await logAdminAction(admin.id, banned ? 'USER_BAN' : 'USER_UNBAN', 'user', userId, { email: target.email });
  return updated;
}

export async function listLogs(page: number, limit: number) {
  const { data, count } = await dbWithCount(
    supabaseAdmin
      .from('admin_logs')
      .select('*, admin:users!admin_logs_admin_id_fkey(id,name,email)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range((page - 1) * limit, page * limit - 1),
    'List admin logs',
  );
  return {
    items: (data ?? []) as unknown as AdminLogWithAdmin[],
    pagination: paginationMeta(page, limit, count),
  };
}
