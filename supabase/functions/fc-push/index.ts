// SayHlo — push notifications (Supabase Edge Function).
//
// The sender's app calls this right after a message is saved. The database works out who
// should be alerted (freechat.push_targets: not muted, not on Do not disturb, hasn't read it
// yet, notifications turned on in at least one browser), and this function sends each of
// those browsers a Web Push message. That is what makes new messages pop up on the desktop
// or phone even when SayHlo is closed.
//
// Web Push encryption (RFC 8291) and VAPID signing (RFC 8292) are done with WebCrypto, so
// there are no npm dependencies besides supabase-js.
//
// Deploy (the caller's login is checked inside, so this works with the new API keys too):
//   npx supabase functions deploy fc-push --no-verify-jwt --project-ref <your-project-ref>
//
// Secrets (Dashboard -> Edge Functions -> Secrets). Make the key pair with
// `node scripts/vapid-keys.mjs`:
//   FC_VAPID_PUBLIC_KEY   the same value as VITE_VAPID_PUBLIC_KEY in the app
//   FC_VAPID_PRIVATE_KEY  keep this one secret
//   FC_VAPID_SUBJECT      optional: mailto:you@company.com or your app's https:// address
//   FC_ALLOWED_ORIGIN, FC_SERVICE_ROLE_KEY   the same as for fc-signup

import { createClient } from 'npm:@supabase/supabase-js@2';

// Must match DB_SCHEMA and BUCKETS.avatars in src/lib/config.ts
const DB_SCHEMA = 'freechat';
const AVATAR_BUCKET = 'fc-avatars';

const SUPABASE_URL = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
const SERVICE_KEY = Deno.env.get('FC_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const VAPID_PUBLIC = (Deno.env.get('FC_VAPID_PUBLIC_KEY') ?? '').trim();
const VAPID_PRIVATE = (Deno.env.get('FC_VAPID_PRIVATE_KEY') ?? '').trim();
const VAPID_SUBJECT = (Deno.env.get('FC_VAPID_SUBJECT') ?? '').trim();
const ALLOWED_ORIGIN = (Deno.env.get('FC_ALLOWED_ORIGIN') ?? '*').trim() || '*';

/** How long a push service keeps trying to reach a device that is offline (seconds). */
const TTL = 6 * 60 * 60;

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  Vary: 'Origin',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* ------------------------------------------------------------------ */
/* bytes                                                                */
/* ------------------------------------------------------------------ */

const enc = new TextEncoder();

function fromB64url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toB64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

/* ------------------------------------------------------------------ */
/* VAPID (RFC 8292): proves to the push service that the message is    */
/* from this app                                                        */
/* ------------------------------------------------------------------ */

let signingKey: Promise<CryptoKey> | null = null;

function vapidKey(): Promise<CryptoKey> {
  signingKey ??= (async () => {
    const pub = fromB64url(VAPID_PUBLIC);
    if (pub.length !== 65 || pub[0] !== 4) throw new Error('FC_VAPID_PUBLIC_KEY is not a valid VAPID public key');
    const jwk: JsonWebKey = {
      kty: 'EC',
      crv: 'P-256',
      x: toB64url(pub.slice(1, 33)),
      y: toB64url(pub.slice(33, 65)),
      d: VAPID_PRIVATE,
      ext: true,
    };
    return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  })();
  return signingKey;
}

const tokens = new Map<string, { value: string; exp: number }>();

async function vapidAuthorization(endpoint: string, subject: string): Promise<string> {
  const aud = new URL(endpoint).origin;
  const key = `${aud}|${subject}`;
  const now = Math.floor(Date.now() / 1000);
  let token = tokens.get(key);
  if (!token || token.exp - now < 60 * 60) {
    const exp = now + 12 * 60 * 60;
    const head = toB64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const body = toB64url(enc.encode(JSON.stringify({ aud, exp, sub: subject })));
    const unsigned = `${head}.${body}`;
    // WebCrypto returns the raw r||s signature, which is exactly what ES256 needs
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await vapidKey(), enc.encode(unsigned)));
    token = { value: `${unsigned}.${toB64url(sig)}`, exp };
    tokens.set(key, token);
  }
  return `vapid t=${token.value}, k=${VAPID_PUBLIC}`;
}

/* ------------------------------------------------------------------ */
/* Message encryption (RFC 8291, aes128gcm): only the browser that     */
/* subscribed can read the notification text                           */
/* ------------------------------------------------------------------ */

async function encrypt(p256dh: string, authSecret: string, plaintext: Uint8Array): Promise<Uint8Array> {
  const uaPublic = fromB64url(p256dh);
  const auth = fromB64url(authSecret);
  const salt = crypto.getRandomValues(new Uint8Array(16));

  const local = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));

  const ONE = new Uint8Array([1]);
  const ZERO = new Uint8Array([0]);
  const prkKey = await hmac(auth, shared);
  const ikm = await hmac(prkKey, concat(enc.encode('WebPush: info'), ZERO, uaPublic, asPublic, ONE));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm'), ZERO, ONE))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce'), ZERO, ONE))).slice(0, 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  // a single record: the text followed by the "last record" delimiter
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(plaintext, new Uint8Array([2]))));

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096);
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

interface Target {
  endpoint: string;
  p256dh: string;
  auth: string;
  show_preview: boolean;
  user_id: string;
  request: boolean;
  unread: number;
}

