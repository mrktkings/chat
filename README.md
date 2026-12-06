# SayHlo

A private team app: people create an account, then chat (one-to-one and groups), share files, and post photos and videos to a team feed.

- **Login or create account** is the only thing you see before signing in. Sign-up asks for name, username, password, company, role, joining date, gender, an optional profile photo, and whether the account is public or private.
- **Chats:** direct and group chats, with:
  - replies, reactions, edit/delete, forwarding, typing indicator, seen ticks and voice notes;
  - photos, videos and any kind of document, up to 100 MB each;
  - a pinned message per chat, unsent drafts kept per chat, a shared media/files tab, mute and pin.
- **Public and private accounts:** anyone can message a public account. A private account gets new chats as *message requests* and group adds as *invites*, and can accept, decline or block.
- **Status:** Active, Away or Do not disturb, plus a short custom status such as "In a meeting".
- **Blocking:** stops direct messages both ways. Shared group chats aren't affected.
- **Feed:** photo/video/text posts with *Everyone*, *Selected people* or *Only me* visibility, likes (double-tap a photo), comments, and announcements that admins pin to the top.
- **Colleagues:** team directory with profiles, who is online and who joined recently. The Chats list also shows a preview row of colleagues and keeps a **You** chat (message yourself) pinned at the top.
- **Admin:** the first account is the admin. Admins can make other admins, deactivate or reactivate accounts, and pin feed posts.
- **Look:** purple-and-black theme (with a light theme option) and animated illustrations. They are drawn in code, so there are no image or video files to host.
- **Installable** on phones and desktops (PWA).
- **Notifications:**
  - desktop and phone alerts for new messages, even when the app is closed (Web Push);
  - one notification per chat that adds new lines ("Ana · 3 new messages"), with the sender's photo and a *Mark as read* button;
  - alerts disappear once the chat is read, and muted chats and *Do not disturb* stay silent;
  - inside the app: a pop-up banner for messages in other chats, a sound, a dot on the tab icon and a flashing tab title.

Stack: React + Vite + Tailwind, Supabase (Auth, Postgres, Storage, Realtime, two Edge Functions), hosted on Cloudflare Pages.

---

## Safe for a shared Supabase project

Nothing is added to the `public` schema. Everything this app creates is in its own schema or prefixed, so nothing collides with your other apps:

| What | Name |
|---|---|
| Tables and functions | the `freechat` schema (`freechat.profiles`, `freechat.messages`, …) |
| Storage buckets | `fc-avatars` (public), `fc-chat` (private), `fc-feed` (private) |
| Storage policies (on `storage.objects`) | `fc_…` |
| Edge Functions | `fc-signup`, `fc-push` |

The schema name is set in [src/lib/config.ts](src/lib/config.ts) (`DB_SCHEMA`), [supabase/functions/fc-signup/index.ts](supabase/functions/fc-signup/index.ts) and [supabase/schema.sql](supabase/schema.sql). To use a different name, change all three.

There is **no trigger on `auth.users`**, and no Auth settings need changing. Accounts are created as `username@freechat.local` by the `fc-signup` function, already confirmed, so your other apps' email-confirmation setup doesn't matter.

Every table has Row Level Security:
- people only see the chats they belong to and the posts shared with them;
- users of your other apps see nothing here unless they sign up in this app.

---

## Setup (about 10 minutes)

### 1. Create the database objects

Supabase Dashboard → **SQL Editor** → New query → paste all of [supabase/schema.sql](supabase/schema.sql) → **Run**.

It is safe to run again after an update.

Then let the app reach the new schema: **Project Settings → Data API → Exposed schemas** → add `freechat` → **Save**. Keep the schemas already listed there. Without this step the app shows "Invalid schema: freechat".

Also check **Storage → Settings**: the global upload size limit must be **at least 100 MB**, because any photo, video or file can be up to 100 MB. Supabase's default is 50 MB.

### 2. Deploy the sign-up function

```bash
npx supabase login
npx supabase functions deploy fc-signup --no-verify-jwt --project-ref <your-project-ref>
```

`--no-verify-jwt` is required, because people call it before they have an account. Your project ref is in the dashboard URL: `supabase.com/dashboard/project/<ref>`.

Optional secrets (Dashboard → Edge Functions → Secrets):

