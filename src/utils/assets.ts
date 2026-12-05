/**
 * Static asset helpers for the views.
 *
 *  • asset('css/app.css') → '/static/css/app.css?v=3f9a1c2b' — a content hash
 *    in the query string, so browsers never keep a stale stylesheet or script
 *    after a deploy (static files are cached for 7 days in production).
 *  • criticalCss() → the minified contents of public/css/critical.css, inlined
 *    into <head> so colours, [hidden] and the closed drawers work even when
 *    app.css is slow or fails to load.
 *
 * Production caches results for the life of the process. Development
 * re-checks file mtimes, so edits show up without a restart.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env';
import { logger } from './logger';

const PUBLIC_DIR = path.join(__dirname, '..', 'public');

interface CacheEntry {
  mtimeMs: number;
  value: string;
}
const versionCache = new Map<string, CacheEntry>();
let criticalCache: CacheEntry | null = null;

/** Resolve a path inside public/ and refuse anything that escapes it. */
function resolvePublic(relPath: string): string | null {
  const full = path.resolve(PUBLIC_DIR, relPath.replace(/^\/+/, ''));
  return full.startsWith(PUBLIC_DIR + path.sep) ? full : null;
}

function mtimeOf(file: string): number | null {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return null;
  }
}

/** Versioned URL for a file in src/public, e.g. asset('js/app.js'). */
export function asset(relPath: string): string {
  const clean = relPath.replace(/^\/+/, '');
  const url = `/static/${clean}`;
  const cached = versionCache.get(clean);
  if (cached && env.isProd) return cached.value;

  const file = resolvePublic(clean);
  const mtimeMs = file ? mtimeOf(file) : null;
  if (!file || mtimeMs === null) {
    logger.warn('asset() could not find file', { path: clean });
    return url;
  }
  if (cached && cached.mtimeMs === mtimeMs) return cached.value;

  const hash = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 10);
  const value = `${url}?v=${hash}`;
  versionCache.set(clean, { mtimeMs, value });
  return value;
}

/** Strip comments and collapse whitespace; enough for a few KB of hand-written CSS. */
function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    // Spaces before ':' are kept: in selectors (".a :focus") they are meaningful.
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;}/g, '}')
    .trim();
}

/** Minified critical.css for inlining in <head> ('' if the file is missing). */
export function criticalCss(): string {
  if (criticalCache && env.isProd) return criticalCache.value;
  const file = path.join(PUBLIC_DIR, 'css', 'critical.css');
  const mtimeMs = mtimeOf(file);
  if (mtimeMs === null) {
    logger.error('critical.css is missing; pages will depend on app.css for colours and drawers');
    return '';
  }
  if (criticalCache && criticalCache.mtimeMs === mtimeMs) return criticalCache.value;
  // "</" can never appear in our CSS, but guard against closing the <style> tag anyway.
  const value = minifyCss(fs.readFileSync(file, 'utf8')).replace(/<\//g, '<\\/');
  criticalCache = { mtimeMs, value };
  return value;
}
