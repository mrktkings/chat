// Makes a new VAPID key pair for push notifications.
//
//   node scripts/vapid-keys.mjs
//
// Put the public key in the app (VITE_VAPID_PUBLIC_KEY in .env / .env.production) and both
// keys in the fc-push Edge Function's secrets (FC_VAPID_PUBLIC_KEY, FC_VAPID_PRIVATE_KEY).
// Changing the keys later makes every browser subscribe again the next time SayHlo opens.

import { generateKeyPairSync } from 'node:crypto';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const jwk = privateKey.export({ format: 'jwk' });
const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url');

console.log(`# app (.env and .env.production)
VITE_VAPID_PUBLIC_KEY=${publicKey}

# fc-push Edge Function secrets (supabase/functions/.env, never commit this)
FC_VAPID_PUBLIC_KEY=${publicKey}
FC_VAPID_PRIVATE_KEY=${jwk.d}
FC_VAPID_SUBJECT=mailto:you@yourcompany.com`);
