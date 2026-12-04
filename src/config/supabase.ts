/**
 * Supabase admin client (singleton).
 *
 * ⚠️  Uses the SERVICE ROLE key, which bypasses Row Level Security.
 *     This module must only ever be imported by server-side code and the key
 *     must never be rendered into a view or sent to the browser.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env';
import type { Database } from '../types/supabase.types';

export type TypedSupabaseClient = SupabaseClient<Database>;

export const supabaseAdmin: TypedSupabaseClient = createClient<Database>(
  env.SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      // Server-side usage: no session persistence or token refresh needed.
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: { 'x-application-name': 'city-problem-reporter' },
    },
  },
);
