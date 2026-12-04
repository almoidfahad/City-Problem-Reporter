/**
 * Server-rendered page controllers (EJS). JSON endpoints live in the other
 * controllers; these only gather data for templates.
 */
import type { Request, Response } from 'express';
import { z } from 'zod';
import * as adminService from '../services/admin.service';
import * as authService from '../services/auth.service';
import * as complaintService from '../services/complaint.service';
import { ApiError } from '../utils/ApiError';
import { clearAuthCookies } from '../utils/cookies';
import { safeRedirect } from '../utils/http';
import { REFRESH_COOKIE } from '../utils/jwt';
import { logger } from '../utils/logger';
import { isLang } from '../i18n';
import { LANG_COOKIE } from '../middlewares/locals.middleware';
import { env } from '../config/env';
import {
  adminListQuerySchema,
  adminUsersQuerySchema,
  logsQuerySchema,
} from '../validators/complaint.validator';

const uuid = z.uuid();

/** Parse query params leniently — invalid values fall back to defaults instead of erroring. */
function lenient<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const parsed = schema.safeParse(input);
  return parsed.success ? parsed.data : schema.parse({});
}

// ─── Public pages ───────────────────────────────────────────────────────────

export async function home(_req: Request, res: Response) {
  let stats = { total: 0, pending: 0, inProgress: 0, resolved: 0 };
  let recent: Awaited<ReturnType<typeof complaintService.recentResolved>> = [];
  let dbError = false;
  try {
    [stats, recent] = await Promise.all([complaintService.publicStats(), complaintService.recentResolved(6)]);
  } catch (err) {
    // Keep the landing page up even if the database is unreachable.
    dbError = true;
    logger.error('Home page data failed', { message: (err as Error).message });
  }
  res.render('public/home', { title: 'page.home', stats, recent, dbError });
}

export function mapPage(_req: Request, res: Response) {
  res.render('public/map', { title: 'page.map' });
}

export function listPage(_req: Request, res: Response) {
  res.render('complaints/list', { title: 'page.complaints' });
}

export async function detailPage(req: Request, res: Response) {
  const id = String(req.params.id);
  if (!uuid.safeParse(id).success) throw ApiError.notFound('Complaint not found');
  const detail = await complaintService.getDetail(id);
  const isOwner = Boolean(req.user && req.user.id === detail.user_id);
  const isAdmin = req.user?.role === 'ADMIN';
  const complaint = isOwner || isAdmin ? detail : await complaintService.getPublicDetail(id);
  res.render('complaints/detail', {
    title: 'page.detail',
    complaint,
    isOwner,
    isAdmin,
    justCreated: req.query.created === '1',
  });
}

export async function trackPage(req: Request, res: Response) {
  const raw = typeof req.query.id === 'string' ? req.query.id.trim() : '';
  let complaint = null;
  let error: string | null = null;
  if (raw) {
    if (!uuid.safeParse(raw).success) {
      error = 'track.invalid';
    } else {
      try {
        complaint = await complaintService.getPublicDetail(raw);
      } catch (err) {
        if (err instanceof ApiError && err.statusCode === 404) error = 'track.notFound';
        else throw err;
      }
    }
  }
  res.render('public/track', { title: 'page.track', searchId: raw, complaint, error });
}

export function loginPage(req: Request, res: Response) {
  res.render('auth/login', {
    title: 'page.login',
    next: safeRedirect(req.query.next, ''),
    demoAdmin: env.isProd ? null : { email: env.SEED_ADMIN_EMAIL, password: env.SEED_ADMIN_PASSWORD },
  });
}

export function registerPage(req: Request, res: Response) {
  res.render('auth/register', { title: 'page.register', next: safeRedirect(req.query.next, '') });
}

/** GET /lang/:code — switch UI language and go back. */
export function setLanguage(req: Request, res: Response) {
  const code = String(req.params.code);
  if (isLang(code)) {
    res.cookie(LANG_COOKIE, code, { maxAge: 365 * 86_400_000, sameSite: 'lax', secure: env.isProd, path: '/' });
  }
  let back = '/';
  const referer = req.get('referer');
  if (referer) {
    try {
      const url = new URL(referer);
      if (url.host === req.get('host')) back = safeRedirect(url.pathname + url.search, '/');
    } catch {
      /* ignore */
    }
  }
  res.redirect(back);
}

