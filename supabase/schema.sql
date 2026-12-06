-- =====================================================================
--  SayHlo — database schema for Supabase
--
--  * Safe for a SHARED Supabase project: every table and function lives
--    in its own schema, "freechat", so nothing is added to "public".
--    The only objects outside it are the storage buckets ("fc-" prefix)
--    and their policies on storage.objects ("fc_" prefix). There is NO
--    trigger on auth.users, so other apps that use this project are not
--    affected.
--  * Idempotent: you can run this file again after an update.
--  * An earlier version put the tables in "public" as fc_*. Running this
--    file moves them (with their data) into "freechat" and removes the
--    old public.fc_* functions. See section 0.
--
--  How to run: Supabase Dashboard -> SQL Editor -> New query ->
--              paste this whole file -> Run.
--  Then:       Project Settings -> Data API -> Exposed schemas ->
--              add "freechat" -> Save. The app can't reach it until you do.
-- =====================================================================

begin;

create schema if not exists freechat;

-- ---------------------------------------------------------------------
-- 0. Move an earlier install out of "public"
--    Tables public.fc_x become freechat.x and keep their rows, keys,
--    indexes and grants. The old public.fc_* functions are dropped,
--    which also drops the triggers and policies built on them; the rest
--    of this file creates them again in "freechat".
--    Does nothing when there is no earlier install.
-- ---------------------------------------------------------------------

do $$
declare
  t text;
  f record;
begin
  foreach t in array array[
    'profiles', 'conversations', 'conversation_members', 'messages',
    'posts', 'post_audience', 'post_likes', 'post_comments', 'blocks'
  ] loop
    if to_regclass('public.fc_' || t) is not null then
      if to_regclass('freechat.' || t) is null then
        execute format('alter table public.%I set schema freechat', 'fc_' || t);
        execute format('alter table freechat.%I rename to %I', 'fc_' || t, t);
      else
        raise notice 'public.fc_% was left in place, because freechat.% already exists', t, t;
      end if;
    end if;
  end loop;

  -- only the functions this app created, by exact name
  for f in
    select p.proname, pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname = any (array[
         'fc_is_member', 'fc_is_admin', 'fc_is_conv_member', 'fc_is_conv_admin',
         'fc_is_blocked_between', 'fc_can_send', 'fc_in_post_audience', 'fc_is_post_author',
         'fc_can_view_post', 'fc_try_uuid', 'fc_name', 'fc_profiles_before_insert',
         'fc_message_preview', 'fc_messages_before_insert', 'fc_messages_after_insert',
         'fc_messages_before_update', 'fc_messages_after_update', 'fc_comments_before_insert',
         'fc_my_conversations', 'fc_mark_read', 'fc_get_or_create_direct', 'fc_respond_request',
         'fc_set_block', 'fc_pin_message', 'fc_create_group', 'fc_update_group',
         'fc_add_group_members', 'fc_remove_group_member', 'fc_set_group_role',
         'fc_toggle_reaction', 'fc_heartbeat', 'fc_create_post', 'fc_update_post',
         'fc_pin_post', 'fc_admin_set_member'])
  loop
    execute format('drop function public.%I(%s) cascade', f.proname, f.args);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

create table if not exists freechat.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      text not null,
  full_name     text not null,
  company       text,
  role          text,
  joining_date  date,
  gender        text,
  avatar_path   text,
  bio           text,
  is_admin      boolean not null default false,
  active        boolean not null default true,
  last_seen_at  timestamptz,
  created_at    timestamptz not null default now(),
  constraint fc_profiles_username_format check (
    char_length(username) between 3 and 24 and username ~ '^[a-z0-9]+([._][a-z0-9]+)*$'),
  constraint fc_profiles_full_name_len check (char_length(btrim(full_name)) between 1 and 80),
  constraint fc_profiles_company_len check (company is null or char_length(company) <= 80),
  constraint fc_profiles_role_len check (role is null or char_length(role) <= 80),
  constraint fc_profiles_bio_len check (bio is null or char_length(bio) <= 300),
  constraint fc_profiles_gender_check check (gender is null or gender in ('male', 'female'))
);
create unique index if not exists fc_profiles_username_key on freechat.profiles (username);

create table if not exists freechat.conversations (
  id                   uuid primary key default gen_random_uuid(),
  type                 text not null check (type in ('direct', 'group')),
  title                text check (title is null or char_length(title) <= 80),
  description          text check (description is null or char_length(description) <= 500),
  avatar_path          text,
  direct_key           text unique,
  created_by           uuid references freechat.profiles (id) on delete set null,
  last_message_at      timestamptz not null default now(),
  last_message_preview text,
  last_message_kind    text,
  last_message_sender  uuid,
  created_at           timestamptz not null default now()
);

create table if not exists freechat.conversation_members (
  conversation_id uuid not null references freechat.conversations (id) on delete cascade,
  user_id         uuid not null references freechat.profiles (id) on delete cascade,
  role            text not null default 'member' check (role in ('admin', 'member')),
  last_read_at    timestamptz not null default now(),
  muted           boolean not null default false,
  pinned          boolean not null default false,
  joined_at       timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists fc_conversation_members_user_idx on freechat.conversation_members (user_id);

create table if not exists freechat.messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references freechat.conversations (id) on delete cascade,
  sender_id       uuid references freechat.profiles (id) on delete set null,
  kind            text not null default 'text' check (kind in ('text', 'system')),
  body            text check (body is null or char_length(body) <= 8000),
  attachments     jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  reply_to_id     uuid references freechat.messages (id) on delete set null,
  reactions       jsonb not null default '{}'::jsonb check (jsonb_typeof(reactions) = 'object'),
  has_attachments boolean generated always as (jsonb_array_length(attachments) > 0) stored,
  edited_at       timestamptz,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  constraint fc_messages_not_empty check (
    kind = 'system' or deleted_at is not null
    or (body is not null and char_length(body) > 0)
    or jsonb_array_length(attachments) > 0)
);
create index if not exists fc_messages_conv_created_idx on freechat.messages (conversation_id, created_at desc);
create index if not exists fc_messages_conv_media_idx on freechat.messages (conversation_id, created_at desc) where has_attachments;

