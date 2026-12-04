/**
 * View helpers available in every EJS template:
 * language + translation helpers, date/number formatting, flash messages,
 * current path, safe JSON embedding and enum metadata.
 */
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { DEFAULT_LANG, clientDictionary, isLang, otherLang, translate, type Lang } from '../i18n';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
} from '../types/supabase.types';

const FLASH_COOKIE = 'flash';
const LANG_COOKIE = 'lang';

interface FlashMessage {
  type: FlashType;
  message: string;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** Tailwind classes per status / priority — single source of truth for badges. */
export const STATUS_STYLES: Record<string, { badge: string; dot: string; color: string }> = {
  PENDING: { badge: 'bg-amber-100 text-amber-900 dark:bg-amber-500/15 dark:text-amber-300', dot: 'bg-amber-500', color: '#f59e0b' },
  IN_PROGRESS: { badge: 'bg-blue-100 text-blue-900 dark:bg-blue-500/15 dark:text-blue-300', dot: 'bg-blue-600', color: '#2563eb' },
  RESOLVED: { badge: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-300', dot: 'bg-emerald-500', color: '#10b981' },
  REJECTED: { badge: 'bg-red-100 text-red-900 dark:bg-red-500/15 dark:text-red-300', dot: 'bg-red-500', color: '#ef4444' },
};
export const PRIORITY_STYLES: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-800 dark:bg-slate-500/20 dark:text-slate-200',
  MEDIUM: 'bg-orange-100 text-orange-900 dark:bg-orange-500/15 dark:text-orange-300',
  HIGH: 'bg-red-100 text-red-900 dark:bg-red-500/15 dark:text-red-300',
};
export const CATEGORY_ICONS: Record<string, string> = {
  POTHOLE: '🕳️',
  GARBAGE: '🗑️',
  WATERLOGGING: '🌊',
  STREETLIGHT: '💡',
  SEWAGE: '🚰',
  OTHER: '📌',
};

export function viewLocals(req: Request, res: Response, next: NextFunction) {
  // ── Language ──
  const cookieLang = req.cookies?.[LANG_COOKIE];
  const lang: Lang = isLang(cookieLang) ? cookieLang : DEFAULT_LANG;
  const secondary = otherLang(lang);
  const t = (key: string, vars?: Record<string, string | number>) => translate(lang, key, vars);
  const t2 = (key: string, vars?: Record<string, string | number>) => translate(secondary, key, vars);

  res.locals.lang = lang;
  res.locals.otherLang = secondary;
  res.locals.t = t;
  res.locals.t2 = t2;
  /** Bilingual label: primary text + smaller secondary language text (returns HTML). */
  res.locals.bi = (key: string, vars?: Record<string, string | number>) =>
    `${escapeHtml(t(key, vars))} <span class="font-normal text-xs text-slate-500 dark:text-slate-400" lang="${secondary}">· ${escapeHtml(t2(key, vars))}</span>`;
  res.locals.clientI18n = clientDictionary(lang);

  // ── Formatting ──
  const locale = lang === 'bn' ? 'bn-BD' : 'en-GB';
  res.locals.locale = locale;
  res.locals.fmtDate = (value: string | Date | null | undefined, withTime = false) => {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString(locale, {
      timeZone: 'Asia/Dhaka',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    });
  };
  res.locals.fmtNum = (n: number | null | undefined) => Number(n ?? 0).toLocaleString(locale);
  res.locals.timeAgo = (value: string | Date) => {
    const diff = (Date.now() - new Date(value).getTime()) / 1000;
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
    const steps: [number, Intl.RelativeTimeFormatUnit][] = [
      [60, 'second'], [3600, 'minute'], [86400, 'hour'], [2592000, 'day'], [31536000, 'month'],
    ];
    for (let i = 0; i < steps.length; i++) {
      const [limit, unit] = steps[i] as [number, Intl.RelativeTimeFormatUnit];
      if (diff < limit) {
        const divisor = i === 0 ? 1 : (steps[i - 1] as [number, string])[0];
        return rtf.format(-Math.floor(diff / divisor), unit);
      }
    }
    return rtf.format(-Math.floor(diff / 31536000), 'year');
  };
  /** Embed data in <script type="application/json"> safely (no </script> breakouts). */
  res.locals.json = (data: unknown) =>
    JSON.stringify(data ?? null)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');

  // ── Enums & styles ──
  res.locals.CATEGORIES = COMPLAINT_CATEGORIES;
  res.locals.STATUSES = COMPLAINT_STATUSES;
  res.locals.PRIORITIES = COMPLAINT_PRIORITIES;
  res.locals.STATUS_STYLES = STATUS_STYLES;
  res.locals.PRIORITY_STYLES = PRIORITY_STYLES;
  res.locals.CATEGORY_ICONS = CATEGORY_ICONS;

  // ── Request context ──
  res.locals.currentPath = req.path;
  res.locals.cspNonce = req.cspNonce;
  res.locals.user = req.user ?? null;
  res.locals.isProd = env.isProd;
  res.locals.year = new Date().getFullYear();
  res.locals.query = req.query;
  /** Build a URL for the current path, merging the current query string with overrides. */
  res.locals.withQuery = (overrides: Record<string, string | number | undefined | null> = {}) => {
    const params = new URLSearchParams();
    const merged: Record<string, unknown> = { ...(req.query as Record<string, unknown>), ...overrides };
    for (const [key, value] of Object.entries(merged)) {
      if (value === undefined || value === null || value === '' || Array.isArray(value) || typeof value === 'object') continue;
      params.set(key, String(value));
    }
    const qs = params.toString();
    return qs ? `${req.path}?${qs}` : req.path;
  };

  // ── Flash messages (cookie based, survive exactly one redirect) ──
  let flashes: FlashMessage[] = [];
  const rawFlash = req.cookies?.[FLASH_COOKIE];
  if (rawFlash) {
    try {
      const parsed = JSON.parse(rawFlash) as FlashMessage[];
      if (Array.isArray(parsed)) flashes = parsed.slice(0, 5);
    } catch {
      /* ignore malformed cookie */
    }
    res.clearCookie(FLASH_COOKIE, { path: '/' });
  }
  res.locals.flashes = flashes.map((f) => ({ type: f.type, message: f.message.startsWith('flash.') ? t(f.message) : f.message }));

  const pending: FlashMessage[] = [];
  res.flash = (type, message) => {
    pending.push({ type, message: String(message).slice(0, 300) });
    res.cookie(FLASH_COOKIE, JSON.stringify(pending), {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.isProd,
      path: '/',
      maxAge: 60_000,
    });
  };

  next();
}

/** Keep `res.locals.user` in sync after loadUser has run. */
export function syncUserLocal(req: Request, res: Response, next: NextFunction) {
  res.locals.user = req.user ?? null;
  next();
}

export { LANG_COOKIE };
