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
import { ICONS, renderBrandIcon, renderIcon } from '../utils/icons';

const FLASH_COOKIE = 'flash';
const LANG_COOKIE = 'lang';

interface FlashMessage {
  type: FlashType;
  message: string;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/**
 * Tailwind classes per status / priority — single source of truth for badges
 * (server-rendered partials and client-rendered cards both read these).
 * Palette follows the design system: PENDING amber, IN_PROGRESS blue,
 * RESOLVED green, REJECTED red; priority LOW gray, MEDIUM blue, HIGH red.
 */
export const STATUS_STYLES: Record<string, { badge: string; dot: string; color: string; icon: string; soft: string }> = {
  PENDING: { badge: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', dot: 'bg-amber-500', color: '#f59e0b', icon: 'clock', soft: 'bg-amber-50 text-amber-600 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30' },
  IN_PROGRESS: { badge: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300', dot: 'bg-blue-500', color: '#3b82f6', icon: 'wrench', soft: 'bg-blue-50 text-blue-600 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/30' },
  RESOLVED: { badge: 'bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300', dot: 'bg-green-500', color: '#22c55e', icon: 'circle-check', soft: 'bg-green-50 text-green-600 ring-green-200 dark:bg-green-500/10 dark:text-green-300 dark:ring-green-500/30' },
  REJECTED: { badge: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300', dot: 'bg-red-500', color: '#ef4444', icon: 'circle-x', soft: 'bg-red-50 text-red-600 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30' },
};
export const PRIORITY_STYLES: Record<string, string> = {
  LOW: 'bg-slate-100 text-slate-700 dark:bg-slate-500/20 dark:text-slate-300',
  MEDIUM: 'bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300',
  HIGH: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
};
/** Lucide icon used for each complaint category (see src/utils/icons.ts). */
export const CATEGORY_ICONS: Record<string, string> = {
  POTHOLE: 'construction',
  GARBAGE: 'trash-2',
  WATERLOGGING: 'waves',
  STREETLIGHT: 'lamp',
  SEWAGE: 'droplets',
  OTHER: 'map-pin',
};
/** Accent classes for category icon chips. */
export const CATEGORY_TONES: Record<string, string> = {
  POTHOLE: 'bg-orange-50 text-orange-600 dark:bg-orange-500/10 dark:text-orange-300',
  GARBAGE: 'bg-lime-50 text-lime-700 dark:bg-lime-500/10 dark:text-lime-300',
  WATERLOGGING: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300',
  STREETLIGHT: 'bg-yellow-50 text-yellow-700 dark:bg-yellow-500/10 dark:text-yellow-300',
  SEWAGE: 'bg-teal-50 text-teal-600 dark:bg-teal-500/10 dark:text-teal-300',
  OTHER: 'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300',
};

/** Icons the client scripts render themselves (embedded once per page as JSON). */
const CLIENT_ICON_NAMES = [
  ...new Set([
    ...Object.values(CATEGORY_ICONS),
    ...Object.values(STATUS_STYLES).map((s) => s.icon),
    'map-pin', 'calendar', 'arrow-right', 'pencil', 'x', 'check', 'circle-check', 'circle-alert', 'triangle-alert', 'info', 'image', 'bell', 'inbox',
    'copy', 'trash-2', 'search', 'eye', 'external-link', 'refresh-cw', 'rotate-ccw', 'file-plus', 'navigation', 'locate-fixed', 'user', 'list-checks', 'ban', 'shield-check', 'chevron-left', 'chevron-right',
    // AI assistant cards
    'bot', 'bot-message-square', 'camera', 'sparkles', 'log-in', 'user-plus', 'square-pen', 'file-text', 'map-pinned', 'loader-circle', 'arrow-up-right',
  ]),
];
export const CLIENT_ICONS: Record<string, string> = Object.fromEntries(CLIENT_ICON_NAMES.map((n) => [n, ICONS[n] ?? '']));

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
    `${escapeHtml(t(key, vars))} <span class="font-normal text-xs text-muted" lang="${secondary}">· ${escapeHtml(t2(key, vars))}</span>`;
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
  res.locals.CATEGORY_TONES = CATEGORY_TONES;
  res.locals.CLIENT_ICONS = CLIENT_ICONS;

  // ── Icons (inline SVG, Lucide) ──
  res.locals.icon = renderIcon;
  res.locals.brandIcon = renderBrandIcon;
  /** Category icon by enum value, e.g. catIcon('POTHOLE', 'h-4 w-4'). */
  res.locals.catIcon = (category: string, className = 'h-5 w-5') => renderIcon(CATEGORY_ICONS[category] ?? 'map-pin', className);

  // ── Request context ──
  res.locals.currentPath = req.path;
  res.locals.cspNonce = req.cspNonce;
  res.locals.user = req.user ?? null;
  res.locals.isProd = env.isProd;
  /** AI assistant widget (only when an OpenAI key is configured). */
  res.locals.chatEnabled = env.chatEnabled;
  res.locals.chatMaxMessages = env.CHAT_MAX_MESSAGES_PER_SESSION;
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