/** 'sent', 'gone' (the browser unsubscribed: forget it) or 'failed' */
async function sendPush(t: Target, payload: unknown, subject: string): Promise<'sent' | 'gone' | 'failed'> {
  try {
    const body = await encrypt(t.p256dh, t.auth, enc.encode(JSON.stringify(payload)));
    const res = await fetch(t.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await vapidAuthorization(t.endpoint, subject),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(TTL),
        Urgency: 'high',
      },
      body,
    });
    if (res.ok) return 'sent';
    if (res.status === 404 || res.status === 410) return 'gone';
    console.warn(`push to ${new URL(t.endpoint).host} failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
    return 'failed';
  } catch (e) {
    console.warn('push failed:', e instanceof Error ? e.message : e);
    return 'failed';
  }
}

/* ------------------------------------------------------------------ */
/* What the notification says                                          */
/* ------------------------------------------------------------------ */

interface MessageRow {
  id: string;
  conversation_id: string;
  body: string | null;
  attachments: { kind?: string; name?: string }[] | null;
  created_at: string;
}

/** Same wording as notificationText() in src/lib/notify.ts */
function previewText(m: MessageRow): string {
  const atts = Array.isArray(m.attachments) ? m.attachments : [];
  if (m.body) return m.body.replace(/\s+/g, ' ').slice(0, 160);
  switch (atts[0]?.kind) {
    case 'image':
      return atts.length > 1 ? `📷 ${atts.length} photos` : '📷 Photo';
    case 'video':
      return '🎥 Video';
    case 'audio':
      return '🎤 Voice message';
    default:
      return `📄 ${atts[0]?.name ?? 'File'}`;
  }
}

function avatarUrl(path: string | null | undefined): string | null {
  return path ? `${SUPABASE_URL}/storage/v1/object/public/${AVATAR_BUCKET}/${path}` : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const configured = Boolean(SUPABASE_URL && SERVICE_KEY && VAPID_PUBLIC && VAPID_PRIVATE);
  if (req.method === 'GET') return json({ ok: true, configured });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  if (!configured) return json({ error: 'Push notifications are not set up: add the FC_VAPID_* secrets' }, 503);

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in first' }, 401);

  let input: { message_id?: unknown };
  try {
    input = await req.json();
  } catch {
    return json({ error: 'Invalid request' }, 400);
  }
  const messageId = typeof input.message_id === 'string' ? input.message_id : '';
  if (!UUID_RE.test(messageId)) return json({ error: 'Invalid message' }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
    db: { schema: DB_SCHEMA },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: who, error: authError } = await admin.auth.getUser(token);
  if (authError || !who?.user) return json({ error: 'Sign in first' }, 401);
  const senderId = who.user.id;

  // checks that the caller sent this message just now, and that it wasn't announced yet
  const { data: rows, error } = await admin.rpc('push_targets', { p_message: messageId, p_sender: senderId });
  if (error) return json({ error: `Database error: ${error.message}. Re-run supabase/schema.sql.` }, 500);
  const targets = (rows ?? []) as Target[];
  if (targets.length === 0) return json({ ok: true, sent: 0 });

  const { data: msg } = await admin
    .from('messages')
    .select('id, conversation_id, body, attachments, created_at')
    .eq('id', messageId)
    .single<MessageRow>();
  if (!msg) return json({ ok: true, sent: 0 });

  const [{ data: sender }, { data: conv }] = await Promise.all([
    admin.from('profiles').select('full_name, avatar_path').eq('id', senderId).single<{ full_name: string; avatar_path: string | null }>(),
    admin.from('conversations').select('type, title').eq('id', msg.conversation_id).single<{ type: string; title: string | null }>(),
  ]);
  const senderName = sender?.full_name ?? 'Someone';
  const group = conv?.type === 'group';
  const chat = group ? conv?.title || 'Group' : senderName;
  const icon = avatarUrl(sender?.avatar_path);
  const text = previewText(msg);
  const ts = Date.parse(msg.created_at) || Date.now();
  const url = `/chats/${msg.conversation_id}`;

  const origin = req.headers.get('Origin') ?? '';
  const subject = VAPID_SUBJECT || (origin.startsWith('https://') ? origin : 'mailto:notifications@sayhlo.app');

  const results = await Promise.all(
    targets.map((t) => {
      const payload = t.request
        ? {
            kind: 'notice',
            tag: `req-${msg.conversation_id}`,
            title: 'Message request',
            body: `${senderName} wants to send you a message`,
            icon,
            url,
            ts,
            badge: t.unread,
          }
        : {
            kind: 'message',
            conv: msg.conversation_id,
            id: msg.id,
            chat,
            sender: senderName,
            group,
            // the person chose to hide message text on this device
            text: t.show_preview ? text : null,
            icon,
            url,
            ts,
            badge: t.unread,
          };
      return sendPush(t, payload, subject);
    }),
  );

  const gone = targets.filter((_, i) => results[i] === 'gone').map((t) => t.endpoint);
  if (gone.length) await admin.from('push_subscriptions').delete().in('endpoint', gone);

  return json({
    ok: true,
    sent: results.filter((r) => r === 'sent').length,
    failed: results.filter((r) => r === 'failed').length,
    removed: gone.length,
  });
});
