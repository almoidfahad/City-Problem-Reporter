/**
 * Vercel serverless entry point.
 *
 * `npm run build:vercel` compiles the TypeScript app into `dist/` first; this
 * file simply hands every request to the compiled Express app. Static assets
 * under /static are served by Vercel's CDN (see vercel.json), so they never
 * reach this function.
 *
 * If the environment variables are missing or invalid, src/config/env.ts
 * throws an EnvConfigError (instead of exiting) on Vercel. We then answer every
 * request with a page that names the problem variables — never their values —
 * so a misconfigured deployment is easy to fix instead of a blank 500 error.
 */
'use strict';

let app;
let configIssues = null;

try {
  app = require('../dist/app').default;
} catch (err) {
  console.error('App failed to start:', err);
  configIssues =
    err && err.name === 'EnvConfigError' && Array.isArray(err.issues)
      ? err.issues
      : // Any other startup failure: show its type and message (no stack, no env values).
        [{ variable: (err && err.name) || 'Error', message: String((err && err.message) || err).slice(0, 300) }];
}

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Variables this app reads; used to spot near-miss names (case / spaces). */
const APP_VARS = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'JWT_SECRET', 'JWT_REFRESH_SECRET', 'CSRF_SECRET', 'APP_URL', 'TRUST_PROXY'];

/**
 * Deployment facts that explain why variables may be missing — names and
 * system metadata only, never any variable value.
 */
function deploymentDiagnostics() {
  const keys = Object.keys(process.env);
  const normalise = (k) => k.trim().toUpperCase();
  const nearMiss = keys.filter((k) => APP_VARS.includes(normalise(k)) && !APP_VARS.includes(k));
  const related = keys.filter((k) => /SUPABASE|JWT|CSRF|APP_URL|TRUST_PROXY/i.test(k));
  return {
    vercelEnv: process.env.VERCEL_ENV || 'unknown',
    commit: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || 'unknown',
    branch: process.env.VERCEL_GIT_COMMIT_REF || 'unknown',
    nearMiss,
    related,
  };
}

function configErrorPage(issues) {
  const rows = issues
    .map((i) => `<li><code>${escapeHtml(i.variable)}</code> — ${escapeHtml(i.message)}</li>`)
    .join('');
  const d = deploymentDiagnostics();
  const list = (names) => (names.length ? names.map((n) => `<code>${escapeHtml(JSON.stringify(n))}</code>`).join(' ') : '—');
  const envLabel = d.vercelEnv === 'production' ? 'Production' : d.vercelEnv === 'preview' ? 'Preview' : d.vercelEnv;
  const nearMissNote = d.nearMiss.length
    ? `<li><b>নামে ভুল আছে:</b> ${list(d.nearMiss)} — নামে ফাঁকা জায়গা বা ছোট হাতের অক্ষর আছে। ঠিক এই নাম দিন: ${APP_VARS.map((v) => `<code>${v}</code>`).join(' ')}</li>`
    : '';
  return `<!doctype html>
<html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Configuration required · City Problem Reporter</title>
<style>
  body{margin:0;font-family:system-ui,-apple-system,"Segoe UI","Noto Sans Bengali",sans-serif;background:#f8fafc;color:#0f172a;line-height:1.6}
  main{max-width:680px;margin:48px auto;padding:28px;background:#fff;border:1px solid #e2e8f0;border-radius:16px}
  h1{font-size:1.35rem;margin:0 0 4px;color:#b91c1c} h2{font-size:1rem;margin:22px 0 6px}
  code{background:#eef2ff;color:#3730a3;padding:1px 6px;border-radius:5px}
  li{margin:6px 0} ol{padding-left:20px} .muted{color:#64748b;font-size:.9rem}
</style></head><body><main>
<h1>⚙️ সার্ভারের সেটিং অসম্পূর্ণ</h1>
<p class="muted">Server configuration is incomplete — the app cannot start.</p>
<h2>যে environment variable-গুলো নেই বা ভুল · Missing or invalid</h2>
<ul>${rows}</ul>
<h2>এই deployment-এর তথ্য · This deployment</h2>
<ul>
  <li>Environment: <b>${escapeHtml(envLabel)}</b> · Branch: <code>${escapeHtml(d.branch)}</code> · Commit: <code>${escapeHtml(d.commit)}</code></li>
  <li>এই deployment-এ পাওয়া সম্পর্কিত variable-এর নাম · Related names found: ${list(d.related)}</li>
  ${nearMissNote}
</ul>
<h2>কীভাবে ঠিক করবেন · How to fix</h2>
<ol>
  <li>Vercel → এই প্রজেক্ট → <b>Settings → Environment Variables</b>-এ উপরের variable-গুলো যোগ করুন। প্রতিটির <b>Environments</b>-এ <b>${escapeHtml(envLabel)}</b> টিক থাকতে হবে (নিরাপদ: Production, Preview, Development তিনটিই)।</li>
  <li>Variable যোগ বা বদলানোর পর <b>অবশ্যই নতুন deploy</b> লাগবে: <b>Deployments</b> → সবার উপরের deployment → <b>⋯ → Redeploy</b>। পুরোনো deployment নতুন variable পায় না।</li>
  <li>Redeploy শেষ হলে এই পেজ refresh করুন। উপরের Commit/Environment বদলালে বুঝবেন নতুন deployment দেখছেন।</li>
</ol>
<p class="muted">Details: docs/setup.md (section “Deploy to Vercel”). Values are never shown on this page.</p>
</main></body></html>`;
}

module.exports = configIssues
  ? (req, res) => {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.end(configErrorPage(configIssues));
    }
  : app;
