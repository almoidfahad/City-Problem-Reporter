/**
 * Express application setup (no network listening here — see server.ts).
 * Exported separately so it can be reused by tests or serverless adapters.
 */
import crypto from 'node:crypto';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors, { type CorsOptions } from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import expressLayouts from 'express-ejs-layouts';
import helmet from 'helmet';
import morgan from 'morgan';

import { env } from './config/env';
import { supabaseAdmin } from './config/supabase';
import { loadUser } from './middlewares/auth.middleware';
import { csrfProtection } from './middlewares/csrf.middleware';
import { errorHandler, notFound } from './middlewares/errorHandler';
import { syncUserLocal, viewLocals } from './middlewares/locals.middleware';
import { apiLimiter, pageLimiter } from './middlewares/rateLimit';
import adminRoutes from './routes/admin.routes';
import authRoutes from './routes/auth.routes';
import chatRoutes from './routes/chat.routes';
import complaintRoutes from './routes/complaint.routes';
import geocodeRoutes from './routes/geocode.routes';
import publicRoutes from './routes/public.routes';
import { morganStream } from './utils/logger';
import { sendSuccess } from './utils/response';
import { asset, criticalCss } from './utils/assets';

const app = express();

app.set('trust proxy', env.TRUST_PROXY);
app.disable('x-powered-by');

// ── Views: EJS + layouts ──────────────────────────────────────────────────
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
// Static helpers available to every view, including error pages:
// content-hashed asset URLs and the inlined critical CSS (see utils/assets.ts).
app.locals.asset = asset;
app.locals.criticalCss = criticalCss;
app.use(expressLayouts);
app.set('layout', 'layouts/main');
app.set('layout extractScripts', true); // page <script> tags are moved to the end of <body>

// ── Security headers (CSP with per-request nonce) ─────────────────────────
app.use((req: Request, _res: Response, next: NextFunction) => {
  req.cspNonce = crypto.randomBytes(16).toString('base64');
  next();
});

const frameAncestors = env.CSP_FRAME_ANCESTORS.split(/\s+/).filter(Boolean);
app.use(
  helmet({
    // OSM tile servers block requests without a Referer, so send the origin
    // cross-site (helmet's default is no-referrer).
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: [
          "'self'",
          (req) => `'nonce-${(req as Request).cspNonce}'`,
          'https://cdn.tailwindcss.com',
          'https://unpkg.com',
          'https://cdn.jsdelivr.net',
        ],
        // Tailwind's CDN build injects <style> tags at runtime, Leaflet sets inline styles.
        styleSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com', 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https://*.tile.openstreetmap.org',
          'https://tile.openstreetmap.org',
          'https://unpkg.com',
          env.supabaseOrigin,
        ],
        connectSrc: ["'self'"],
        frameAncestors,
        formAction: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        upgradeInsecureRequests: env.isProd ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    frameguard: frameAncestors.length === 1 && frameAncestors[0] === "'self'" ? { action: 'sameorigin' } : false,
    hsts: env.isProd ? undefined : false,
  }),
);

// ── Logging ───────────────────────────────────────────────────────────────
if (!env.isTest) {
  app.use(
    env.isProd
      ? morgan('combined', { stream: morganStream })
      : morgan('dev', { skip: (req) => req.originalUrl.startsWith('/static/') }),
  );
}

// ── CORS (API only). Same-origin is always fine; extra origins via ALLOWED_ORIGIN ──
app.use(
  '/api',
  cors<Request>((req, callback) => {
    const origin = req.header('Origin');
    let allowed = false;
    if (origin) {
      if (env.allowedOrigins.includes(origin.replace(/\/$/, ''))) allowed = true;
      else {
        try {
          allowed = new URL(origin).host === req.get('host');
        } catch {
          allowed = false;
        }
      }
    }
    const options: CorsOptions = {
      origin: allowed,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Auth-Mode'],
      maxAge: 600,
    };
    callback(null, options);
  }),
);

// ── Parsers ───────────────────────────────────────────────────────────────
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser());

// ── Static assets ─────────────────────────────────────────────────────────
app.use(
  '/static',
  express.static(path.join(__dirname, 'public'), { maxAge: env.isProd ? '7d' : 0, etag: true, index: false }),
);

// Local development only: proxy public storage objects from a Supabase
// instance on this machine (see env.supabaseIsLocal), so uploaded images also
// load on phones, other devices and proxied previews.
if (env.supabaseIsLocal) {
  app.use('/storage/v1/object/public', async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    try {
      const upstream = await fetch(`${env.supabaseOrigin}/storage/v1/object/public${req.path}`, { method: req.method });
      res.status(upstream.status);
      for (const header of ['content-type', 'content-length', 'cache-control', 'etag', 'last-modified']) {
        const value = upstream.headers.get(header);
        if (value) res.setHeader(header, value);
      }
      if (req.method === 'HEAD' || !upstream.body) return res.end();
      res.end(Buffer.from(await upstream.arrayBuffer()));
    } catch (err) {
      next(err);
    }
  });
}
app.get('/favicon.ico', (_req, res) => res.redirect(301, '/static/images/favicon.svg'));
app.get('/robots.txt', (_req, res) => res.type('text/plain').send('User-agent: *\nDisallow: /admin\nDisallow: /api\n'));

// ── Health check (load balancers / uptime monitors) ───────────────────────
app.get('/healthz', async (req, res) => {
  let database: 'ok' | 'error' | 'skipped' = 'skipped';
  if (req.query.deep === '1') {
    const { error } = await supabaseAdmin.from('users').select('id', { head: true, count: 'exact' }).limit(1);
    database = error ? 'error' : 'ok';
  }
  return sendSuccess(res, { uptime: Math.round(process.uptime()), database }, 'ok', database === 'error' ? 503 : 200);
});

// ── Rate limiting ─────────────────────────────────────────────────────────
app.use('/api', apiLimiter);

// ── Per-request context: view helpers → CSRF → current user ───────────────
app.use(viewLocals);
app.use(csrfProtection);
app.use(loadUser);
app.use(syncUserLocal);

// ── API routes ────────────────────────────────────────────────────────────
app.use('/api/auth', authRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/geocode', geocodeRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/chat', chatRoutes);

// ── Pages ─────────────────────────────────────────────────────────────────
app.use(pageLimiter, publicRoutes);

// ── 404 + central error handler ───────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

export default app;
