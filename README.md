# 🏙️ Nagar Sheba · নগর সেবা

> City problem reporting & civic complaint management — *formerly “City Problem Reporter”*.

A production-ready civic complaint platform. Citizens report potholes, garbage,
waterlogging, broken streetlights and sewage problems with a **photo and an exact
map location**, then follow the fix on a public **status timeline**. City admins
triage everything from a dashboard with charts, bulk actions, user management, an
audit log and CSV export.

The UI is **Bengali by default with English secondary labels** (one-click switch),
responsive, dark-mode aware and built to WCAG AA.

| | |
|---|---|
| **Backend** | Express 5 + TypeScript (strict) |
| **Database** | Supabase Postgres via `@supabase/supabase-js` (service-role, server-side only) |
| **Storage** | Supabase Storage: `complaints` and `avatars` buckets (public read) |
| **Auth** | Custom JWT access + refresh tokens (httpOnly cookies), bcrypt, rotating refresh sessions |
| **Views** | EJS + express-ejs-layouts, Tailwind CSS (CDN), Leaflet + OpenStreetMap, Chart.js |
| **Security** | helmet (strict CSP with nonces), CORS whitelist, rate limiting, CSRF tokens, Zod validation |
| **Images** | multer (memory, 5 MB, jpg/png/webp) → sharp (max 1600 px wide, WebP q80) |
| **Logging** | morgan (dev) / winston JSON (prod) |
| **AI assistant** | OpenAI SDK (`gpt-4o-mini`), SSE streaming and function calling (optional) |

---

## ⚡ Quick start

```bash
git clone https://github.com/almoidfahad/City-Problem-Reporter.git
cd City-Problem-Reporter
npm install
cp .env.example .env          # then fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, JWT secrets
```

1. **Create the database.** In the Supabase dashboard open **SQL Editor**, paste
   [`supabase/schema.sql`](supabase/schema.sql) and click **Run**.
2. **Create the storage bucket.**

   > **Create bucket 'complaints' via Supabase dashboard → Storage, set to PUBLIC read.**

   Do the same for an `avatars` bucket. The schema script and the server both try
   to create these buckets automatically, but check that they exist and are public.
3. **Seed demo data, then run the app:**

```bash
npm run seed                  # admin + demo citizen + 10 sample complaints
npm run dev                   # http://localhost:3000 (nodemon + ts-node)
```

For production:

```bash
npm run build && npm start    # compiles to dist/ and copies views + static assets
```

The full walkthrough (where to find each key, deployment notes and troubleshooting) is in **[docs/setup.md](docs/setup.md)**.

### Seeded accounts

| Role | Email | Password |
|---|---|---|
| Admin | `admin@city.com` | `Admin@1234` |
| Citizen (demo) | `citizen@city.com` | `Citizen@1234` |
| Citizens | `rahim@example.com`, `nusrat@example.com` | `Citizen@1234` |

> Change the admin password (or set `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`
> before seeding) on any public deployment. The login page shows the demo
> credentials **only when `NODE_ENV` is not `production`**.

The seed is idempotent. Run `npm run seed -- --reset` to reset the seeded users'
passwords and recreate the sample complaints.

---

## 📜 Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server with auto-reload (nodemon + ts-node) |
| `npm run build` | Type-check and compile to `dist/`, copy `views/` + `public/` |
| `npm start` | Run the compiled server (`node dist/server.js`) |
| `npm run seed` | Create the admin, demo citizens and sample complaints |
| `npm run lint` | ESLint (TS + browser JS) and `tsc --noEmit` |
| `npm run typecheck` | TypeScript only |

---

## 🔐 Environment variables

| Variable | Required | Description |
|---|---|---|
| `SUPABASE_URL` | ✅ | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ | Service-role (or `sb_secret_…`) key. **Server-only — never sent to the browser.** |
| `SUPABASE_ANON_KEY` | – | Optional, unused by this app |
| `JWT_SECRET` | ✅ | ≥ 32 chars, signs access tokens |
| `JWT_REFRESH_SECRET` | ✅ | ≥ 32 chars, **different** from `JWT_SECRET` |
| `PORT` | – | Default `3000` |
| `NODE_ENV` | – | `development` / `production` |
| `UPLOAD_BUCKET` | – | Default `complaints` |
| `ALLOWED_ORIGIN` | – | Comma-separated CORS whitelist (same-origin always allowed) |
| `OPENAI_API_KEY` | – | Turns on the AI assistant "নগর সহায়ক". Without it the chat button is hidden and `/api/chat/*` returns 503. **Server-only.** |
| `OPENAI_MODEL` | – | Default `gpt-4o-mini` |
| `OPENAI_BASE_URL` | – | Optional OpenAI-compatible endpoint (Azure/OpenRouter/proxy) |
| `GEMINI_API_KEY` | – | Free alternative to OpenAI: a Google AI Studio key turns the assistant on via Gemini's OpenAI-compatible API (used when `OPENAI_API_KEY` is empty). **Server-only.** |
| `GEMINI_MODEL` | – | Default `gemini-4-hydrogen` (available on the free tier) |
| `CHAT_MAX_MESSAGES_PER_SESSION` | – | Default `20` user messages per chat |
| `CHAT_MAX_MESSAGES_PER_HOUR` | – | Default `50` chat messages / hour per user (per IP for guests) |
| `APP_URL`, `TRUST_PROXY`, `LOG_LEVEL`, `AVATAR_BUCKET`, `JWT_ACCESS_EXPIRES`, `JWT_REFRESH_EXPIRES_DAYS`, `CSRF_SECRET`, `CSP_FRAME_ANCESTORS`, `NOMINATIM_URL`, `NOMINATIM_USER_AGENT`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | – | See [`.env.example`](.env.example) |

