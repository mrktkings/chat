import { createClient } from '@supabase/supabase-js';
import { DB_SCHEMA, SUPABASE_ANON_KEY, SUPABASE_URL, IS_CONFIGURED } from './config';

export const supabase = createClient(
  IS_CONFIGURED ? SUPABASE_URL : 'http://localhost:54321',
  IS_CONFIGURED ? SUPABASE_ANON_KEY : 'not-configured-not-configured',
  {
    // every .from() and .rpc() goes to our own schema, never "public"
    db: { schema: DB_SCHEMA },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      // own key so we never clash with other apps on the same Supabase project
      storageKey: 'fc-auth',
    },
    realtime: {
      // keeps the realtime connection alive in background tabs
      worker: true,
    },
  },
);

/** Turn any Supabase / fetch error into a short human message. */
export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;
  const e = err as { message?: string; error_description?: string; details?: string };
  const msg = e.message || e.error_description || e.details || '';
  if (!msg) return fallback;
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return 'Network problem — check your connection and try again';
  if (/JWT expired/i.test(msg)) return 'Your session expired — please try again';
  return msg;
}