| Secret | What it does |
|---|---|
| `FC_INVITE_CODE` | If set, sign-up asks for this code, so only people you give it to can join. **Recommended.** |
| `FC_ALLOWED_ORIGIN` | Your app's address, e.g. `https://chat.yourcompany.com`. Default `*`. |
| `FC_SERVICE_ROLE_KEY` | Only if your project has the legacy API keys turned off: put the `sb_secret_…` key here. |

### 2b. Turn on push notifications (optional, recommended)

Without this, notifications only appear while the app is open in a tab. With it, they also arrive when it's closed.

1. Make a key pair: `node scripts/vapid-keys.mjs`.
2. Put `VITE_VAPID_PUBLIC_KEY` in `.env` and `.env.production`. It's public, so it's fine to commit.
3. Put `FC_VAPID_PUBLIC_KEY` and `FC_VAPID_PRIVATE_KEY` in `supabase/functions/.env`. That file is git-ignored; never commit the private key. Optionally add `FC_VAPID_SUBJECT=mailto:you@yourcompany.com`.
4. Upload the secrets and deploy the function:

```bash
npx supabase secrets set --env-file supabase/functions/.env --project-ref <your-project-ref>
npx supabase functions deploy fc-push --no-verify-jwt --project-ref <your-project-ref>
```

`fc-push` checks the caller's login itself, so `--no-verify-jwt` is correct here too. Re-run `schema.sql` if your database is older than this feature: it adds `freechat.push_subscriptions` and the functions push uses.

People turn notifications on from the card at the top of Chats, or in Settings → Notifications. There they can also hide message text, turn off in-app pop-ups and sounds, and send a test notification.

### 3. Point the app at your project

```bash
cp .env.example .env
```

Fill in the values from Dashboard → Project Settings → API:

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon / publishable key>
VITE_APP_NAME=SayHlo
```

Only the public anon/publishable key goes here. **Never put the service_role / secret key in `.env`** — it would be visible to anyone using the app.

### 4. Run it locally

```bash
npm install
npm run dev
```

Open http://localhost:5173.

**The first account you create becomes the admin.**

### Updating from an earlier version

1. Re-run [supabase/schema.sql](supabase/schema.sql) in the SQL Editor. It adds the new columns, tables and functions and keeps all existing data. If an earlier version put the tables in `public` as `fc_…`, it moves them, with their data, into the `freechat` schema and removes the old `public.fc_…` functions.
2. Add `freechat` to **Exposed schemas**, as described in step 1.
3. Redeploy the sign-up function (the command in step 2), because it now writes to the `freechat` schema.
4. Raise the Storage upload limit to at least 100 MB, as described in step 1.
5. Rebuild and redeploy the app.

Existing accounts stay public. People can switch to private in Settings → Privacy.

---

## Deploy to Cloudflare Pages

### Option A: Git (recommended)

Push this folder to a GitHub/GitLab repo, then in Cloudflare → Workers & Pages → Create → Pages → Connect to Git:

| Setting | Value |
|---|---|
| Framework preset | None (or Vite) |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variables | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_NAME`, `VITE_VAPID_PUBLIC_KEY` (push notifications), and `NODE_VERSION` = `20` |

The `VITE_…` values are built into the app, so after changing them, redeploy.

### Option B: from your computer

```bash
npx wrangler login
npm run deploy
```

This builds with your local `.env` and uploads `dist` to a Pages project called `free-chat`.

### Then

- **Custom domain (optional):** Pages project → Custom domains. Then set `FC_ALLOWED_ORIGIN` to that address.
- **Rocket Loader:** keep it off for this site (Speed → Optimization). It can break modern JavaScript apps.
- **Headers:** [public/_headers](public/_headers) already sets security headers (CSP, frame blocking) and caching. Cloudflare Pages serves `index.html` for every app route automatically.

---

## Limits

| | Limit |
|---|---|
| Any photo, video or file (chat and feed) | 100 MB |
| Photo compression | Photos up to 40 MB are compressed before upload, so they're usually well under 1 MB. Bigger ones are sent as they are. |
| Attachments per message / per post | 10 |
| Voice note | 5 minutes |
| Forward a message | up to 10 chats at once |
| Custom status | 80 characters |

