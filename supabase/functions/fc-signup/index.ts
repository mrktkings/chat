// Free Chat — sign-up endpoint (Supabase Edge Function).
//
// Creates a confirmed auth user that logs in with USERNAME + PASSWORD
// (no real email needed, no confirmation emails are sent) and the matching
// freechat.profiles row. Works the same no matter how email confirmation is set
// up for the other apps in a shared Supabase project.
//
// Deploy with JWT verification turned OFF (people call it before they
// have an account):
//   npx supabase functions deploy fc-signup --no-verify-jwt --project-ref <your-ref>
//
// Optional secrets (Dashboard -> Edge Functions -> Secrets):
//   FC_INVITE_CODE        if set, people must enter this code to sign up
//   FC_ALLOWED_ORIGIN     e.g. https://chat.yourcompany.com (default "*")
//   FC_SERVICE_ROLE_KEY   only if your project disabled the legacy keys:
//                         put the "sb_secret_..." key here

import { createClient } from 'npm:@supabase/supabase-js@2';

// Must match AUTH_EMAIL_DOMAIN in src/lib/config.ts
const EMAIL_DOMAIN = 'freechat.local';
// Must match DB_SCHEMA in src/lib/config.ts (the app's tables are not in "public")
const DB_SCHEMA = 'freechat';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_KEY = Deno.env.get('FC_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
const INVITE_CODE = (Deno.env.get('FC_INVITE_CODE') ?? '').trim();
const ALLOWED_ORIGIN = (Deno.env.get('FC_ALLOWED_ORIGIN') ?? '*').trim() || '*';

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  Vary: 'Origin',
};

const USERNAME_RE = /^[a-z0-9]+([._][a-z0-9]+)*$/;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const thisYear = new Date().getUTCFullYear();
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d &&
    y >= 1950 &&
    y <= thisYear + 1
  );
}

function taken(): Response {
  return json({ error: 'That username is already taken', fieldErrors: { username: 'That username is already taken' } }, 409);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method === 'GET') return json({ ok: true, inviteRequired: INVITE_CODE.length > 0 });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!SUPABASE_URL || !SERVICE_KEY) return json({ error: 'The sign-up service is missing its Supabase keys' }, 500);

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }

  const text = (key: string, max = 200) =>
    typeof input[key] === 'string' ? (input[key] as string).trim().replace(/\s+/g, ' ').slice(0, max) : '';

  const username = text('username', 40).toLowerCase();
  const password = typeof input.password === 'string' ? input.password : '';
  const fullName = text('full_name', 120);
  const company = text('company', 120);
  const role = text('role', 120);
  const joiningDate = text('joining_date', 20);
  const gender = text('gender', 10);
  const inviteCode = text('invite_code', 200);
  // private accounts must accept a message request before others can chat with them
  const isPrivate = input.is_private === true;

  const fieldErrors: Record<string, string> = {};
  if (username.length < 3 || username.length > 24 || !USERNAME_RE.test(username)) {
    fieldErrors.username = 'Use 3–24 letters or numbers (dot and underscore allowed in between)';
  }
  if (password.length < 6) fieldErrors.password = 'Use at least 6 characters';
  else if (password.length > 72) fieldErrors.password = 'Use 72 characters or fewer';
  if (!fullName || fullName.length > 80) fieldErrors.full_name = 'Enter your full name';
  if (!company || company.length > 80) fieldErrors.company = 'Enter your company';
  // role and joining date are optional
  if (role.length > 80) fieldErrors.role = 'Keep it under 80 characters';
  if (joiningDate && !isValidDate(joiningDate)) fieldErrors.joining_date = 'Pick a valid joining date';
  if (gender !== 'male' && gender !== 'female') fieldErrors.gender = 'Choose one';
  if (INVITE_CODE && inviteCode !== INVITE_CODE) fieldErrors.invite_code = 'That invite code is not correct';
  if (Object.keys(fieldErrors).length > 0) {
    return json({ error: 'Please fix the highlighted fields', fieldErrors }, 400);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
    db: { schema: DB_SCHEMA },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const existing = await admin.from('profiles').select('id').eq('username', username).maybeSingle();
  if (existing.error) {
    return json({ error: `Database error: ${existing.error.message}. Did you run supabase/schema.sql and add "freechat" to Exposed schemas?` }, 500);
  }
  if (existing.data) return taken();

  const email = `${username}@${EMAIL_DOMAIN}`;
  let userId: string | null = null;
  let createdNow = false;

  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { app: 'free-chat', full_name: fullName },
  });

  if (created.error) {
    const code = (created.error as { code?: string }).code ?? '';
    const message = created.error.message ?? '';
    if (code === 'email_exists' || /already (been )?registered|already exists/i.test(message)) {
      // An account without a profile exists (an earlier sign-up was interrupted).
      // Only the person who knows its password may finish it.
      if (ANON_KEY) {
        const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
        const { data } = await anon.auth.signInWithPassword({ email, password });
        if (data?.user) userId = data.user.id;
      }
      if (!userId) return taken();
    } else if (code === 'weak_password' || /password/i.test(message)) {
      return json({ error: message, fieldErrors: { password: message } }, 400);
    } else {
      return json({ error: message || 'Could not create the account' }, 400);
    }
  } else {
    userId = created.data.user?.id ?? null;
    createdNow = true;
  }

  if (!userId) return json({ error: 'Could not create the account' }, 500);

  const profile = await admin.from('profiles').insert({
    id: userId,
    username,
    full_name: fullName,
    company,
    role: role || null,
    joining_date: joiningDate || null,
    gender,
    is_private: isPrivate,
  });

  if (profile.error) {
    if (createdNow) await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    if (profile.error.code === '23505') return taken();
    return json({ error: `Could not save your profile: ${profile.error.message}` }, 500);
  }

  return json({ ok: true, email });
});
