# Setup guide

This guide takes you from an empty Supabase account to a running City Problem
Reporter, then covers deployment and common problems.

**Requirements:** Node.js **20+** (tested on 22) and npm 10+. You also need a
free [Supabase](https://supabase.com) account.

---

## 1. Create a Supabase project

1. Go to <https://supabase.com/dashboard> → **New project**.
2. Pick a name, a strong database password and a region close to your users
   (for Bangladesh, **Singapore** / `ap-southeast-1` is the closest).
3. Wait for the project to finish provisioning (about 2 minutes).

## 2. Create the database schema

1. In the project, open **SQL Editor** → **New query**.
2. Paste the whole of [`supabase/schema.sql`](../supabase/schema.sql) and click **Run**.

The script is idempotent, so you can run it again safely. It creates:

| Object | Purpose |
|---|---|
| enums `user_role`, `complaint_category`, `complaint_status`, `complaint_priority` | Allowed values |
| `users` | Accounts (bcrypt password hash, role, ban flag, avatar) |
| `complaints` | Reports (location, photo URL, status, priority, admin note, `resolved_at`) |
| `status_logs` | Status timeline for each complaint |
| `refresh_tokens` | Hashed, rotating refresh sessions |
| `admin_logs` | Audit trail of admin actions |
| indexes + `set_updated_at` trigger | Performance, automatic `updated_at` |

**RLS is intentionally disabled.** Only this server talks to the database, using
the service-role key, and the script revokes table access from the `anon` and
`authenticated` roles. Authorisation happens in Express middleware.

## 3. Create the storage buckets

> **Create bucket 'complaints' via Supabase dashboard → Storage, set to PUBLIC read.**

1. Open **Storage** → **New bucket**.
2. Name: `complaints`. Turn **Public bucket** on. Optionally set the file size
   limit to 5 MB and the allowed MIME types to `image/webp, image/jpeg, image/png`.
3. Repeat for a bucket named **`avatars`** (public, 2 MB).

The schema script and the server's startup check (`ensureBuckets()`) also try to
create both buckets, so they may already exist. Make sure they are marked
**Public**, because complaint photos and avatars are shown with their public URLs.
Uploads always go through the server, so no storage policies are needed.

## 4. Get your API keys

Open **Project Settings → API** (or **API Keys**):

| Dashboard value | `.env` variable |
|---|---|
| Project URL | `SUPABASE_URL` |
| `service_role` key (legacy JWT) **or** a secret key `sb_secret_…` | `SUPABASE_SERVICE_ROLE_KEY` |

> ⚠️ The service-role/secret key bypasses all database security. Keep it on the
> server: never put it in browser code, a public repo or a `NEXT_PUBLIC_`-style
> variable. This app only reads it in `src/config/supabase.ts`.

## 5. Configure the app

```bash
npm install
cp .env.example .env
```

Edit `.env`:

```dotenv
SUPABASE_URL=https://abcdefghijkl.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...        # or sb_secret_...
JWT_SECRET=<64+ random chars>
JWT_REFRESH_SECRET=<a different 64+ random chars>
APP_URL=http://localhost:3000
```

Generate strong secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Every variable is documented in [`.env.example`](../.env.example). The server
refuses to start, with a clear message, if a required value is missing, too short,
or if both JWT secrets are the same.

## 6. Seed and run

```bash
npm run seed      # creates the admin, demo citizens and 10 sample complaints
npm run dev       # http://localhost:3000
```

| Role | Email | Password |
|---|---|---|
| Admin | `admin@city.com` | `Admin@1234` |
| Citizen | `citizen@city.com` | `Citizen@1234` |

- To use a different admin, set `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` in
  `.env` **before** seeding.
- Re-running the seed never duplicates data. `npm run seed -- --reset` resets the
  seeded passwords and recreates the sample complaints.

### Smoke test checklist

1. `/`: stats counters show 10 complaints and resolved cards appear.
2. `/map`: markers in Dhaka, coloured by status.
3. Log in as the citizen → **Report issue** → add a photo, click **Use my
   location** (or click the map) → submit. You land on the detail page with a
   tracking ID.
4. Log in as the admin → `/admin/complaints` → open the new complaint → set it to
   **In progress**. The citizen's timeline updates.
5. `/admin/logs` lists your actions. **Export CSV** downloads a spreadsheet.

---

## 7. Production deployment

```bash
npm ci
npm run build          # → dist/ (JS + views + static assets)
NODE_ENV=production npm start
```

Checklist:

- `NODE_ENV=production`: enables secure cookies, JSON logs (winston) and hides the
  demo credentials on the login page.
- `APP_URL=https://your-domain` and, if another front-end calls the API,
  `ALLOWED_ORIGIN=https://other-origin` (comma-separated).
- `TRUST_PROXY=1` behind one proxy (Render, Railway, Fly, Nginx, Cloudflare).
  This keeps rate limiting and secure cookies correct.
- Serve the app over **HTTPS**, because auth cookies are `Secure` in production.
- **AI assistant (optional):** set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`),
  or, for a free option, `GEMINI_API_KEY` from <https://aistudio.google.com/apikey>
  (model `GEMINI_MODEL`, default `gemini-4-hydrogen`). On Google's free tier, prompts
  may be used to improve Google products, and per-day request limits apply.
  The `chat_sessions` / `chat_messages` tables are part of `supabase/schema.sql`. If
  your database was created before the assistant existed, run the schema again; it is
  idempotent. Replies are streamed over SSE, so proxies must not buffer
  `text/event-stream`. The app sends `X-Accel-Buffering: no` for Nginx. On Vercel
  the function `maxDuration` is 60 s.
- Change the admin password after the first login (**Profile → Security**).
- Set `NOMINATIM_USER_AGENT` to something that identifies your deployment, with a
  contact email, as required by the
  [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/).
  For heavy traffic, point `NOMINATIM_URL` at your own instance or a commercial
  provider.

### Hosting notes

- **Render / Railway / Fly.io / a VPS:** run `npm run build` as the build command
  and `npm start` as the start command. The server listens on `0.0.0.0:$PORT` and
  shuts down gracefully on `SIGTERM`.
- **Health checks:** `GET /healthz` (process) or `GET /healthz?deep=1`, which also
  pings the database.
- **Docker:** a minimal image is `node:22-slim` → `npm ci && npm run build` →
  `CMD ["node", "dist/server.js"]`. `sharp` ships prebuilt binaries for
  linux-x64/arm64.
- **Vercel (ready to go):** the repo includes `vercel.json` and `api/index.js`.
  On vercel.com choose **Add New → Project**, import the GitHub repo (framework
  preset **Other**; the settings come from `vercel.json`), paste the environment
  variables, then deploy. `npm run build:vercel` compiles the app into `dist/`, the
  whole Express app runs as a single serverless function, and `/static/*` is served
  from Vercel's CDN. Set `APP_URL` / `ALLOWED_ORIGIN` to your final
  `https://….vercel.app` URL. Note that rate limits and the geocode cache are kept
  per function instance.
  Vercel also applies `NODE_ENV=production` during the build. That would make a
  plain `npm ci` skip devDependencies (TypeScript), and the build would fail with
  `tsc: not found`. For this reason `vercel.json` installs with
  `npm ci --include=dev`. If you override the Install Command in the dashboard,
  keep that flag.

### Scaling notes

- Rate limiting uses the in-memory store from `express-rate-limit`. With several
  instances, switch to a shared store (e.g. Redis) in `src/middlewares/rateLimit.ts`.
- Statistics are cached in memory (15 s for admin, 30 s for public counters) and
  cleared whenever a complaint is created, updated or deleted.

---

## 8. Troubleshooting

| Symptom | Fix |
|---|---|
| `❌ Invalid environment configuration` at boot | Read the listed variables. JWT secrets need 32+ characters and must differ. |
| `Server is not allowed to access the database` / `permission denied` | You used the anon key. Use the **service_role / sb_secret** key. On self-hosted Postgres, run the `GRANT … TO service_role` block at the end of `schema.sql` again. |
| `relation "users" does not exist` | `supabase/schema.sql` has not been run on this project. |
| Photos upload but show as broken images | The bucket is not **Public**. Toggle it in Storage → bucket settings. |
| `Bucket not found` when uploading | Create the `complaints` / `avatars` buckets (step 3) or check `UPLOAD_BUCKET`. |
| `Invalid or missing CSRF token` | The page was open too long or cookies are blocked. Reload the page. API clients should use `Authorization: Bearer`. |
| Logged out right after logging in (production) | The site is served over plain HTTP. Secure cookies need HTTPS, and `TRUST_PROXY` must match your proxy setup. |
| Address does not auto-fill | Nominatim is rate-limited or unreachable. The address field can be filled in by hand, and the complaint still saves. |
| `429 Too many requests` while testing | Wait 15 minutes or restart the dev server (the limiter is in memory). |

## 9. Development tips

- `npm run lint` runs ESLint on the TypeScript and browser scripts, plus `tsc --noEmit`.
- UI strings live in `src/i18n/bn.ts` (default) and `src/i18n/en.ts`. Keys must
  exist in both. Strings used by browser scripts must use one of the prefixes
  listed in `clientDictionary()` (`src/i18n/index.ts`).
- Badge colours and category icons have a single source of truth in
  `src/middlewares/locals.middleware.ts`.
- Pages put `<script>` tags in their body. `express-ejs-layouts` moves them to the
  end of the layout. Inline scripts must carry `nonce="<%= cspNonce %>"` to pass
  the CSP.