The limits are in [src/lib/config.ts](src/lib/config.ts). The bucket limits in `schema.sql` enforce them on the server too, so change both if you change them.

---

## Everyday use

- **Visibility of a post:** *Everyone* (whole team), *Selected* (only the people you pick, and you), *Only me* (a private note). You can change it later from the post's ⋯ menu.
- **Sharing files:**
  - attach with the paper-clip button, or drag and drop / paste them into a chat;
  - photos and videos show inline, other files show as download cards;
  - choosing **Document** in the paper-clip menu sends a photo as a file, uncompressed.
- **Private account:** Settings → *Privacy*. First messages from someone new wait under *Requests* in Chats until you accept, and they can't see that you've read them until then. If someone adds you to a group, you get an invite to join instead.
- **Blocking:** from the ⋯ menu on someone's profile, the chat's info panel, or a message request. Unblock in Settings → *Privacy*.
- **Status:** Settings → *Your status*. *Do not disturb* silences message sounds and pop-ups.
- **Message actions:** hover a message (long-press on a phone) to reply, react, forward, pin it to the top of the chat or copy it. Text you haven't sent stays in the box when you switch chats.
- **Announcements:** admins can pin a post shared with *Everyone* to the top of the feed from the post's ⋯ menu.
- **Admins:** Settings → *Admin · Members*, or the ⋯ menu on someone's profile, to make someone admin or deactivate them. Deactivated people can't use the app any more, and their past messages stay.
- **Install:** Settings → Install the app. On iPhone, use Share → *Add to Home Screen* in Safari.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "Sign-up isn't set up yet" / sign-up fails | `fc-signup` isn't deployed, or was deployed without `--no-verify-jwt`. Redeploy with the command above. |
| "Invite code required" | `FC_INVITE_CODE` is set: ask the admin for the code, or remove the secret. |
| Blank page after deploy | The `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` build variables are missing. Add them and redeploy. |
| "Invalid schema: freechat" or "The schema must be one of the following" | `freechat` isn't in Project Settings → Data API → Exposed schemas. Add it and save. |
| Messages only appear after a refresh | Realtime is off for the project, or the `freechat` tables aren't in the `supabase_realtime` publication. Re-run `schema.sql`; it adds them. The app falls back to refreshing every 20 s until live updates work. |
| Upload fails for large files | Raise the global limit in Storage → Settings to at least 100 MB, then re-run `schema.sql` so the buckets allow 100 MB too. |
| "You can't message … right now" | One of you blocked the other, or they declined your message request. |
| New accounts are public even when *Private* was chosen | `fc-signup` is from an older version. Redeploy it (step 2). |
| Errors such as "column … does not exist" or "Could not find the function freechat.…" | The database is from an older version. Re-run `schema.sql`. |
| No notifications at all | Settings → Notifications → *Send a test*. If nothing appears, the browser is blocked from showing notifications in the computer's settings (Windows: Settings → System → Notifications; Mac: System Settings → Notifications), or Focus / Do not disturb is on. |
| Notifications only while the app is open | Settings shows "On while SayHlo is open". Either `VITE_VAPID_PUBLIC_KEY` is missing from the build, or `fc-push` isn't deployed or has no `FC_VAPID_*` secrets (step 2b). In Brave, also turn on *Use Google services for push messaging*. On iPhone, push only works after *Add to Home Screen*. |
| Forgot a password | Usernames have no email, so there is no reset email. Set a new one in the SQL Editor (see below), then the person can change it in Settings → Change password. |

Set a new password for someone (replace both values):

```sql
update auth.users
   set encrypted_password = extensions.crypt('NewPassword123', extensions.gen_salt('bf'))
 where email = 'their_username@freechat.local';
```

---

## Project layout

```
supabase/schema.sql              "freechat" schema, storage buckets, policies (run once, re-runnable)
supabase/functions/fc-signup     sign-up endpoint (Edge Function)
supabase/functions/fc-push       push notifications for new messages (Edge Function)
scripts/vapid-keys.mjs           makes the key pair for push notifications
src/pages                        Auth, Chats, Feed, Colleagues, Profile, Settings
src/components                   chat, feed and shared UI pieces
src/stores                       app state (auth, chats, feed, team, realtime)
src/lib                          Supabase client, media helpers, config
public/                          icons, manifest, service worker, Cloudflare _headers
```
