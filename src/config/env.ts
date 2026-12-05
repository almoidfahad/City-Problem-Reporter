/**
 * Centralised, validated environment configuration.
 * The process exits early with a readable message if anything is missing,
 * so misconfiguration never surfaces as a confusing runtime error later.
 * On Vercel (serverless) it throws an EnvConfigError instead, so api/index.js
 * can show which variables are missing rather than a blank 500 page.
 */
import 'dotenv/config';
import crypto from 'node:crypto';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_URL: z.string().url().default('http://localhost:3000'),
  ALLOWED_ORIGIN: z.string().default(''),
  TRUST_PROXY: z.coerce.number().int().min(0).default(1),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'verbose', 'debug']).default('info'),

  SUPABASE_URL: z.string().url({ message: 'SUPABASE_URL must be a valid URL' }),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20, 'SUPABASE_SERVICE_ROLE_KEY is required (server-only secret)'),
  SUPABASE_ANON_KEY: z.string().optional().default(''),

  UPLOAD_BUCKET: z.string().min(1).default('complaints'),
  AVATAR_BUCKET: z.string().min(1).default('avatars'),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().positive().default(7),
  CSRF_SECRET: z.string().optional().default(''),

  CSP_FRAME_ANCESTORS: z.string().default("'self'"),

  NOMINATIM_URL: z.string().url().default('https://nominatim.openstreetmap.org'),
  NOMINATIM_USER_AGENT: z.string().default('CityProblemReporter/1.0'),

  // AI complaint assistant (optional — the chat widget is hidden when no key is set)
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_MODEL: z.string().min(1).default('gpt-4o-mini'),
  /** Optional: OpenAI-compatible proxy / gateway base URL (e.g. https://my-gateway/v1). */
  OPENAI_BASE_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
  // Free alternative: Google Gemini through its OpenAI-compatible endpoint.
  // Used when GEMINI_API_KEY is set and OPENAI_API_KEY is not.
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().min(1).default('gemini-4-hydrogen'),
  CHAT_MAX_MESSAGES_PER_SESSION: z.coerce.number().int().min(1).max(200).default(20),
  CHAT_MAX_MESSAGES_PER_HOUR: z.coerce.number().int().min(1).max(1000).default(50),

  SEED_ADMIN_EMAIL: z.string().email().default('admin@city.com'),
  SEED_ADMIN_PASSWORD: z.string().min(8).default('Admin@1234'),
});

/** A configuration problem: variable name + human-readable reason (never the value). */
export interface EnvIssue {
  variable: string;
  message: string;
}

/** Thrown instead of exiting when running on Vercel; carries the issue list. */
export class EnvConfigError extends Error {
  readonly issues: EnvIssue[];
  constructor(issues: EnvIssue[]) {
    super(`Invalid environment configuration: ${issues.map((i) => i.variable).join(', ')}`);
    this.name = 'EnvConfigError';
    this.issues = issues;
  }
}

/** Log the problems, then exit (long-running server) or throw (serverless). */
function failConfig(issues: EnvIssue[]): never {
  console.error('\n❌ Invalid environment configuration:');
  for (const issue of issues) console.error(`   • ${issue.variable}: ${issue.message}`);
  console.error('\nCopy .env.example to .env and fill in the values (see docs/setup.md).\n');
  if (process.env.VERCEL) throw new EnvConfigError(issues);
  process.exit(1);
}

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  failConfig(
    parsed.error.issues.map((issue) => {
      const variable = issue.path.join('.');
      const isUnset = process.env[variable] === undefined || process.env[variable] === '';
      return { variable, message: isUnset ? 'Not set' : issue.message };
    }),
  );
}

const raw = parsed.data;

if (raw.JWT_SECRET === raw.JWT_REFRESH_SECRET) {
  failConfig([{ variable: 'JWT_REFRESH_SECRET', message: 'JWT_SECRET and JWT_REFRESH_SECRET must be different values' }]);
}

/** Gemini's OpenAI-compatible endpoint (https://ai.google.dev/gemini-api/docs/openai). */
const GEMINI_OPENAI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/';

const openaiKey = raw.OPENAI_API_KEY.trim();
const aiProvider: 'openai' | 'gemini' | null =
  openaiKey.length > 0 && openaiKey !== 'sk-...' ? 'openai' : raw.GEMINI_API_KEY.trim().length > 0 ? 'gemini' : null;

export const env = {
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  /** CSRF signing secret — falls back to a key derived from JWT_SECRET. */
  csrfSecret:
    raw.CSRF_SECRET ||
    crypto.createHmac('sha256', raw.JWT_SECRET).update('csrf-secret-derivation').digest('hex'),
  /** Whitelisted CORS origins (APP_URL is always allowed). */
  allowedOrigins: Array.from(
    new Set(
      [raw.APP_URL, ...raw.ALLOWED_ORIGIN.split(',')]
        .map((o) => o.trim().replace(/\/$/, ''))
        .filter(Boolean),
    ),
  ),
  /** The AI assistant is only offered when an OpenAI key is configured. */
  chatEnabled: aiProvider !== null,
  /** Which AI backend powers the assistant (OpenAI wins when both keys are set). */
  aiProvider,
  /** Model, key and base URL for the selected provider (server-side only). */
  aiModel: aiProvider === 'gemini' ? raw.GEMINI_MODEL : raw.OPENAI_MODEL,
  aiApiKey: aiProvider === 'gemini' ? raw.GEMINI_API_KEY.trim() : raw.OPENAI_API_KEY.trim(),
  aiBaseUrl: aiProvider === 'gemini' ? GEMINI_OPENAI_BASE_URL : raw.OPENAI_BASE_URL,
  /** Origin of the Supabase project (needed for the CSP img-src directive). */
  supabaseOrigin: new URL(raw.SUPABASE_URL).origin,
  /**
   * True when developing against a Supabase instance on this machine
   * (e.g. Supabase Lite on 127.0.0.1). Its public storage URLs are not
   * reachable from other devices or proxied previews, so uploaded images are
   * then served through this app instead (see app.ts). Never true in production.
   */
  supabaseIsLocal:
    raw.NODE_ENV !== 'production' &&
    ['127.0.0.1', 'localhost', '[::1]', '0.0.0.0'].includes(new URL(raw.SUPABASE_URL).hostname),
};

export type Env = typeof env;