The server validates every variable at boot and exits with a readable message if
something is missing or malformed.

---

## 🗺️ Route map

### Pages

| Path | Access | Description |
|---|---|---|
| `/` | Public | Hero, live stats counters, how-it-works, recently resolved complaints |
| `/map` | Public | Leaflet map, markers coloured by status, status/category filters |
| `/complaints` | Public | All complaints: search, filters, sort, pagination |
| `/complaint/:id` | Public | Detail: photo, map, status timeline, admin note (reporter name masked) |
| `/track` | Public | Track a complaint by its ID, with a timeline |
| `/login`, `/register` | Guests | Auth forms (logged-in users are redirected) |
| `/lang/:code` | Public | Switch language (`bn` / `en`) |
| `/dashboard` | Citizen | Personal stats and recent complaints (admins → `/admin`) |
| `/complaints/new` | Citizen | Report form: drag-and-drop photo, GPS, map pin, place search, reverse geocoding |
| `/complaints/:id/edit` | Owner | Edit while still `PENDING` |
| `/complaints/my` | Citizen | Own complaints: filters, search, pagination |
| `/profile` | Citizen | Name, phone, avatar upload, password change |
| `/admin` | Admin | Overview cards and charts (monthly line, category doughnut, status bar) |
| `/admin/complaints` | Admin | Table: search, filters, date range, sortable columns, bulk status update, CSV export |
| `/admin/complaints/:id` | Admin | Manage one complaint: status, priority, notes, timeline |
| `/admin/users` | Admin | Search users, promote/demote, ban/unban |
| `/admin/logs` | Admin | Audit log of every admin action |
| `/healthz` | Public | Liveness (`?deep=1` also checks the database) |

Citizens get a **403** page on `/admin/*`. Guests are redirected to `/login?next=…`.

### JSON API (`/api`)

Every response has the shape `{ success, message, data?, errors? }`. Validation
errors return **422** with `errors: { field: message }`.

| Method | Endpoint | Access | Notes |
|---|---|---|---|
| POST | `/api/auth/register` | Public | `{ name, email, password, confirmPassword?, phone? }` |
| POST | `/api/auth/login` | Public | Sets httpOnly cookies. Send `X-Auth-Mode: token` to receive tokens in the body |
| POST | `/api/auth/logout` | Any | Revokes the refresh session and clears cookies |
| POST | `/api/auth/refresh` | Refresh cookie/body | Rotates the refresh token |
| GET | `/api/auth/me` | Auth | Current user |
| PATCH | `/api/auth/profile` | Auth | Multipart: `name, phone, avatar, removeAvatar, currentPassword, newPassword` |
| GET | `/api/complaints` | Public | `?page&limit&status&category&q&sort=newest\|oldest` |
| GET | `/api/complaints/my` | Auth | Same filters, own complaints |
| GET | `/api/complaints/map` | Public | Markers `?status&category` |
| GET | `/api/complaints/stats` | Public | Counters |
| GET | `/api/complaints/:id` | Public | Detail and timeline (owner/admin see the full record) |
| POST | `/api/complaints` | Auth | Multipart: `title, description, category, latitude, longitude, address?, image?` |
| PATCH | `/api/complaints/:id` | Owner | While `PENDING`; multipart, any subset of fields |
| DELETE | `/api/complaints/:id` | Owner (pending) / Admin | Also deletes the Storage image |
| GET | `/api/geocode/reverse` | Public | `?lat&lng` → address (Nominatim proxy, cached) |
| GET | `/api/geocode/search` | Public | `?q` → places in Bangladesh |
| POST | `/api/chat/start` | Public | New assistant session → `{ sessionId, messages[greeting], chips, remaining }` |
| POST | `/api/chat/message` | Public | `{ sessionId, message?, location?{latitude,longitude}, photo? }` → **SSE** stream (`meta`, `token`, `tool`, `summary`, `action`, `done`, `error`) |
| POST | `/api/chat/upload` | Public | Multipart `sessionId, image` → photo stored for the draft |
| POST | `/api/chat/confirm` | Auth | `{ sessionId }` → creates the complaint from the confirmed summary |
| GET | `/api/chat/history/:sessionId` | Session owner | Messages, cards and state for restoring the widget |
| GET | `/api/admin/stats` | Admin | Cards, per-status/category/priority, 12-month series |
| GET | `/api/admin/complaints` | Admin | `?status&category&priority&q&from&to&sort&order&page&limit` |
| GET | `/api/admin/complaints/:id` | Admin | Full detail |
| PATCH | `/api/admin/complaints/:id` | Admin | `{ status?, priority?, admin_note?, note?, rejection_reason? }`: writes `status_logs`, sets `resolved_at` automatically |
| PATCH | `/api/admin/complaints/bulk` | Admin | `{ ids[], status, note? }` (≤ 100) |
| GET | `/api/admin/users` | Admin | `?q&role&banned&page&limit` |
| PATCH | `/api/admin/users/:id/role` | Admin | `{ role: CITIZEN\|ADMIN }` |
| PATCH | `/api/admin/users/:id/ban` | Admin | `{ banned: boolean }` (revokes all sessions) |
| GET | `/api/admin/logs` | Admin | Audit log |
| GET | `/api/admin/export/csv` | Admin | Same filters as the list; UTF-8 CSV that opens correctly in Excel |

