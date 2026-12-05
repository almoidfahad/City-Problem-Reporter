/**
 * Complaint service — all complaint reads/writes, status history, statistics
 * and CSV export. Controllers stay thin; every Supabase call lives here.
 */
import { supabaseAdmin } from '../config/supabase';
import { ApiError } from '../utils/ApiError';
import { db, dbCount, dbWithCount, paginationMeta, sanitizeSearch, type Pagination } from '../utils/db';
import { reverseGeocode } from '../utils/geocode';
import { logger } from '../utils/logger';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  type Complaint,
  type ComplaintCategory,
  type ComplaintDetail,
  type ComplaintPriority,
  type ComplaintStatus,
  type ComplaintUpdate,
  type ComplaintWithReporter,
  type PublicUser,
  type StatusLogInsert,
  type StatusLogWithActor,
} from '../types/supabase.types';
import type {
  AdminListQuery,
  AdminUpdateInput,
  BulkStatusInput,
  CreateComplaintInput,
  ListComplaintsQuery,
  UpdateComplaintInput,
} from '../validators/complaint.validator';
import { deleteComplaintImage, uploadComplaintImage } from './storage.service';
import { logAdminAction } from './admin.service';

const REPORTER_EMBED = 'reporter:users!complaints_user_id_fkey(id,name,avatar_url)';
const ACTOR_EMBED = 'actor:users!status_logs_changed_by_fkey(id,name,role)';
const DHAKA_OFFSET_MS = 6 * 3600 * 1000; // Asia/Dhaka is UTC+6 with no DST

export interface ListResult<T> {
  items: T[];
  pagination: Pagination;
}

interface ListFilters {
  page: number;
  limit: number;
  status?: ComplaintStatus;
  category?: ComplaintCategory;
  priority?: ComplaintPriority;
  q?: string;
  from?: string;
  to?: string;
  userId?: string;
  sort?: string;
  ascending?: boolean;
}

// ─── Small in-memory cache for expensive aggregate queries ─────────────────
const cache = new Map<string, { expires: number; value: unknown }>();
async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as T;
  const value = await fn();
  cache.set(key, { value, expires: Date.now() + ttlMs });
  return value;
}
export function invalidateStats() {
  cache.clear();
}

/** "Rahim Uddin" → "Rahim U." — used on public pages to protect reporter privacy. */
export function maskName(name: string | null | undefined): string {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0] as string;
  return `${parts[0]} ${(parts[parts.length - 1] as string).charAt(0)}.`;
}

/** Remove owner-identifying data before sending a complaint to anonymous visitors. */
export function toPublicComplaint<T extends ComplaintWithReporter>(c: T): Omit<T, 'user_id'> & { user_id?: never } {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { user_id: _userId, ...rest } = c;
  return {
    ...rest,
    // The reporter's account id is never exposed publicly (same rule as user_id).
    reporter: c.reporter ? { id: '', name: maskName(c.reporter.name), avatar_url: c.reporter.avatar_url } : null,
  } as Omit<T, 'user_id'> & { user_id?: never };
}

/** Dhaka-local YYYY-MM-DD → UTC ISO boundaries. */
function dayStartIso(date: string) {
  return new Date(`${date}T00:00:00.000+06:00`).toISOString();
}
function dayEndIso(date: string) {
  return new Date(`${date}T23:59:59.999+06:00`).toISOString();
}

// ─── Queries ────────────────────────────────────────────────────────────────