/** POST /logout — plain-form logout (works without JavaScript). */
export async function logout(req: Request, res: Response) {
  try {
    await authService.logout(req.cookies?.[REFRESH_COOKIE]);
  } catch (err) {
    logger.warn('Logout revoke failed', { message: (err as Error).message });
  }
  clearAuthCookies(res);
  res.flash('success', 'flash.loggedOut');
  res.redirect('/');
}

// ─── Citizen pages ──────────────────────────────────────────────────────────

export async function dashboard(req: Request, res: Response) {
  if (req.user!.role === 'ADMIN') return res.redirect('/admin');
  const [stats, recent] = await Promise.all([
    complaintService.userStats(req.user!.id),
    complaintService.listForUser(req.user!.id, { page: 1, limit: 5, sort: 'newest' }),
  ]);
  return res.render('citizen/dashboard', { title: 'page.dashboard', layout: 'layouts/dashboard', stats, recent: recent.items });
}

export function newComplaint(_req: Request, res: Response) {
  res.render('complaints/create', { title: 'page.newComplaint', layout: 'layouts/dashboard', complaint: null });
}

export async function editComplaint(req: Request, res: Response) {
  const id = String(req.params.id);
  if (!uuid.safeParse(id).success) throw ApiError.notFound('Complaint not found');
  const complaint = await complaintService.getRawById(id);
  if (complaint.user_id !== req.user!.id) throw ApiError.forbidden('You can only edit your own complaints');
  if (complaint.status !== 'PENDING') {
    res.flash('warning', 'flash.notEditable');
    return res.redirect(`/complaint/${id}`);
  }
  return res.render('complaints/create', { title: 'page.editComplaint', layout: 'layouts/dashboard', complaint });
}

export function myComplaints(_req: Request, res: Response) {
  res.render('complaints/my-complaints', { title: 'page.myComplaints', layout: 'layouts/dashboard' });
}

export function profile(_req: Request, res: Response) {
  res.render('citizen/profile', { title: 'page.profile', layout: 'layouts/dashboard' });
}

// ─── Admin pages ────────────────────────────────────────────────────────────

export async function adminDashboard(_req: Request, res: Response) {
  const [stats, recent] = await Promise.all([
    complaintService.adminStats(),
    complaintService.listAdmin(adminListQuerySchema.parse({ limit: 6 })),
  ]);
  res.render('admin/dashboard', { title: 'page.adminDashboard', layout: 'layouts/dashboard', stats, recent: recent.items });
}

export async function adminManage(req: Request, res: Response) {
  const filters = lenient(adminListQuerySchema, req.query);
  const result = await complaintService.listAdmin(filters);
  res.render('admin/manage', {
    title: 'page.manage',
    layout: 'layouts/dashboard',
    filters,
    items: result.items,
    pagination: result.pagination,
  });
}

export async function adminComplaint(req: Request, res: Response) {
  const id = String(req.params.id);
  if (!uuid.safeParse(id).success) throw ApiError.notFound('Complaint not found');
  const complaint = await complaintService.getDetail(id);
  res.render('admin/complaint', { title: 'page.adminComplaint', layout: 'layouts/dashboard', complaint });
}

export async function adminUsers(req: Request, res: Response) {
  const filters = lenient(adminUsersQuerySchema, req.query);
  const result = await adminService.listUsers(filters);
  res.render('admin/users', {
    title: 'page.users',
    layout: 'layouts/dashboard',
    filters,
    items: result.items,
    pagination: result.pagination,
  });
}

export async function adminLogs(req: Request, res: Response) {
  const { page, limit } = lenient(logsQuerySchema, req.query);
  const result = await adminService.listLogs(page, limit);
  res.render('admin/logs', { title: 'page.logs', layout: 'layouts/dashboard', items: result.items, pagination: result.pagination });
}