**CSRF:** browser requests that change state must send the token from
`<meta name="csrf-token">` in an `X-CSRF-Token` header (plain forms use a `_csrf`
field). API clients that authenticate with `Authorization: Bearer <token>` are exempt.

**Rate limits:** 100 requests / 15 min per IP on `/api`, and 10 failed attempts /
15 min on login, register and refresh. The assistant also allows 50 messages per hour
per user or IP, 20 new chats per hour, and 20 messages per chat.

### 🤖 AI complaint assistant ("নগর সহায়ক")

A floating chat button on every public and citizen page opens a slide-up panel:
600×700 on desktop, full-screen on phones. The assistant replies in Bengali or
English and asks one question at a time to collect the problem, the category
(auto-detected), the location and an optional photo:

- **Location:** from the **📍 Share Location** chip (browser GPS) or from a typed
  address that the `reverse_geocode` tool resolves through Nominatim.
- **Photo:** from the **📸 Upload Photo** chip or the paperclip button.
- **Voice input:** the optional mic button uses the Web Speech API (`bn-BD` / `en-US`).

**Safety by design.** The model's `create_complaint` call only stores a **draft** and
shows a summary card. The complaint is created when the user clicks **Confirm &
Submit**, through `POST /api/chat/confirm`, which reuses the normal complaint service
(validation, image handling, status log).

- Coordinates and photo URLs always come from the server-side session state, never
  from the model.
- Guests can chat, but they are asked to log in or register before submitting. The
  conversation is kept and resumes after login.
- Input is stripped of HTML and capped at 500 characters.
- If OpenAI is unreachable, the user sees *"দুঃখিত, একটু সমস্যা হচ্ছে। ফর্ম দিয়ে
  রিপোর্ট করুন"* with a link to `/complaints/new`.
- Sessions and messages are stored in `chat_sessions` / `chat_messages`; see
  `supabase/schema.sql`.

---

## 🧱 Project structure

```
supabase/schema.sql            enums, tables, indexes, triggers (RLS disabled; see comment)
src/
  app.ts · server.ts           Express app (middleware order, CSP) · boot + graceful shutdown
  config/                      env.ts (Zod-validated) · supabase.ts (supabaseAdmin singleton)
  controllers/                 auth · complaint · admin · page (EJS pages)
  middlewares/                 auth · role · upload · validate · errorHandler · csrf · rateLimit · locals
  routes/                      auth · complaint · geocode · admin · public
  services/                    auth · complaint · storage · admin
  validators/                  auth · complaint (Zod)
  utils/                       jwt · logger · ApiError · geocode · db · csv · cookies · http · response
  types/                       supabase.types.ts (hand-written DB types) · index.d.ts (Express augmentation)
  i18n/                        bn.ts (default) · en.ts · index.ts
  views/                       layouts · partials · auth · complaints · citizen · admin · public
  public/                      css/app.css · js/*.js · images/
  scripts/seed.ts
docs/setup.md
```

### Design notes

- **Why RLS is off:** the browser never talks to Supabase directly. Every query
  goes through this server using the service-role key, and authorisation is
  enforced in the Express layer (`requireAuth`, `requireAdmin`, ownership checks).
  The schema also revokes table privileges from `anon` and `authenticated`, so a
  leaked anon key cannot read anything.
- **Privacy:** public endpoints mask reporter names ("Rahim U.") and never return
  user ids. Admin actors appear publicly as "City Office".
- **Sessions:** access tokens last 15 minutes. Refresh tokens are stored hashed
  (SHA-256) in `refresh_tokens` and rotated on every use. Reusing an already-rotated
  token is treated as theft and revokes all of that user's sessions. Page requests
  refresh silently.
- **Auditing:** every admin action (status change, bulk update, delete, role/ban
  change, CSV export) is written to `admin_logs` and shown on `/admin/logs`.
- **Time zone:** date filters and displayed dates use Asia/Dhaka.
- **i18n:** strings live in `src/i18n/{bn,en}.ts`. To add a language, add a
  dictionary and register it in `src/i18n/index.ts`.

---

## 📄 License

MIT
