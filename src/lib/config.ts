export const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL ?? '')
  .trim()
  .replace(/\/+$/, '');
export const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
export const APP_NAME = String(import.meta.env.VITE_APP_NAME ?? '').trim() || 'SayHlo';
export const IS_CONFIGURED = SUPABASE_URL.startsWith('http') && SUPABASE_ANON_KEY.length > 20;

/** Must match EMAIL_DOMAIN in supabase/functions/fc-signup/index.ts */
export const AUTH_EMAIL_DOMAIN = 'freechat.local';

export const SIGNUP_FUNCTION = 'fc-signup';

/** Edge Function that sends push notifications (alerts while the app is closed). */
export const PUSH_FUNCTION = 'fc-push';
/** Public VAPID key (scripts/vapid-keys.mjs). Without it, notifications only work while a tab is open. */
export const VAPID_PUBLIC_KEY = String(import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '').trim();

/**
 * The Postgres schema that holds every SayHlo table and function, kept out of
 * "public" because the Supabase project is shared. Must match supabase/schema.sql and
 * supabase/functions/fc-signup/index.ts, and be listed under Exposed schemas in the
 * Supabase dashboard (Project Settings -> Data API).
 */
export const DB_SCHEMA = 'freechat';

export const BUCKETS = {
  avatars: 'fc-avatars',
  chat: 'fc-chat',
  feed: 'fc-feed',
} as const;

const MB = 1024 * 1024;

export const LIMITS = {
  /** one simple rule: any photo, video or file up to 100 MB (must match the buckets in schema.sql) */
  fileBytes: 100 * MB,
  /** photos bigger than this are shared as they are instead of being compressed on the device */
  compressImageMaxBytes: 40 * MB,
  attachmentsPerMessage: 10,
  mediaPerPost: 10,
  voiceSeconds: 300,
};

export const USERNAME_RE = /^[a-z0-9]+([._][a-z0-9]+)*$/;

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