async function listInternal(filters: ListFilters): Promise<ListResult<ComplaintWithReporter>> {
  const { page, limit } = filters;
  let query = supabaseAdmin.from('complaints').select(`*, ${REPORTER_EMBED}`, { count: 'exact' });

  if (filters.userId) query = query.eq('user_id', filters.userId);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.category) query = query.eq('category', filters.category);
  if (filters.priority) query = query.eq('priority', filters.priority);
  if (filters.from) query = query.gte('created_at', dayStartIso(filters.from));
  if (filters.to) query = query.lte('created_at', dayEndIso(filters.to));
  if (filters.q) {
    const term = sanitizeSearch(filters.q);
    if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%,address.ilike.%${term}%`);
  }

  const sort = filters.sort ?? 'created_at';
  query = query.order(sort, { ascending: filters.ascending ?? false });
  if (sort !== 'created_at') query = query.order('created_at', { ascending: false });
  query = query.range((page - 1) * limit, page * limit - 1);

  const { data, count } = await dbWithCount(query, 'List complaints');
  const items = (data ?? []) as unknown as ComplaintWithReporter[];
  const total = count;
  return { items, pagination: paginationMeta(page, limit, total) };
}

/** Public list (filters, search, pagination). */
export async function listPublic(query: ListComplaintsQuery) {
  const result = await listInternal({
    page: query.page,
    limit: query.limit,
    status: query.status,
    category: query.category,
    q: query.q,
    ascending: query.sort === 'oldest',
  });
  return { items: result.items.map(toPublicComplaint), pagination: result.pagination };
}

/** Complaints of one citizen. */
export async function listForUser(userId: string, query: ListComplaintsQuery) {
  return listInternal({
    page: query.page,
    limit: query.limit,
    status: query.status,
    category: query.category,
    q: query.q,
    userId,
    ascending: query.sort === 'oldest',
  });
}

/** Admin list with advanced filters + sorting. */
export async function listAdmin(query: AdminListQuery) {
  return listInternal({
    page: query.page,
    limit: query.limit,
    status: query.status,
    category: query.category,
    priority: query.priority,
    q: query.q,
    from: query.from,
    to: query.to,
    sort: query.sort,
    ascending: query.order === 'asc',
  });
}

/** Lightweight points for the public Leaflet map. */
export async function mapPoints(filters: { status?: ComplaintStatus; category?: ComplaintCategory }) {
  let query = supabaseAdmin
    .from('complaints')
    .select('id,title,category,status,latitude,longitude,address,image_url,created_at,updated_at')
    .order('created_at', { ascending: false })
    .limit(1000);
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.category) query = query.eq('category', filters.category);
  return db(query, 'Load map points');
}

export async function getRawById(id: string): Promise<Complaint> {
  const row = await db(supabaseAdmin.from('complaints').select('*').eq('id', id).maybeSingle(), 'Load complaint');
  if (!row) throw ApiError.notFound('Complaint not found');
  return row;
}

/** Full detail: complaint + reporter + ordered status timeline. */
export async function getDetail(id: string): Promise<ComplaintDetail> {
  const [complaint, logs] = await Promise.all([
    db(
      supabaseAdmin.from('complaints').select(`*, ${REPORTER_EMBED}`).eq('id', id).maybeSingle(),
      'Load complaint',
    ),
    db(
      supabaseAdmin
        .from('status_logs')
        .select(`*, ${ACTOR_EMBED}`)
        .eq('complaint_id', id)
        .order('created_at', { ascending: true }),
      'Load status logs',
    ),
  ]);
  if (!complaint) throw ApiError.notFound('Complaint not found');
  return {
    ...(complaint as unknown as ComplaintWithReporter),
    logs: (logs ?? []) as unknown as StatusLogWithActor[],
  };
}

/** Public-safe detail (masked reporter, admins on the timeline shown generically). */
export async function getPublicDetail(id: string) {
  const detail = await getDetail(id);
  return {
    ...toPublicComplaint(detail),
    logs: detail.logs.map((log) => ({
      ...log,
      changed_by: null,
      actor: log.actor ? { id: '', name: log.actor.role === 'ADMIN' ? 'City Office' : maskName(log.actor.name), role: log.actor.role } : null,
    })),
  };
}

export async function recentResolved(limit = 6) {
  const rows = await db(
    supabaseAdmin
      .from('complaints')
      .select(`*, ${REPORTER_EMBED}`)
      .eq('status', 'RESOLVED')
      .order('resolved_at', { ascending: false, nullsFirst: false })
      .limit(limit),
    'Load recent resolved',
  );
  return (rows as unknown as ComplaintWithReporter[]).map(toPublicComplaint);
}

// ─── Mutations ──────────────────────────────────────────────────────────────

async function insertStatusLogs(rows: StatusLogInsert[]) {
  if (!rows.length) return;
  try {
    await db(supabaseAdmin.from('status_logs').insert(rows), 'Insert status log');
  } catch (err) {
    // History is important but must not fail an already-committed update.
    logger.error('Failed to write status log', { message: (err as Error).message });
  }
}

export async function create(
  user: PublicUser,
  input: CreateComplaintInput,
  file?: Express.Multer.File,
  opts: { existingImageUrl?: string | null } = {},
) {
  // 1) compress + upload the photo first (so the row never points to a missing file).
  //    The chat assistant uploads during the conversation and passes the stored URL instead.
  const uploadedNow = Boolean(file);
  const imageUrl = file ? await uploadComplaintImage(file) : (opts.existingImageUrl ?? null);

  // 2) fall back to server-side reverse geocoding when the browser didn't send an address
  const address = input.address || (await reverseGeocode(input.latitude, input.longitude));

  let complaint: Complaint;
  try {
    complaint = await db(
      supabaseAdmin
        .from('complaints')
        .insert({
          title: input.title,
          description: input.description,
          category: input.category,
          latitude: input.latitude,
          longitude: input.longitude,
          address,
          image_url: imageUrl,
          user_id: user.id,
        })
        .select('*')
        .single(),
      'Create complaint',
    );
  } catch (err) {
    if (imageUrl && uploadedNow) await deleteComplaintImage(imageUrl); // roll back the upload
    throw err;
  }

  // 3) first entry of the public timeline
  await insertStatusLogs([
    { complaint_id: complaint.id, from_status: null, to_status: 'PENDING', note: 'Complaint submitted', changed_by: user.id },
  ]);
  invalidateStats();
  return complaint;
}

/** Owner edit — only while the complaint is still PENDING. */
export async function updateByOwner(
  id: string,
  user: PublicUser,
  input: UpdateComplaintInput,
  file?: Express.Multer.File,
) {
  const current = await getRawById(id);
  if (current.user_id !== user.id) throw ApiError.forbidden('You can only edit your own complaints');
  if (current.status !== 'PENDING') throw ApiError.badRequest('Only pending complaints can be edited');

  const patch: ComplaintUpdate = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.description !== undefined) patch.description = input.description;
  if (input.category !== undefined) patch.category = input.category;
  if (input.latitude !== undefined && input.longitude !== undefined) {
    patch.latitude = input.latitude;
    patch.longitude = input.longitude;
    patch.address = input.address ?? (await reverseGeocode(input.latitude, input.longitude));
  } else if (input.address !== undefined) {
    patch.address = input.address;
  }

  let newImage: string | null = null;
  if (file) {
    newImage = await uploadComplaintImage(file);
    patch.image_url = newImage;
  }
  if (!Object.keys(patch).length) return current;

  let updated: Complaint;
  try {
    updated = await db(supabaseAdmin.from('complaints').update(patch).eq('id', id).select('*').single(), 'Update complaint');
  } catch (err) {
    if (newImage) await deleteComplaintImage(newImage);
    throw err;
  }
  if (newImage && current.image_url) await deleteComplaintImage(current.image_url);
  return updated;
}

/** Delete — owner (while pending) or admin. Also removes the Storage image. */
export async function remove(id: string, user: PublicUser) {
  const current = await getRawById(id);
  const isAdmin = user.role === 'ADMIN';
  if (!isAdmin) {
    if (current.user_id !== user.id) throw ApiError.forbidden('You can only delete your own complaints');
    if (current.status !== 'PENDING') throw ApiError.badRequest('Only pending complaints can be deleted');
  }
  await db(supabaseAdmin.from('complaints').delete().eq('id', id), 'Delete complaint');
  if (current.image_url) await deleteComplaintImage(current.image_url);
  if (isAdmin) {
    await logAdminAction(user.id, 'COMPLAINT_DELETE', 'complaint', id, { title: current.title, status: current.status });
  }
  invalidateStats();
}

/** Admin update: status / priority / note. Writes a status_logs row on status change. */
export async function adminUpdate(id: string, admin: PublicUser, input: AdminUpdateInput) {
  const current = await getRawById(id);
  const patch: ComplaintUpdate = {};
  const changes: Record<string, { from: unknown; to: unknown }> = {};

  if (input.priority && input.priority !== current.priority) {
    patch.priority = input.priority;
    changes.priority = { from: current.priority, to: input.priority };
  }
  if (input.admin_note !== undefined && input.admin_note !== current.admin_note) {
    patch.admin_note = input.admin_note;
    changes.admin_note = { from: current.admin_note, to: input.admin_note };
  }

  const statusChanged = Boolean(input.status && input.status !== current.status);
  if (statusChanged && input.status === 'REJECTED' && !input.rejection_reason && !input.note) {
    throw ApiError.unprocessable('A rejection reason is required', {
      rejection_reason: 'A rejection reason is required',
    });
  }
  if (statusChanged && input.status) {
    patch.status = input.status;
    patch.resolved_at = input.status === 'RESOLVED' ? new Date().toISOString() : null;
    changes.status = { from: current.status, to: input.status };
    // The rejection reason is shown to the citizen as the admin note.
    const noteUntouched =
      input.admin_note === undefined || input.admin_note === null || input.admin_note === current.admin_note;
    if (input.status === 'REJECTED' && input.rejection_reason && noteUntouched) {
      patch.admin_note = input.rejection_reason;
    }
  }

  if (!Object.keys(patch).length) return current;

  const updated = await db(
    supabaseAdmin.from('complaints').update(patch).eq('id', id).select('*').single(),
    'Admin update complaint',
  );

  if (statusChanged && input.status) {
    await insertStatusLogs([
      {
        complaint_id: id,
        from_status: current.status,
        to_status: input.status,
        note: input.status === 'REJECTED' ? (input.rejection_reason ?? input.note ?? null) : (input.note ?? null),
        changed_by: admin.id,
      },
    ]);
  }
  await logAdminAction(admin.id, 'COMPLAINT_UPDATE', 'complaint', id, { title: current.title, changes });
  invalidateStats();
  return updated;
}

/** Bulk status change from the admin table. Returns the number of changed rows. */
export async function bulkUpdateStatus(admin: PublicUser, input: BulkStatusInput) {
  const rows = await db(
    supabaseAdmin.from('complaints').select('id,status').in('id', input.ids),
    'Load complaints for bulk update',
  );
  const toChange = (rows ?? []).filter((r) => r.status !== input.status);
  if (!toChange.length) return { updated: 0 };

  const ids = toChange.map((r) => r.id);
  const patch: ComplaintUpdate = {
    status: input.status,
    resolved_at: input.status === 'RESOLVED' ? new Date().toISOString() : null,
  };
  if (input.status === 'REJECTED' && input.note) patch.admin_note = input.note;

  await db(supabaseAdmin.from('complaints').update(patch).in('id', ids), 'Bulk update complaints');
  await insertStatusLogs(
    toChange.map((r) => ({
      complaint_id: r.id,
      from_status: r.status,
      to_status: input.status,
      note: input.note ?? null,
      changed_by: admin.id,
    })),
  );
  await logAdminAction(admin.id, 'COMPLAINT_BULK_STATUS', 'complaint', null, {
    status: input.status,
    count: ids.length,
    ids,
  });
  invalidateStats();
  return { updated: ids.length };
}

// ─── Statistics ─────────────────────────────────────────────────────────────

const countQuery = () => supabaseAdmin.from('complaints').select('id', { count: 'exact', head: true });

/** Homepage counters. */
export async function publicStats() {
  return cached('public-stats', 30_000, async () => {
    const [total, pending, inProgress, resolved] = await Promise.all([
      dbCount(countQuery(), 'Count complaints'),
      dbCount(countQuery().eq('status', 'PENDING'), 'Count pending'),
      dbCount(countQuery().eq('status', 'IN_PROGRESS'), 'Count in progress'),
      dbCount(countQuery().eq('status', 'RESOLVED'), 'Count resolved'),
    ]);
    return { total, pending, inProgress, resolved };
  });
}

/** Per-user counters for the citizen dashboard. */
export async function userStats(userId: string) {
  const [total, pending, inProgress, resolved, rejected] = await Promise.all([
    dbCount(countQuery().eq('user_id', userId)),
    dbCount(countQuery().eq('user_id', userId).eq('status', 'PENDING')),
    dbCount(countQuery().eq('user_id', userId).eq('status', 'IN_PROGRESS')),
    dbCount(countQuery().eq('user_id', userId).eq('status', 'RESOLVED')),
    dbCount(countQuery().eq('user_id', userId).eq('status', 'REJECTED')),
  ]);
  return { total, pending, inProgress, resolved, rejected };
}

/** Month windows (Dhaka local time) for the last `n` months, oldest first. */
function lastMonths(n: number) {
  const nowDhaka = new Date(Date.now() + DHAKA_OFFSET_MS);
  const y = nowDhaka.getUTCFullYear();
  const m = nowDhaka.getUTCMonth();
  return Array.from({ length: n }, (_, i) => {
    const offset = n - 1 - i;
    const start = new Date(Date.UTC(y, m - offset, 1) - DHAKA_OFFSET_MS);
    const end = new Date(Date.UTC(y, m - offset + 1, 1) - DHAKA_OFFSET_MS);
    const key = new Date(Date.UTC(y, m - offset, 1)).toISOString().slice(0, 7); // YYYY-MM
    return { key, start: start.toISOString(), end: end.toISOString() };
  });
}

/** Activity in the last 30 days vs the 30 days before, for the admin stat-card trend arrows. */
async function trendWindows() {
  const DAY_MS = 86_400_000;
  const now = Date.now();
  const curStart = new Date(now - 30 * DAY_MS).toISOString();
  const prevStart = new Date(now - 60 * DAY_MS).toISOString();
  const created = (from: string, to?: string) => {
    const q = countQuery().gte('created_at', from);
    return to ? q.lt('created_at', to) : q;
  };
  const resolvedIn = (from: string, to?: string) => {
    const q = countQuery().gte('resolved_at', from);
    return to ? q.lt('resolved_at', to) : q;
  };
  const pair = async (current: PromiseLike<number>, previous: PromiseLike<number>) => {
    const [c, p] = await Promise.all([current, previous]);
    return { current: c, previous: p };
  };
  const [total, pending, inProgress, resolved, rejected] = await Promise.all([
    pair(dbCount(created(curStart)), dbCount(created(prevStart, curStart))),
    pair(dbCount(created(curStart).eq('status', 'PENDING')), dbCount(created(prevStart, curStart).eq('status', 'PENDING'))),
    pair(dbCount(created(curStart).eq('status', 'IN_PROGRESS')), dbCount(created(prevStart, curStart).eq('status', 'IN_PROGRESS'))),
    pair(dbCount(resolvedIn(curStart)), dbCount(resolvedIn(prevStart, curStart))),
    pair(dbCount(created(curStart).eq('status', 'REJECTED')), dbCount(created(prevStart, curStart).eq('status', 'REJECTED'))),
  ]);
  return { total, pending, inProgress, resolved, rejected };
}

/** Admin dashboard statistics — all derived from Supabase count queries. */
export async function adminStats() {
  return cached('admin-stats', 15_000, async () => {
    const months = lastMonths(12);
    const [total, byStatus, byCategory, byPriority, reported, resolved, citizens] = await Promise.all([
      dbCount(countQuery(), 'Count complaints'),
      Promise.all(COMPLAINT_STATUSES.map((s) => dbCount(countQuery().eq('status', s)))),
      Promise.all(COMPLAINT_CATEGORIES.map((c) => dbCount(countQuery().eq('category', c)))),
      Promise.all(COMPLAINT_PRIORITIES.map((p) => dbCount(countQuery().eq('priority', p)))),
      Promise.all(months.map((mo) => dbCount(countQuery().gte('created_at', mo.start).lt('created_at', mo.end)))),
      Promise.all(months.map((mo) => dbCount(countQuery().gte('resolved_at', mo.start).lt('resolved_at', mo.end)))),
      dbCount(supabaseAdmin.from('users').select('id', { count: 'exact', head: true }).eq('role', 'CITIZEN')),
    ]);

    const status = Object.fromEntries(COMPLAINT_STATUSES.map((s, i) => [s, byStatus[i] ?? 0])) as Record<ComplaintStatus, number>;
    const trends = await trendWindows();
    return {
      cards: {
        total,
        pending: status.PENDING,
        inProgress: status.IN_PROGRESS,
        resolved: status.RESOLVED,
        rejected: status.REJECTED,
        citizens,
        resolutionRate: total ? Math.round((status.RESOLVED / total) * 100) : 0,
      },
      status,
      category: Object.fromEntries(COMPLAINT_CATEGORIES.map((c, i) => [c, byCategory[i] ?? 0])) as Record<ComplaintCategory, number>,
      priority: Object.fromEntries(COMPLAINT_PRIORITIES.map((p, i) => [p, byPriority[i] ?? 0])) as Record<ComplaintPriority, number>,
      perMonth: months.map((mo, i) => ({ month: mo.key, reported: reported[i] ?? 0, resolved: resolved[i] ?? 0 })),
      trends,
    };
  });
}

// ─── Export ─────────────────────────────────────────────────────────────────

export interface ExportRow extends Record<string, unknown> {
  id: string;
  title: string;
  category: string;
  status: string;
  priority: string;
  address: string | null;
  latitude: number;
  longitude: number;
  reporter_name: string;
  reporter_email: string;
  description: string;
  admin_note: string | null;
  created_at: string;
  resolved_at: string | null;
}

/** Fetch every complaint matching the admin filters (paged, capped at 10k rows). */
export async function exportRows(query: Omit<AdminListQuery, 'page' | 'limit'>): Promise<ExportRow[]> {
  const out: ExportRow[] = [];
  const pageSize = 1000;
  for (let page = 1; page <= 10; page++) {
    let q = supabaseAdmin
      .from('complaints')
      .select('*, reporter:users!complaints_user_id_fkey(name,email)')
      .order(query.sort ?? 'created_at', { ascending: query.order === 'asc' })
      .range((page - 1) * pageSize, page * pageSize - 1);
    if (query.status) q = q.eq('status', query.status);
    if (query.category) q = q.eq('category', query.category);
    if (query.priority) q = q.eq('priority', query.priority);
    if (query.from) q = q.gte('created_at', dayStartIso(query.from));
    if (query.to) q = q.lte('created_at', dayEndIso(query.to));
    if (query.q) {
      const term = sanitizeSearch(query.q);
      if (term) q = q.or(`title.ilike.%${term}%,description.ilike.%${term}%,address.ilike.%${term}%`);
    }
    const rows = (await db(q, 'Export complaints')) as unknown as (Complaint & {
      reporter: { name: string; email: string } | null;
    })[];
    for (const r of rows) {
      out.push({
        id: r.id,
        title: r.title,
        category: r.category,
        status: r.status,
        priority: r.priority,
        address: r.address,
        latitude: r.latitude,
        longitude: r.longitude,
        reporter_name: r.reporter?.name ?? '',
        reporter_email: r.reporter?.email ?? '',
        description: r.description,
        admin_note: r.admin_note,
        created_at: r.created_at,
        resolved_at: r.resolved_at,
      });
    }
    if (rows.length < pageSize) break;
  }
  return out;
}