create table if not exists freechat.posts (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references freechat.profiles (id) on delete cascade,
  body        text check (body is null or char_length(body) <= 5000),
  media       jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array'),
  visibility  text not null default 'everyone' check (visibility in ('everyone', 'selected', 'private')),
  edited_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists fc_posts_created_idx on freechat.posts (created_at desc);
create index if not exists fc_posts_author_idx on freechat.posts (author_id, created_at desc);

create table if not exists freechat.post_audience (
  post_id uuid not null references freechat.posts (id) on delete cascade,
  user_id uuid not null references freechat.profiles (id) on delete cascade,
  primary key (post_id, user_id)
);
create index if not exists fc_post_audience_user_idx on freechat.post_audience (user_id);

create table if not exists freechat.post_likes (
  post_id    uuid not null references freechat.posts (id) on delete cascade,
  user_id    uuid not null references freechat.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists freechat.post_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references freechat.posts (id) on delete cascade,
  author_id  uuid not null references freechat.profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists fc_post_comments_post_idx on freechat.post_comments (post_id, created_at);

-- people you have blocked (they can't message you or add you to groups)
create table if not exists freechat.blocks (
  blocker_id uuid not null references freechat.profiles (id) on delete cascade,
  blocked_id uuid not null references freechat.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint fc_blocks_not_self check (blocker_id <> blocked_id)
);
create index if not exists fc_blocks_blocked_idx on freechat.blocks (blocked_id);

-- browsers that asked for push notifications (alerts while the app is closed).
-- Only reachable through the functions below and the fc-push Edge Function.
create table if not exists freechat.push_subscriptions (
  endpoint     text primary key,
  user_id      uuid not null references freechat.profiles (id) on delete cascade,
  p256dh       text not null,
  auth         text not null,
  show_preview boolean not null default true,
  user_agent   text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists fc_push_subscriptions_user_idx on freechat.push_subscriptions (user_id);

-- messages already announced by push, so a retry never alerts twice (kept for a day)
create table if not exists freechat.push_log (
  message_id uuid primary key,
  created_at timestamptz not null default now()
);
create index if not exists fc_push_log_created_idx on freechat.push_log (created_at);

-- ---------------------------------------------------------------------
-- 1b. Columns added in later versions (safe on new and existing installs)
-- ---------------------------------------------------------------------

-- private accounts: others send a message request that has to be accepted
alter table freechat.profiles add column if not exists is_private boolean not null default false;
-- availability shown to the team: active / away / do not disturb
alter table freechat.profiles add column if not exists presence text not null default 'active';
-- short custom status, e.g. "In a meeting"
alter table freechat.profiles add column if not exists status_text text;

-- active = in the chat, pending = message request / group invite not answered yet,
-- declined = (direct chats only) the request was declined
alter table freechat.conversation_members add column if not exists state text not null default 'active';
alter table freechat.conversation_members add column if not exists invited_by uuid references freechat.profiles (id) on delete set null;

-- delivery receipts: the newest message this person's app has received (double grey tick);
-- last_read_at is the newest one they have seen (blue ticks)
alter table freechat.conversation_members add column if not exists last_delivered_at timestamptz;
update freechat.conversation_members set last_delivered_at = last_read_at where last_delivered_at is null;
alter table freechat.conversation_members alter column last_delivered_at set default now();
alter table freechat.conversation_members alter column last_delivered_at set not null;

-- one pinned message per chat
alter table freechat.conversations add column if not exists pinned_message_id uuid;
alter table freechat.conversations add column if not exists pinned_by uuid references freechat.profiles (id) on delete set null;
alter table freechat.conversations add column if not exists pinned_at timestamptz;
-- bumped when someone in a direct chat blocks/unblocks, so both apps refresh it live
alter table freechat.conversations add column if not exists block_changed_at timestamptz;

alter table freechat.messages add column if not exists forwarded boolean not null default false;

-- admins can pin announcements to the top of the feed
alter table freechat.posts add column if not exists pinned_at timestamptz;
create index if not exists fc_posts_pinned_idx on freechat.posts (pinned_at desc) where pinned_at is not null;

do $$
begin
  begin
    alter table freechat.profiles add constraint fc_profiles_presence_check check (presence in ('active', 'away', 'dnd'));
  exception when duplicate_object then null;
  end;
  begin
    alter table freechat.profiles add constraint fc_profiles_status_text_len check (status_text is null or char_length(status_text) <= 80);
  exception when duplicate_object then null;
  end;
  begin
    alter table freechat.conversation_members add constraint fc_members_state_check check (state in ('active', 'pending', 'declined'));
  exception when duplicate_object then null;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 2. Helper functions (SECURITY DEFINER so policies don't recurse)
-- ---------------------------------------------------------------------

create or replace function freechat.is_member()
returns boolean language sql stable security definer set search_path = freechat as $$
  select exists (select 1 from freechat.profiles where id = auth.uid() and active);
$$;

create or replace function freechat.is_admin()
returns boolean language sql stable security definer set search_path = freechat as $$
  select exists (select 1 from freechat.profiles where id = auth.uid() and active and is_admin);
$$;

create or replace function freechat.is_conv_member(p_conv uuid)
returns boolean language sql stable security definer set search_path = freechat as $$
  select exists (
    select 1
    from freechat.conversation_members m
    join freechat.profiles p on p.id = m.user_id and p.active
    where m.conversation_id = p_conv and m.user_id = auth.uid()
  );
$$;

create or replace function freechat.is_conv_admin(p_conv uuid)
returns boolean language sql stable security definer set search_path = freechat as $$
  select exists (
    select 1
    from freechat.conversation_members m
    join freechat.profiles p on p.id = m.user_id and p.active
    where m.conversation_id = p_conv and m.user_id = auth.uid() and m.role = 'admin' and m.state = 'active'
  );
$$;

create or replace function freechat.is_blocked_between(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = freechat as $$
  select exists (
    select 1 from freechat.blocks b
     where (b.blocker_id = p_a and b.blocked_id = p_b)
        or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

-- Can I post in this chat right now? I must have joined (not a pending request), and in a
-- direct chat the other person must not have declined the request or blocked either way.
create or replace function freechat.can_send(p_conv uuid)
returns boolean language sql stable security definer set search_path = freechat as $$
  select exists (
    select 1
      from freechat.conversation_members me
      join freechat.profiles p on p.id = me.user_id and p.active
      join freechat.conversations c on c.id = me.conversation_id
     where me.conversation_id = p_conv
       and me.user_id = auth.uid()
       and me.state = 'active'
       and (c.type = 'group' or not exists (
             select 1 from freechat.conversation_members o
              where o.conversation_id = p_conv
                and o.user_id <> me.user_id
                and (o.state = 'declined' or freechat.is_blocked_between(me.user_id, o.user_id))))
  );
$$;

create or replace function freechat.in_post_audience(p_post uuid)
returns boolean language sql stable security definer set search_path = freechat as $$
  select exists (select 1 from freechat.post_audience where post_id = p_post and user_id = auth.uid());
$$;

create or replace function freechat.is_post_author(p_post uuid)
returns boolean language sql stable security definer set search_path = freechat as $$
  select exists (select 1 from freechat.posts where id = p_post and author_id = auth.uid());
$$;

create or replace function freechat.can_view_post(p_post uuid)
returns boolean language sql stable security definer set search_path = freechat as $$
  select freechat.is_member() and exists (
    select 1 from freechat.posts p
    where p.id = p_post
      and (
        p.author_id = auth.uid()
        or p.visibility = 'everyone'
        or (p.visibility = 'selected' and exists (
              select 1 from freechat.post_audience a where a.post_id = p.id and a.user_id = auth.uid()))
      )
  );
$$;

create or replace function freechat.try_uuid(p text)
returns uuid language sql immutable as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end;
$$;

create or replace function freechat.display_name(p_user uuid)
returns text language sql stable security definer set search_path = freechat as $$
  select coalesce((select full_name from freechat.profiles where id = p_user), 'Someone');
$$;

-- ---------------------------------------------------------------------
-- 3. Triggers
-- ---------------------------------------------------------------------

-- The very first person to create an account becomes the app admin.
create or replace function freechat.profiles_before_insert()
returns trigger language plpgsql security definer set search_path = freechat as $$
begin
  new.username := lower(btrim(new.username));
  new.full_name := btrim(new.full_name);
  if not exists (select 1 from freechat.profiles) then
    new.is_admin := true;
  end if;
  return new;
end $$;

drop trigger if exists fc_profiles_before_insert on freechat.profiles;
create trigger fc_profiles_before_insert before insert on freechat.profiles
  for each row execute function freechat.profiles_before_insert();

create or replace function freechat.message_preview(p_body text, p_attachments jsonb, p_kind text, out preview text, out kind text)
language plpgsql immutable as $$
declare
  v_n int := jsonb_array_length(coalesce(p_attachments, '[]'::jsonb));
  v_first text;
begin
  if p_kind = 'system' then
    preview := p_body; kind := 'system'; return;
  end if;
  if v_n > 0 then
    v_first := coalesce(p_attachments -> 0 ->> 'kind', 'file');
  end if;
  if p_body is not null and char_length(p_body) > 0 then
    preview := left(regexp_replace(p_body, '\s+', ' ', 'g'), 160);
    kind := coalesce(v_first, 'text');
    return;
  end if;
  kind := coalesce(v_first, 'text');
  preview := case v_first
    when 'image' then case when v_n > 1 then v_n || ' photos' else 'Photo' end
    when 'video' then 'Video'
    when 'audio' then 'Voice message'
    else coalesce(p_attachments -> 0 ->> 'name', 'File')
  end;
end $$;

create or replace function freechat.messages_before_insert()
returns trigger language plpgsql security definer set search_path = freechat as $$
declare
  v_item jsonb;
  v_prefix text;
begin
  new.created_at := clock_timestamp();
  if new.body is not null then
    new.body := regexp_replace(new.body, '^\s+|\s+$', '', 'g');
    if new.body = '' then new.body := null; end if;
  end if;
  new.reactions := '{}'::jsonb;
  new.edited_at := null;
  new.deleted_at := null;
  if new.kind = 'text' then
    if jsonb_array_length(new.attachments) > 10 then
      raise exception 'You can send up to 10 files at once';
    end if;
    v_prefix := new.conversation_id::text || '/' || coalesce(new.sender_id::text, '-') || '/';
    for v_item in select * from jsonb_array_elements(new.attachments) loop
      if jsonb_typeof(v_item) <> 'object'
         or coalesce(v_item ->> 'path', '') not like v_prefix || '%'
         or coalesce(v_item ->> 'kind', '') not in ('image', 'video', 'audio', 'file')
         or (v_item ->> 'poster' is not null and (v_item ->> 'poster') not like v_prefix || '%')
      then
        raise exception 'Invalid attachment';
      end if;
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists fc_messages_before_insert on freechat.messages;
create trigger fc_messages_before_insert before insert on freechat.messages
  for each row execute function freechat.messages_before_insert();

create or replace function freechat.messages_after_insert()
returns trigger language plpgsql security definer set search_path = freechat as $$
declare
  v record;
begin
  select * into v from freechat.message_preview(new.body, new.attachments, new.kind);
  update freechat.conversations
     set last_message_at = new.created_at,
         last_message_preview = v.preview,
         last_message_kind = v.kind,
         last_message_sender = new.sender_id
   where id = new.conversation_id;
  if new.sender_id is not null then
    update freechat.conversation_members
       set last_read_at = greatest(last_read_at, new.created_at),
           last_delivered_at = greatest(last_delivered_at, new.created_at)
     where conversation_id = new.conversation_id
       and user_id = new.sender_id
       and (last_read_at < new.created_at or last_delivered_at < new.created_at);
  end if;
  return null;
end $$;

drop trigger if exists fc_messages_after_insert on freechat.messages;
create trigger fc_messages_after_insert after insert on freechat.messages
  for each row execute function freechat.messages_after_insert();

create or replace function freechat.messages_before_update()
returns trigger language plpgsql security definer set search_path = freechat as $$
begin
  -- immutable columns
  new.id := old.id;
  new.conversation_id := old.conversation_id;
  new.sender_id := old.sender_id;
  new.kind := old.kind;
  new.created_at := old.created_at;
  new.reply_to_id := old.reply_to_id;

  if old.deleted_at is not null then
    -- a deleted message stays deleted
    new.deleted_at := old.deleted_at;
    new.body := null;
    new.attachments := '[]'::jsonb;
    new.reactions := '{}'::jsonb;
  elsif new.deleted_at is not null then
    new.deleted_at := now();
    new.body := null;
    new.attachments := '[]'::jsonb;
    new.reactions := '{}'::jsonb;
  else
    if new.body is not null then
      new.body := regexp_replace(new.body, '^\s+|\s+$', '', 'g');
      if new.body = '' then new.body := null; end if;
    end if;
    new.attachments := old.attachments;
    if new.body is distinct from old.body then
      new.edited_at := now();
    else
      new.edited_at := old.edited_at;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists fc_messages_before_update on freechat.messages;
create trigger fc_messages_before_update before update on freechat.messages
  for each row execute function freechat.messages_before_update();

-- keep the chat-list preview right when the latest message is edited/deleted
create or replace function freechat.messages_after_update()
returns trigger language plpgsql security definer set search_path = freechat as $$
declare
  v record;
begin
  if new.body is not distinct from old.body and new.deleted_at is not distinct from old.deleted_at then
    return null;
  end if;
  if new.deleted_at is not null then
    update freechat.conversations
       set last_message_preview = 'Message deleted', last_message_kind = 'deleted'
     where id = new.conversation_id and last_message_at = new.created_at;
    -- a deleted message can't stay pinned
    update freechat.conversations
       set pinned_message_id = null, pinned_by = null, pinned_at = null
     where id = new.conversation_id and pinned_message_id = new.id;
  else
    select * into v from freechat.message_preview(new.body, new.attachments, new.kind);
    update freechat.conversations
       set last_message_preview = v.preview, last_message_kind = v.kind
     where id = new.conversation_id and last_message_at = new.created_at;
  end if;
  return null;
end $$;

drop trigger if exists fc_messages_after_update on freechat.messages;
create trigger fc_messages_after_update after update on freechat.messages
  for each row execute function freechat.messages_after_update();

create or replace function freechat.comments_before_insert()
returns trigger language plpgsql as $$
begin
  new.body := regexp_replace(new.body, '^\s+|\s+$', '', 'g');
  new.created_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists fc_comments_before_insert on freechat.post_comments;
create trigger fc_comments_before_insert before insert on freechat.post_comments
  for each row execute function freechat.comments_before_insert();

-- ---------------------------------------------------------------------
-- 4. RPC functions used by the app
-- ---------------------------------------------------------------------

-- the result columns changed in this version, so the old function is replaced
drop function if exists freechat.my_conversations();
create function freechat.my_conversations()
returns table (
  id uuid, type text, title text, description text, avatar_path text, created_by uuid,
  last_message_at timestamptz, last_message_preview text, last_message_kind text,
  last_message_sender uuid, created_at timestamptz,
  my_role text, muted boolean, pinned boolean, last_read_at timestamptz,
  unread_count integer, member_ids uuid[],
  my_state text, invited_by uuid, pending_ids uuid[], peer_state text,
  can_send boolean, blocked_by_me boolean,
  pinned_message_id uuid, pinned_by uuid, pinned_at timestamptz, block_changed_at timestamptz,
  last_delivered_at timestamptz
)
language sql stable security definer set search_path = freechat as $$
  select c.id, c.type, c.title, c.description, c.avatar_path, c.created_by,
         c.last_message_at, c.last_message_preview, c.last_message_kind,
         c.last_message_sender, c.created_at,
         me.role, me.muted, me.pinned, me.last_read_at,
         (select count(*)::int
            from freechat.messages m
           where m.conversation_id = c.id
             and m.created_at > me.last_read_at
             and m.sender_id is distinct from me.user_id
             and m.kind = 'text'
             and m.deleted_at is null),
         array(select cm.user_id
                 from freechat.conversation_members cm
                where cm.conversation_id = c.id
                order by cm.joined_at),
         me.state,
         me.invited_by,
         array(select cm.user_id
                 from freechat.conversation_members cm
                where cm.conversation_id = c.id and cm.state = 'pending'),
         case when c.type = 'direct' then
           (select o.state from freechat.conversation_members o
             where o.conversation_id = c.id and o.user_id <> me.user_id limit 1)
         end,
         freechat.can_send(c.id),
         case when c.type = 'direct' then exists (
           select 1 from freechat.conversation_members o
             join freechat.blocks b on b.blocker_id = me.user_id and b.blocked_id = o.user_id
            where o.conversation_id = c.id and o.user_id <> me.user_id)
         else false end,
         c.pinned_message_id, c.pinned_by, c.pinned_at, c.block_changed_at,
         me.last_delivered_at
    from freechat.conversation_members me
    join freechat.conversations c on c.id = me.conversation_id
   where me.user_id = auth.uid()
     and me.state <> 'declined'
     and freechat.is_member()
   order by c.last_message_at desc;
$$;

create or replace function freechat.mark_read(p_conv uuid)
returns void language plpgsql security definer set search_path = freechat as $$
declare
  v_ts timestamptz;
begin
  select max(created_at) into v_ts from freechat.messages where conversation_id = p_conv;
  if v_ts is null then return; end if;
  -- people looking at a message request don't send read receipts until they accept
  update freechat.conversation_members
     set last_read_at = v_ts,
         last_delivered_at = greatest(last_delivered_at, v_ts)
   where conversation_id = p_conv and user_id = auth.uid() and state = 'active' and last_read_at < v_ts;
end $$;

-- "My app has received everything up to now" (double ticks for the senders). Called when a
-- message arrives live and whenever the app loads the chat list, e.g. after being offline.
-- p_conv = null marks every chat. Requests count too: their messages did reach this device.
create or replace function freechat.mark_delivered(p_conv uuid default null)
returns void language plpgsql security definer set search_path = freechat as $$
begin
  if not freechat.is_member() then return; end if;
  update freechat.conversation_members m
     set last_delivered_at = c.last_message_at
    from freechat.conversations c
   where c.id = m.conversation_id
     and m.user_id = auth.uid()
     and m.state <> 'declined'
     and (p_conv is null or m.conversation_id = p_conv)
     and m.last_delivered_at < c.last_message_at;
end $$;

-- Opens (or starts) the direct chat with someone. Messaging a PRIVATE account starts
-- a message request: they see it under Requests and decide whether to accept.
create or replace function freechat.get_or_create_direct(p_other uuid)
returns uuid language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_key text;
  v_id uuid;
  v_private boolean;
begin
  if not freechat.is_member() then raise exception 'Not allowed'; end if;
  if p_other is null or p_other = v_me then raise exception 'Choose someone else to chat with'; end if;
  select is_private into v_private from freechat.profiles where id = p_other and active;
  if not found then
    raise exception 'This person is not available';
  end if;
  v_key := least(v_me::text, p_other::text) || ':' || greatest(v_me::text, p_other::text);
  select id into v_id from freechat.conversations where direct_key = v_key;
  if v_id is null then
    if exists (select 1 from freechat.blocks where blocker_id = p_other and blocked_id = v_me) then
      raise exception 'You can''t message this person';
    end if;
    insert into freechat.conversations (type, direct_key, created_by)
    values ('direct', v_key, v_me)
    on conflict (direct_key) do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from freechat.conversations where direct_key = v_key;
    end if;
  end if;
  -- starting the chat yourself counts as accepting it (e.g. a request you declined earlier)
  insert into freechat.conversation_members (conversation_id, user_id, state)
  values (v_id, v_me, 'active')
  on conflict (conversation_id, user_id) do update
    set state = 'active'
    where freechat.conversation_members.state <> 'active';
  insert into freechat.conversation_members (conversation_id, user_id, state, invited_by)
  values (v_id, p_other, case when v_private then 'pending' else 'active' end, v_me)
  on conflict do nothing;
  return v_id;
end $$;

-- Answer a message request or group invite.
create or replace function freechat.respond_request(p_conv uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_state text;
  v_type text;
  v_ts timestamptz;
begin
  select m.state, c.type into v_state, v_type
    from freechat.conversation_members m
    join freechat.conversations c on c.id = m.conversation_id
   where m.conversation_id = p_conv and m.user_id = v_me;
  if not found or not freechat.is_member() then raise exception 'Request not found'; end if;
  if v_state = 'active' then return; end if;

  if p_accept then
    select max(created_at) into v_ts from freechat.messages where conversation_id = p_conv;
    update freechat.conversation_members
       set state = 'active',
           last_read_at = greatest(last_read_at, coalesce(v_ts, now())),
           last_delivered_at = greatest(last_delivered_at, coalesce(v_ts, now()))
     where conversation_id = p_conv and user_id = v_me;
    if v_type = 'group' then
      insert into freechat.messages (conversation_id, sender_id, kind, body)
      values (p_conv, v_me, 'system', freechat.display_name(v_me) || ' joined the group');
    end if;
  elsif v_type = 'group' then
    -- declining a group invite simply removes you from it
    delete from freechat.conversation_members where conversation_id = p_conv and user_id = v_me;
  else
    update freechat.conversation_members set state = 'declined'
     where conversation_id = p_conv and user_id = v_me;
  end if;
end $$;

-- Block / unblock someone. Blocking also declines a pending request from them.
create or replace function freechat.set_block(p_user uuid, p_block boolean)
returns void language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_conv uuid;
begin
  if not freechat.is_member() then raise exception 'Not allowed'; end if;
  if p_user is null or p_user = v_me then raise exception 'You can''t block yourself'; end if;
  if not exists (select 1 from freechat.profiles where id = p_user) then raise exception 'User not found'; end if;

  if p_block then
    insert into freechat.blocks (blocker_id, blocked_id) values (v_me, p_user) on conflict do nothing;
  else
    delete from freechat.blocks where blocker_id = v_me and blocked_id = p_user;
  end if;

  select c.id into v_conv from freechat.conversations c
   where c.direct_key = least(v_me::text, p_user::text) || ':' || greatest(v_me::text, p_user::text);
  if v_conv is not null then
    if p_block then
      update freechat.conversation_members set state = 'declined'
       where conversation_id = v_conv and user_id = v_me and state = 'pending';
    end if;
    -- both people's apps watch this and refresh the chat right away
    update freechat.conversations set block_changed_at = now() where id = v_conv;
  end if;
end $$;

-- Pin (or unpin) one message at the top of a chat.
create or replace function freechat.pin_message(p_message uuid, p_pin boolean)
returns void language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_conv uuid;
begin
  select conversation_id into v_conv from freechat.messages
   where id = p_message and kind = 'text' and deleted_at is null;
  if v_conv is null or not freechat.can_send(v_conv) then raise exception 'Message not found'; end if;
  if p_pin then
    update freechat.conversations
       set pinned_message_id = p_message, pinned_by = v_me, pinned_at = now()
     where id = v_conv and pinned_message_id is distinct from p_message;
    if found then
      insert into freechat.messages (conversation_id, sender_id, kind, body)
      values (v_conv, v_me, 'system', freechat.display_name(v_me) || ' pinned a message');
    end if;
  else
    update freechat.conversations
       set pinned_message_id = null, pinned_by = null, pinned_at = null
     where id = v_conv and pinned_message_id = p_message;
  end if;
end $$;

create or replace function freechat.create_group(
  p_title text, p_member_ids uuid[], p_description text default null, p_avatar_path text default null)
returns uuid language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if not freechat.is_member() then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'Group name is required'; end if;
  insert into freechat.conversations (type, title, description, avatar_path, created_by)
  values ('group', left(btrim(p_title), 80),
          nullif(left(btrim(coalesce(p_description, '')), 500), ''),
          nullif(p_avatar_path, ''), v_me)
  returning id into v_id;
  insert into freechat.conversation_members (conversation_id, user_id, role) values (v_id, v_me, 'admin');
  -- private accounts get an invite they can accept or decline; people who blocked you are skipped
  insert into freechat.conversation_members (conversation_id, user_id, role, state, invited_by)
  select v_id, p.id, 'member', case when p.is_private then 'pending' else 'active' end, v_me
    from freechat.profiles p
   where p.id = any (coalesce(p_member_ids, '{}'::uuid[])) and p.active and p.id <> v_me
     and not exists (select 1 from freechat.blocks b where b.blocker_id = p.id and b.blocked_id = v_me)
  on conflict do nothing;
  insert into freechat.messages (conversation_id, sender_id, kind, body)
  values (v_id, v_me, 'system', freechat.display_name(v_me) || ' created the group');
  return v_id;
end $$;

create or replace function freechat.update_group(
  p_conv uuid, p_title text, p_description text default null, p_avatar_path text default null)
returns void language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_old freechat.conversations;
  v_title text := left(btrim(coalesce(p_title, '')), 80);
  v_avatar text := nullif(p_avatar_path, '');
begin
  if not freechat.is_conv_admin(p_conv) then raise exception 'Only group admins can edit the group'; end if;
  select * into v_old from freechat.conversations where id = p_conv and type = 'group';
  if not found then raise exception 'Group not found'; end if;
  if v_title = '' then raise exception 'Group name is required'; end if;
  update freechat.conversations
     set title = v_title,
         description = nullif(left(btrim(coalesce(p_description, '')), 500), ''),
         avatar_path = v_avatar
   where id = p_conv;
  if v_old.title is distinct from v_title then
    insert into freechat.messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system', freechat.display_name(v_me) || ' renamed the group to "' || v_title || '"');
  end if;
  if v_old.avatar_path is distinct from v_avatar then
    insert into freechat.messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system', freechat.display_name(v_me) ||
            case when v_avatar is null then ' removed the group photo' else ' changed the group photo' end);
  end if;
end $$;

create or replace function freechat.add_group_members(p_conv uuid, p_member_ids uuid[])
returns void language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_added uuid[];
  v_invited uuid[];
  v_names text;
begin
  if not freechat.is_conv_admin(p_conv) then raise exception 'Only group admins can add people'; end if;
  if not exists (select 1 from freechat.conversations where id = p_conv and type = 'group') then
    raise exception 'Group not found';
  end if;
  with ins as (
    insert into freechat.conversation_members (conversation_id, user_id, role, state, invited_by)
    select p_conv, p.id, 'member', case when p.is_private then 'pending' else 'active' end, v_me
      from freechat.profiles p
     where p.id = any (coalesce(p_member_ids, '{}'::uuid[])) and p.active
       and not exists (select 1 from freechat.blocks b where b.blocker_id = p.id and b.blocked_id = v_me)
    on conflict do nothing
    returning user_id, state
  )
  select array_agg(user_id) filter (where state = 'active'),
         array_agg(user_id) filter (where state = 'pending')
    into v_added, v_invited
    from ins;
  if v_added is not null then
    select string_agg(full_name, ', ' order by full_name) into v_names
      from freechat.profiles where id = any (v_added);
    insert into freechat.messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system', freechat.display_name(v_me) || ' added ' || v_names);
  end if;
  if v_invited is not null then
    select string_agg(full_name, ', ' order by full_name) into v_names
      from freechat.profiles where id = any (v_invited);
    insert into freechat.messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system', freechat.display_name(v_me) || ' invited ' || v_names);
  end if;
end $$;

create or replace function freechat.remove_group_member(p_conv uuid, p_user uuid)
returns void language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_left int;
  v_state text;
begin
  if p_user is null then raise exception 'Nobody to remove'; end if;
  if not exists (select 1 from freechat.conversations where id = p_conv and type = 'group') then
    raise exception 'Group not found';
  end if;
  if p_user <> v_me and not freechat.is_conv_admin(p_conv) then
    raise exception 'Only group admins can remove people';
  end if;
  if p_user = v_me and not freechat.is_conv_member(p_conv) then
    raise exception 'You are not in this group';
  end if;
  delete from freechat.conversation_members where conversation_id = p_conv and user_id = p_user
  returning state into v_state;
  if not found then return; end if;

  -- invites that nobody accepted don't keep a group alive
  select count(*) into v_left from freechat.conversation_members where conversation_id = p_conv and state = 'active';
  if v_left = 0 then
    delete from freechat.conversations where id = p_conv;
    return;
  end if;

  if not exists (select 1 from freechat.conversation_members
                  where conversation_id = p_conv and role = 'admin' and state = 'active') then
    update freechat.conversation_members set role = 'admin'
     where conversation_id = p_conv
       and user_id = (select user_id from freechat.conversation_members
                       where conversation_id = p_conv and state = 'active' order by joined_at limit 1);
  end if;

  -- cancelling an invite that was never accepted is not announced
  if v_state = 'active' then
    insert into freechat.messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system',
            case when p_user = v_me then freechat.display_name(v_me) || ' left the group'
                 else freechat.display_name(v_me) || ' removed ' || freechat.display_name(p_user) end);
  end if;
end $$;

create or replace function freechat.set_group_role(p_conv uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = freechat as $$
begin
  if not freechat.is_conv_admin(p_conv) then raise exception 'Only group admins can change roles'; end if;
  if p_role not in ('admin', 'member') then raise exception 'Invalid role'; end if;
  update freechat.conversation_members set role = p_role
   where conversation_id = p_conv and user_id = p_user and state = 'active';
  if not found then raise exception 'Only people who joined the group can be admins'; end if;
  if not exists (select 1 from freechat.conversation_members
                  where conversation_id = p_conv and role = 'admin' and state = 'active') then
    raise exception 'A group needs at least one admin';
  end if;
end $$;

-- one reaction per person per message; same emoji again removes it
create or replace function freechat.toggle_reaction(p_message uuid, p_emoji text)
returns jsonb language plpgsql security definer set search_path = freechat as $$
declare
  v_uid text := auth.uid()::text;
  v_conv uuid;
  v_reactions jsonb;
  v_had boolean;
  v_keys text[];
  k text;
begin
  if p_emoji is null or char_length(p_emoji) = 0 or char_length(p_emoji) > 16 then
    raise exception 'Invalid reaction';
  end if;
  select conversation_id, reactions into v_conv, v_reactions
    from freechat.messages
   where id = p_message and deleted_at is null and kind = 'text'
   for update;
  if v_conv is null or not freechat.can_send(v_conv) then
    raise exception 'Message not found';
  end if;
  v_had := coalesce((v_reactions -> p_emoji) ? v_uid, false);
  select array_agg(key) into v_keys from jsonb_object_keys(v_reactions) as key;
  foreach k in array coalesce(v_keys, '{}'::text[]) loop
    v_reactions := jsonb_set(v_reactions, array[k], (v_reactions -> k) - v_uid);
    if jsonb_array_length(v_reactions -> k) = 0 then
      v_reactions := v_reactions - k;
    end if;
  end loop;
  if not v_had then
    v_reactions := jsonb_set(v_reactions, array[p_emoji],
                             coalesce(v_reactions -> p_emoji, '[]'::jsonb) || to_jsonb(v_uid));
  end if;
  update freechat.messages set reactions = v_reactions where id = p_message;
  return v_reactions;
end $$;

create or replace function freechat.heartbeat()
returns void language sql security definer set search_path = freechat as $$
  update freechat.profiles set last_seen_at = now() where id = auth.uid();
$$;

create or replace function freechat.create_post(
  p_id uuid, p_body text, p_media jsonb, p_visibility text, p_audience uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_body text := nullif(regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g'), '');
  v_media jsonb := coalesce(p_media, '[]'::jsonb);
  v_prefix text;
  v_item jsonb;
begin
  if not freechat.is_member() then raise exception 'Not allowed'; end if;
  if p_visibility is null or p_visibility not in ('everyone', 'selected', 'private') then
    raise exception 'Invalid visibility';
  end if;
  if jsonb_typeof(v_media) <> 'array' or jsonb_array_length(v_media) > 10 then
    raise exception 'You can add up to 10 photos or videos';
  end if;
  if v_body is null and jsonb_array_length(v_media) = 0 then
    raise exception 'Write something or add a photo or video';
  end if;
  if v_body is not null and char_length(v_body) > 5000 then raise exception 'Post is too long'; end if;
  v_prefix := v_me::text || '/' || v_id::text || '/';
  for v_item in select * from jsonb_array_elements(v_media) loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item ->> 'path', '') not like v_prefix || '%'
       or coalesce(v_item ->> 'kind', '') not in ('image', 'video')
       or (v_item ->> 'poster' is not null and (v_item ->> 'poster') not like v_prefix || '%')
    then
      raise exception 'Invalid media';
    end if;
  end loop;

  insert into freechat.posts (id, author_id, body, media, visibility)
  values (v_id, v_me, v_body, v_media, p_visibility);

  if p_visibility = 'selected' then
    insert into freechat.post_audience (post_id, user_id)
    select v_id, p.id from freechat.profiles p
     where p.id = any (coalesce(p_audience, '{}'::uuid[])) and p.active and p.id <> v_me
    on conflict do nothing;
    if not found then raise exception 'Choose at least one person to share with'; end if;
  end if;
  return v_id;
end $$;

create or replace function freechat.update_post(
  p_id uuid, p_body text, p_visibility text, p_audience uuid[] default '{}')
returns void language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
  v_post freechat.posts;
  v_body text := nullif(regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g'), '');
begin
  select * into v_post from freechat.posts where id = p_id;
  if not found or v_post.author_id <> v_me or not freechat.is_member() then
    raise exception 'Post not found';
  end if;
  if p_visibility is null or p_visibility not in ('everyone', 'selected', 'private') then
    raise exception 'Invalid visibility';
  end if;
  if v_body is null and jsonb_array_length(v_post.media) = 0 then
    raise exception 'A post needs some text or media';
  end if;
  if v_body is not null and char_length(v_body) > 5000 then raise exception 'Post is too long'; end if;
  update freechat.posts
     set body = v_body,
         visibility = p_visibility,
         edited_at = case when body is distinct from v_body then now() else edited_at end,
         -- only posts for everyone can stay pinned to the top of the feed
         pinned_at = case when p_visibility = 'everyone' then pinned_at end
   where id = p_id;
  delete from freechat.post_audience where post_id = p_id;
  if p_visibility = 'selected' then
    insert into freechat.post_audience (post_id, user_id)
    select p_id, p.id from freechat.profiles p
     where p.id = any (coalesce(p_audience, '{}'::uuid[])) and p.active and p.id <> v_me
    on conflict do nothing;
    if not found then raise exception 'Choose at least one person to share with'; end if;
  end if;
end $$;

-- admins pin important posts (for everyone) to the top of the feed
create or replace function freechat.pin_post(p_post uuid, p_pin boolean)
returns void language plpgsql security definer set search_path = freechat as $$
begin
  if not freechat.is_admin() then raise exception 'Only admins can pin posts'; end if;
  if p_pin then
    update freechat.posts set pinned_at = now() where id = p_post and visibility = 'everyone';
    if not found then raise exception 'Only posts shared with everyone can be pinned'; end if;
  else
    update freechat.posts set pinned_at = null where id = p_post;
  end if;
end $$;

-- admins can deactivate / reactivate accounts and grant admin rights
create or replace function freechat.admin_set_member(p_user uuid, p_active boolean default null, p_is_admin boolean default null)
returns void language plpgsql security definer set search_path = freechat as $$
begin
  if not freechat.is_admin() then raise exception 'Only admins can do this'; end if;
  if p_user = auth.uid() and (p_active is false or p_is_admin is false) then
    raise exception 'You cannot deactivate or demote yourself';
  end if;
  update freechat.profiles
     set active = coalesce(p_active, active),
         is_admin = coalesce(p_is_admin, is_admin)
   where id = p_user;
  if not found then raise exception 'User not found'; end if;
end $$;

-- Push notifications: this browser wants alerts for the signed-in person. A browser has
-- one endpoint, so signing in as someone else on it moves the endpoint to them.
create or replace function freechat.save_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text, p_show_preview boolean default true, p_user_agent text default null)
returns void language plpgsql security definer set search_path = freechat as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not freechat.is_member() then raise exception 'Not allowed'; end if;
  if p_endpoint is null or p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000
     or coalesce(char_length(p_p256dh), 0) not between 80 and 120
     or coalesce(char_length(p_auth), 0) not between 16 and 40 then
    raise exception 'Invalid push subscription';
  end if;
  insert into freechat.push_subscriptions (endpoint, user_id, p256dh, auth, show_preview, user_agent)
  values (p_endpoint, v_me, p_p256dh, p_auth, coalesce(p_show_preview, true), left(p_user_agent, 300))
  on conflict (endpoint) do update
     set user_id = excluded.user_id,
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         show_preview = excluded.show_preview,
         user_agent = excluded.user_agent,
         updated_at = now();
  -- keep the 10 most recently used browsers per person
  delete from freechat.push_subscriptions s
   where s.user_id = v_me
     and s.endpoint not in (
       select s2.endpoint from freechat.push_subscriptions s2
        where s2.user_id = v_me order by s2.updated_at desc limit 10);
end $$;

create or replace function freechat.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = freechat as $$
  delete from freechat.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Who gets a push for a new message, and where to send it. Only the fc-push Edge Function
-- (service role) may call this. Each message is announced once, only within 10 minutes of
-- being sent, and never to people who muted the chat, are on Do not disturb, blocked the
-- sender, or already read it. Pending members only hear about direct message requests.
create or replace function freechat.push_targets(p_message uuid, p_sender uuid)
returns table (endpoint text, p256dh text, auth text, show_preview boolean, user_id uuid, request boolean, unread integer)
language plpgsql security definer set search_path = freechat as $$
#variable_conflict use_column
declare
  v_msg freechat.messages;
begin
  select * into v_msg from freechat.messages m where m.id = p_message;
  if not found
     or v_msg.sender_id is distinct from p_sender
     or v_msg.kind <> 'text'
     or v_msg.deleted_at is not null
     or v_msg.created_at < now() - interval '10 minutes' then
    return;
  end if;

  insert into freechat.push_log (message_id) values (p_message) on conflict do nothing;
  if not found then return; end if;
  delete from freechat.push_log l where l.created_at < now() - interval '1 day';

  return query
  with targets as (
    select cm.user_id as uid, cm.state = 'pending' as is_request
      from freechat.conversation_members cm
      join freechat.profiles p on p.id = cm.user_id
      join freechat.conversations c on c.id = cm.conversation_id
     where cm.conversation_id = v_msg.conversation_id
       and cm.user_id <> p_sender
       and p.active
       and p.presence <> 'dnd'
       and not cm.muted
       and cm.last_read_at < v_msg.created_at
       and (cm.state = 'active' or (cm.state = 'pending' and c.type = 'direct'))
       and not freechat.is_blocked_between(p_sender, cm.user_id)
       and exists (select 1 from freechat.push_subscriptions s where s.user_id = cm.user_id)
  )
  select s.endpoint, s.p256dh, s.auth, s.show_preview, t.uid, t.is_request,
         (select count(*)::int
            from freechat.conversation_members me
            join freechat.messages m on m.conversation_id = me.conversation_id
           where me.user_id = t.uid
             and me.state = 'active'
             and m.created_at > me.last_read_at
             and m.sender_id is distinct from me.user_id
             and m.kind = 'text'
             and m.deleted_at is null)
    from targets t
    join freechat.push_subscriptions s on s.user_id = t.uid;
end $$;

-- ---------------------------------------------------------------------
-- 5. Privileges (explicit, so it works even if the project does not
--    auto-expose new tables)
-- ---------------------------------------------------------------------

grant usage on schema freechat to authenticated, service_role;

revoke all on table
  freechat.profiles, freechat.conversations, freechat.conversation_members, freechat.messages,
  freechat.posts, freechat.post_audience, freechat.post_likes, freechat.post_comments,
  freechat.blocks, freechat.push_subscriptions, freechat.push_log
from anon, authenticated;

grant all on table
  freechat.profiles, freechat.conversations, freechat.conversation_members, freechat.messages,
  freechat.posts, freechat.post_audience, freechat.post_likes, freechat.post_comments,
  freechat.blocks, freechat.push_subscriptions, freechat.push_log
to service_role;

grant select on freechat.profiles to authenticated;
grant update (full_name, company, role, joining_date, gender, avatar_path, bio, is_private, presence, status_text)
  on freechat.profiles to authenticated;

grant select on freechat.blocks to authenticated;

grant select on freechat.conversations to authenticated;

grant select on freechat.conversation_members to authenticated;
grant update (muted, pinned) on freechat.conversation_members to authenticated;

grant select on freechat.messages to authenticated;
grant insert (id, conversation_id, sender_id, body, attachments, reply_to_id, forwarded) on freechat.messages to authenticated;
grant update (body, deleted_at) on freechat.messages to authenticated;

grant select, delete on freechat.posts to authenticated;
grant select on freechat.post_audience to authenticated;
grant select, delete on freechat.post_likes to authenticated;
grant insert (post_id, user_id) on freechat.post_likes to authenticated;
grant select, delete on freechat.post_comments to authenticated;
grant insert (id, post_id, author_id, body) on freechat.post_comments to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'freechat.is_member()',
    'freechat.is_admin()',
    'freechat.is_conv_member(uuid)',
    'freechat.is_conv_admin(uuid)',
    'freechat.is_blocked_between(uuid, uuid)',
    'freechat.can_send(uuid)',
    'freechat.respond_request(uuid, boolean)',
    'freechat.set_block(uuid, boolean)',
    'freechat.pin_message(uuid, boolean)',
    'freechat.pin_post(uuid, boolean)',
    'freechat.in_post_audience(uuid)',
    'freechat.is_post_author(uuid)',
    'freechat.can_view_post(uuid)',
    'freechat.try_uuid(text)',
    'freechat.display_name(uuid)',
    'freechat.message_preview(text, jsonb, text)',
    'freechat.my_conversations()',
    'freechat.mark_read(uuid)',
    'freechat.mark_delivered(uuid)',
    'freechat.get_or_create_direct(uuid)',
    'freechat.create_group(text, uuid[], text, text)',
    'freechat.update_group(uuid, text, text, text)',
    'freechat.add_group_members(uuid, uuid[])',
    'freechat.remove_group_member(uuid, uuid)',
    'freechat.set_group_role(uuid, uuid, text)',
    'freechat.toggle_reaction(uuid, text)',
    'freechat.heartbeat()',
    'freechat.create_post(uuid, text, jsonb, text, uuid[])',
    'freechat.update_post(uuid, text, text, uuid[])',
    'freechat.admin_set_member(uuid, boolean, boolean)',
    'freechat.save_push_subscription(text, text, text, boolean, text)',
    'freechat.delete_push_subscription(text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;

  -- only the fc-push Edge Function may ask who to alert
  revoke all on function freechat.push_targets(uuid, uuid) from public, anon, authenticated;
  grant execute on function freechat.push_targets(uuid, uuid) to service_role;

  foreach f in array array[
    'freechat.profiles_before_insert()',
    'freechat.messages_before_insert()',
    'freechat.messages_after_insert()',
    'freechat.messages_before_update()',
    'freechat.messages_after_update()',
    'freechat.comments_before_insert()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 6. Row Level Security
--    Every policy also requires an active Free Chat profile, so users of
--    OTHER apps in this shared project can never read Free Chat data.
-- ---------------------------------------------------------------------

alter table freechat.profiles enable row level security;
alter table freechat.conversations enable row level security;
alter table freechat.conversation_members enable row level security;
alter table freechat.messages enable row level security;
alter table freechat.posts enable row level security;
alter table freechat.post_audience enable row level security;
alter table freechat.post_likes enable row level security;
alter table freechat.post_comments enable row level security;
alter table freechat.blocks enable row level security;
-- no policies: only the functions above and the service role use these two
alter table freechat.push_subscriptions enable row level security;
alter table freechat.push_log enable row level security;

-- blocks (you only ever see your own list)
drop policy if exists fc_blocks_select on freechat.blocks;
create policy fc_blocks_select on freechat.blocks for select to authenticated
  using (blocker_id = (select auth.uid()) and (select freechat.is_member()));

-- profiles
drop policy if exists fc_profiles_select on freechat.profiles;
create policy fc_profiles_select on freechat.profiles for select to authenticated
  using (id = (select auth.uid()) or (select freechat.is_member()));

drop policy if exists fc_profiles_update_self on freechat.profiles;
create policy fc_profiles_update_self on freechat.profiles for update to authenticated
  using (id = (select auth.uid()) and (select freechat.is_member()))
  with check (id = (select auth.uid()));

-- conversations
drop policy if exists fc_conversations_select on freechat.conversations;
create policy fc_conversations_select on freechat.conversations for select to authenticated
  using (freechat.is_conv_member(id));

-- members
drop policy if exists fc_members_select on freechat.conversation_members;
create policy fc_members_select on freechat.conversation_members for select to authenticated
  using (freechat.is_conv_member(conversation_id));

drop policy if exists fc_members_update_self on freechat.conversation_members;
create policy fc_members_update_self on freechat.conversation_members for update to authenticated
  using (user_id = (select auth.uid()) and (select freechat.is_member()))
  with check (user_id = (select auth.uid()));

-- messages
drop policy if exists fc_messages_select on freechat.messages;
create policy fc_messages_select on freechat.messages for select to authenticated
  using (freechat.is_conv_member(conversation_id));

drop policy if exists fc_messages_insert on freechat.messages;
create policy fc_messages_insert on freechat.messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and kind = 'text'
    and freechat.can_send(conversation_id));

drop policy if exists fc_messages_update_own on freechat.messages;
create policy fc_messages_update_own on freechat.messages for update to authenticated
  using (sender_id = (select auth.uid()) and kind = 'text' and deleted_at is null
         and freechat.is_conv_member(conversation_id))
  with check (sender_id = (select auth.uid()));

-- posts
drop policy if exists fc_posts_select on freechat.posts;
create policy fc_posts_select on freechat.posts for select to authenticated
  using (
    (select freechat.is_member())
    and (
      author_id = (select auth.uid())
      or visibility = 'everyone'
      or (visibility = 'selected' and freechat.in_post_audience(id))
    ));

drop policy if exists fc_posts_delete on freechat.posts;
create policy fc_posts_delete on freechat.posts for delete to authenticated
  using ((author_id = (select auth.uid()) and (select freechat.is_member())) or (select freechat.is_admin()));

-- audience (the author sees the full list, everyone else only their own row)
drop policy if exists fc_post_audience_select on freechat.post_audience;
create policy fc_post_audience_select on freechat.post_audience for select to authenticated
  using ((user_id = (select auth.uid()) and (select freechat.is_member())) or freechat.is_post_author(post_id));

-- likes
drop policy if exists fc_post_likes_select on freechat.post_likes;
create policy fc_post_likes_select on freechat.post_likes for select to authenticated
  using (freechat.can_view_post(post_id));

drop policy if exists fc_post_likes_insert on freechat.post_likes;
create policy fc_post_likes_insert on freechat.post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and freechat.can_view_post(post_id));

drop policy if exists fc_post_likes_delete on freechat.post_likes;
create policy fc_post_likes_delete on freechat.post_likes for delete to authenticated
  using (user_id = (select auth.uid()));

-- comments
drop policy if exists fc_post_comments_select on freechat.post_comments;
create policy fc_post_comments_select on freechat.post_comments for select to authenticated
  using (freechat.can_view_post(post_id));

drop policy if exists fc_post_comments_insert on freechat.post_comments;
create policy fc_post_comments_insert on freechat.post_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and freechat.can_view_post(post_id));

drop policy if exists fc_post_comments_delete on freechat.post_comments;
create policy fc_post_comments_delete on freechat.post_comments for delete to authenticated
  using (
    (author_id = (select auth.uid()) and (select freechat.is_member()))
    or freechat.is_post_author(post_id)
    or (select freechat.is_admin()));

-- ---------------------------------------------------------------------
-- 7. Storage (Supabase Storage = S3 under the hood)
--    fc-avatars : public   (profile & group photos)
--    fc-chat    : private  (chat files: <conversation_id>/<user_id>/<file>)
--    fc-feed    : private  (feed media: <user_id>/<post_id>/<file>)
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('fc-avatars', 'fc-avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  ('fc-chat', 'fc-chat', false, 104857600, null),                          -- any file up to 100 MB
  ('fc-feed', 'fc-feed', false, 104857600, array['image/*', 'video/*'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists fc_avatars_select on storage.objects;
create policy fc_avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'fc-avatars');

drop policy if exists fc_avatars_insert on storage.objects;
create policy fc_avatars_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fc-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select freechat.is_member()));

drop policy if exists fc_avatars_delete on storage.objects;
create policy fc_avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'fc-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists fc_chat_select on storage.objects;
create policy fc_chat_select on storage.objects for select to authenticated
  using (
    bucket_id = 'fc-chat'
    and freechat.is_conv_member(freechat.try_uuid((storage.foldername(name))[1])));

drop policy if exists fc_chat_insert on storage.objects;
create policy fc_chat_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fc-chat'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and freechat.can_send(freechat.try_uuid((storage.foldername(name))[1])));

drop policy if exists fc_chat_delete on storage.objects;
create policy fc_chat_delete on storage.objects for delete to authenticated
  using (bucket_id = 'fc-chat' and (storage.foldername(name))[2] = (select auth.uid())::text);

drop policy if exists fc_feed_select on storage.objects;
create policy fc_feed_select on storage.objects for select to authenticated
  using (
    bucket_id = 'fc-feed'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or freechat.can_view_post(freechat.try_uuid((storage.foldername(name))[2]))
    ));

drop policy if exists fc_feed_insert on storage.objects;
create policy fc_feed_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fc-feed'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select freechat.is_member()));

drop policy if exists fc_feed_delete on storage.objects;
create policy fc_feed_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'fc-feed'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select freechat.is_admin())));

-- ---------------------------------------------------------------------
-- 8. Realtime (live chat, typing, feed updates)
-- ---------------------------------------------------------------------

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if (select puballtables from pg_publication where pubname = 'supabase_realtime') then
    return; -- already publishes every table
  end if;
  foreach t in array array[
    'profiles', 'conversations', 'conversation_members', 'messages',
    'posts', 'post_likes', 'post_comments'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'freechat' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table freechat.%I', t);
    end if;
  end loop;
end $$;

commit;

-- Tell PostgREST to pick up the new tables/functions right away.
notify pgrst, 'reload schema';
