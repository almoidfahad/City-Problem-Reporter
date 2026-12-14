-- ════════════════════════════════════════════════════════════════════════════
--  Nagar Sheba (City Problem Reporter) — Supabase / PostgreSQL schema
--  Run this whole file in Supabase Dashboard → SQL Editor → "New query" → Run.
--  The script is idempotent: running it again will not fail or drop data.
-- ════════════════════════════════════════════════════════════════════════════

-- gen_random_uuid() is built into PostgreSQL 13+, pgcrypto is kept for older setups.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ────────────────────────────────────────────────────────────────────────────
-- Custom enums (wrapped in DO blocks so re-running the script is safe)
-- ────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('CITIZEN', 'ADMIN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE complaint_category AS ENUM ('POTHOLE','GARBAGE','WATERLOGGING','STREETLIGHT','SEWAGE','OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE complaint_status AS ENUM ('PENDING','IN_PROGRESS','RESOLVED','REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE complaint_priority AS ENUM ('LOW','MEDIUM','HIGH');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ────────────────────────────────────────────────────────────────────────────
-- users — custom auth table (NOT Supabase auth.users).
-- Passwords are bcrypt hashes produced by the Express backend.
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  password    TEXT NOT NULL,         -- bcrypt hash
  phone       TEXT,
  role        user_role NOT NULL DEFAULT 'CITIZEN',
  avatar_url  TEXT,
  is_banned   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────────────────────
-- complaints
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS complaints (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  category    complaint_category NOT NULL,
  status      complaint_status NOT NULL DEFAULT 'PENDING',
  priority    complaint_priority NOT NULL DEFAULT 'MEDIUM',
  image_url   TEXT,
  latitude    DOUBLE PRECISION NOT NULL CHECK (latitude  BETWEEN -90  AND 90),
  longitude   DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  address     TEXT,
  admin_note  TEXT,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- ────────────────────────────────────────────────────────────────────────────
-- status_logs — full history of status changes (public timeline on /track)
-- changed_by uses ON DELETE SET NULL so deleting an admin keeps the history.
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS status_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  complaint_id UUID NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
  from_status  complaint_status,
  to_status    complaint_status NOT NULL,
  note         TEXT,
  changed_by   UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────────────────────
-- refresh_tokens — server-side record of issued refresh tokens.
-- Enables logout, rotation and reuse detection (only a SHA-256 hash is stored).
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),   -- used as the JWT "jti"
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL,
  user_agent  TEXT,
  ip          TEXT,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  replaced_by UUID,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────────────────────
-- admin_logs — audit trail of every admin action (shown on /admin/logs)
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS admin_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,          -- e.g. COMPLAINT_STATUS, USER_ROLE, USER_BAN, EXPORT_CSV
  target_type TEXT NOT NULL,          -- 'complaint' | 'user' | 'system'
  target_id   UUID,
  details     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────────────────────
-- chat_sessions / chat_messages — AI complaint assistant ("নগর সহায়ক").
--  • user_id is NULL for guests; the session is claimed when they log in and
--    confirm the complaint.
--  • state holds what the assistant has collected so far (location, photo,
--    pending draft) so the server never trusts coordinates or image URLs
--    produced by the model itself.
--  • chat_messages keeps the exact OpenAI turn history (role / content /
--    tool_calls) plus UI metadata (cards, attachments) in meta.
-- ────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS chat_sessions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID REFERENCES users(id) ON DELETE CASCADE,
  state         JSONB NOT NULL DEFAULT '{}'::jsonb,
  complaint_id  UUID REFERENCES complaints(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id  UUID NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role        TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  content     TEXT NOT NULL,
  tool_calls  JSONB,
  meta        JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ────────────────────────────────────────────────────────────────────────────
-- Indexes
-- ────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_complaints_user      ON complaints(user_id);
CREATE INDEX IF NOT EXISTS idx_complaints_status    ON complaints(status);
CREATE INDEX IF NOT EXISTS idx_complaints_category  ON complaints(category);
CREATE INDEX IF NOT EXISTS idx_complaints_created   ON complaints(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_priority  ON complaints(priority);
CREATE INDEX IF NOT EXISTS idx_logs_complaint       ON status_logs(complaint_id);
CREATE INDEX IF NOT EXISTS idx_refresh_user         ON refresh_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_admin_logs_created   ON admin_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_role           ON users(role);
CREATE INDEX IF NOT EXISTS idx_chat_msgs_session    ON chat_messages(session_id, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_user   ON chat_sessions(user_id);

-- ────────────────────────────────────────────────────────────────────────────
-- Auto updated_at trigger
-- ────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated ON users;
CREATE TRIGGER trg_users_updated      BEFORE UPDATE ON users      FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_complaints_updated ON complaints;
CREATE TRIGGER trg_complaints_updated BEFORE UPDATE ON complaints FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_chat_sessions_updated ON chat_sessions;
CREATE TRIGGER trg_chat_sessions_updated BEFORE UPDATE ON chat_sessions FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ────────────────────────────────────────────────────────────────────────────
-- Row Level Security
--
-- RLS is DISABLED on these tables because the Express backend is the ONLY
-- client and it connects with the service_role key, which bypasses RLS anyway.
-- All authorization (owner checks, admin role checks) happens in Express.
--
-- IMPORTANT: with RLS disabled, the public `anon` / `authenticated` roles would
-- be able to read these tables straight through the Supabase REST API (anyone
-- holding the project's anon key could dump password hashes!). We therefore
-- REVOKE all privileges from those roles below, so only service_role (the
-- Express backend) can touch the data.
-- ────────────────────────────────────────────────────────────────────────────
ALTER TABLE users          DISABLE ROW LEVEL SECURITY;
ALTER TABLE complaints     DISABLE ROW LEVEL SECURITY;
ALTER TABLE status_logs    DISABLE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens DISABLE ROW LEVEL SECURITY;
ALTER TABLE admin_logs     DISABLE ROW LEVEL SECURITY;
ALTER TABLE chat_sessions  DISABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages  DISABLE ROW LEVEL SECURITY;

DO $$
DECLARE r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON users, complaints, status_logs, refresh_tokens, admin_logs, chat_sessions, chat_messages FROM %I', r);
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT USAGE ON SCHEMA public TO service_role;
    GRANT ALL ON users, complaints, status_logs, refresh_tokens, admin_logs, chat_sessions, chat_messages TO service_role;
  END IF;
END $$;

-- ────────────────────────────────────────────────────────────────────────────
-- Storage buckets (Supabase only).
-- You can also create them manually: Dashboard → Storage → New bucket
--   • complaints  (PUBLIC read)  — complaint photos
--   • avatars     (PUBLIC read)  — profile pictures
-- Uploads are performed server-side with the service_role key, so no storage
-- policies for anon/authenticated are required.  The seed script and server
-- start-up also try to create these buckets automatically.
-- ────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema = 'storage' AND table_name = 'buckets') THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES
      ('complaints', 'complaints', TRUE, 5242880, ARRAY['image/webp','image/jpeg','image/png']),
      ('avatars',    'avatars',    TRUE, 2097152, ARRAY['image/webp','image/jpeg','image/png'])
    ON CONFLICT (id) DO NOTHING;
  END IF;
END $$;
