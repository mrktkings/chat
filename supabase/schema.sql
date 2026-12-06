-- =====================================================================
--  Free Chat — database schema for Supabase
--
--  * Safe for a SHARED Supabase project: every table, function, trigger,
--    policy and storage bucket created here is prefixed with "fc_" / "fc-".
--    Nothing else is changed, and there is NO trigger on auth.users, so
--    other apps that use this project are not affected.
--  * Idempotent: you can run this file again after an update.
--
--  How to run: Supabase Dashboard -> SQL Editor -> New query ->
--              paste this whole file -> Run.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

create table if not exists public.fc_profiles (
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
create unique index if not exists fc_profiles_username_key on public.fc_profiles (username);

create table if not exists public.fc_conversations (
  id                   uuid primary key default gen_random_uuid(),
  type                 text not null check (type in ('direct', 'group')),
  title                text check (title is null or char_length(title) <= 80),
  description          text check (description is null or char_length(description) <= 500),
  avatar_path          text,
  direct_key           text unique,
  created_by           uuid references public.fc_profiles (id) on delete set null,
  last_message_at      timestamptz not null default now(),
  last_message_preview text,
  last_message_kind    text,
  last_message_sender  uuid,
  created_at           timestamptz not null default now()
);

create table if not exists public.fc_conversation_members (
  conversation_id uuid not null references public.fc_conversations (id) on delete cascade,
  user_id         uuid not null references public.fc_profiles (id) on delete cascade,
  role            text not null default 'member' check (role in ('admin', 'member')),
  last_read_at    timestamptz not null default now(),
  muted           boolean not null default false,
  pinned          boolean not null default false,
  joined_at       timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists fc_conversation_members_user_idx on public.fc_conversation_members (user_id);

create table if not exists public.fc_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.fc_conversations (id) on delete cascade,
  sender_id       uuid references public.fc_profiles (id) on delete set null,
  kind            text not null default 'text' check (kind in ('text', 'system')),
  body            text check (body is null or char_length(body) <= 8000),
  attachments     jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  reply_to_id     uuid references public.fc_messages (id) on delete set null,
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
create index if not exists fc_messages_conv_created_idx on public.fc_messages (conversation_id, created_at desc);
create index if not exists fc_messages_conv_media_idx on public.fc_messages (conversation_id, created_at desc) where has_attachments;

create table if not exists public.fc_posts (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references public.fc_profiles (id) on delete cascade,
  body        text check (body is null or char_length(body) <= 5000),
  media       jsonb not null default '[]'::jsonb check (jsonb_typeof(media) = 'array'),
  visibility  text not null default 'everyone' check (visibility in ('everyone', 'selected', 'private')),
  edited_at   timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists fc_posts_created_idx on public.fc_posts (created_at desc);
create index if not exists fc_posts_author_idx on public.fc_posts (author_id, created_at desc);

create table if not exists public.fc_post_audience (
  post_id uuid not null references public.fc_posts (id) on delete cascade,
  user_id uuid not null references public.fc_profiles (id) on delete cascade,
  primary key (post_id, user_id)
);
create index if not exists fc_post_audience_user_idx on public.fc_post_audience (user_id);

create table if not exists public.fc_post_likes (
  post_id    uuid not null references public.fc_posts (id) on delete cascade,
  user_id    uuid not null references public.fc_profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.fc_post_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.fc_posts (id) on delete cascade,
  author_id  uuid not null references public.fc_profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists fc_post_comments_post_idx on public.fc_post_comments (post_id, created_at);

-- people you have blocked (they can't message you or add you to groups)
create table if not exists public.fc_blocks (
  blocker_id uuid not null references public.fc_profiles (id) on delete cascade,
  blocked_id uuid not null references public.fc_profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint fc_blocks_not_self check (blocker_id <> blocked_id)
);
create index if not exists fc_blocks_blocked_idx on public.fc_blocks (blocked_id);

-- ---------------------------------------------------------------------
-- 1b. Columns added in later versions (safe on new and existing installs)
-- ---------------------------------------------------------------------

-- private accounts: others send a message request that has to be accepted
alter table public.fc_profiles add column if not exists is_private boolean not null default false;
-- availability shown to the team: active / away / do not disturb
alter table public.fc_profiles add column if not exists presence text not null default 'active';
-- short custom status, e.g. "In a meeting"
alter table public.fc_profiles add column if not exists status_text text;

-- active = in the chat, pending = message request / group invite not answered yet,
-- declined = (direct chats only) the request was declined
alter table public.fc_conversation_members add column if not exists state text not null default 'active';
alter table public.fc_conversation_members add column if not exists invited_by uuid references public.fc_profiles (id) on delete set null;

-- one pinned message per chat
alter table public.fc_conversations add column if not exists pinned_message_id uuid;
alter table public.fc_conversations add column if not exists pinned_by uuid references public.fc_profiles (id) on delete set null;
alter table public.fc_conversations add column if not exists pinned_at timestamptz;
-- bumped when someone in a direct chat blocks/unblocks, so both apps refresh it live
alter table public.fc_conversations add column if not exists block_changed_at timestamptz;

alter table public.fc_messages add column if not exists forwarded boolean not null default false;

-- admins can pin announcements to the top of the feed
alter table public.fc_posts add column if not exists pinned_at timestamptz;
create index if not exists fc_posts_pinned_idx on public.fc_posts (pinned_at desc) where pinned_at is not null;

do $$
begin
  begin
    alter table public.fc_profiles add constraint fc_profiles_presence_check check (presence in ('active', 'away', 'dnd'));
  exception when duplicate_object then null;
  end;
  begin
    alter table public.fc_profiles add constraint fc_profiles_status_text_len check (status_text is null or char_length(status_text) <= 80);
  exception when duplicate_object then null;
  end;
  begin
    alter table public.fc_conversation_members add constraint fc_members_state_check check (state in ('active', 'pending', 'declined'));
  exception when duplicate_object then null;
  end;
end $$;

-- ---------------------------------------------------------------------
-- 2. Helper functions (SECURITY DEFINER so policies don't recurse)
-- ---------------------------------------------------------------------

create or replace function public.fc_is_member()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fc_profiles where id = auth.uid() and active);
$$;

create or replace function public.fc_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fc_profiles where id = auth.uid() and active and is_admin);
$$;

create or replace function public.fc_is_conv_member(p_conv uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.fc_conversation_members m
    join public.fc_profiles p on p.id = m.user_id and p.active
    where m.conversation_id = p_conv and m.user_id = auth.uid()
  );
$$;

create or replace function public.fc_is_conv_admin(p_conv uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.fc_conversation_members m
    join public.fc_profiles p on p.id = m.user_id and p.active
    where m.conversation_id = p_conv and m.user_id = auth.uid() and m.role = 'admin' and m.state = 'active'
  );
$$;

create or replace function public.fc_is_blocked_between(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.fc_blocks b
     where (b.blocker_id = p_a and b.blocked_id = p_b)
        or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

-- Can I post in this chat right now? I must have joined (not a pending request), and in a
-- direct chat the other person must not have declined the request or blocked either way.
create or replace function public.fc_can_send(p_conv uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from public.fc_conversation_members me
      join public.fc_profiles p on p.id = me.user_id and p.active
      join public.fc_conversations c on c.id = me.conversation_id
     where me.conversation_id = p_conv
       and me.user_id = auth.uid()
       and me.state = 'active'
       and (c.type = 'group' or not exists (
             select 1 from public.fc_conversation_members o
              where o.conversation_id = p_conv
                and o.user_id <> me.user_id
                and (o.state = 'declined' or public.fc_is_blocked_between(me.user_id, o.user_id))))
  );
$$;

create or replace function public.fc_in_post_audience(p_post uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fc_post_audience where post_id = p_post and user_id = auth.uid());
$$;

create or replace function public.fc_is_post_author(p_post uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fc_posts where id = p_post and author_id = auth.uid());
$$;

create or replace function public.fc_can_view_post(p_post uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.fc_is_member() and exists (
    select 1 from public.fc_posts p
    where p.id = p_post
      and (
        p.author_id = auth.uid()
        or p.visibility = 'everyone'
        or (p.visibility = 'selected' and exists (
              select 1 from public.fc_post_audience a where a.post_id = p.id and a.user_id = auth.uid()))
      )
  );
$$;

create or replace function public.fc_try_uuid(p text)
returns uuid language sql immutable as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end;
$$;

create or replace function public.fc_name(p_user uuid)
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select full_name from public.fc_profiles where id = p_user), 'Someone');
$$;

-- ---------------------------------------------------------------------
-- 3. Triggers
-- ---------------------------------------------------------------------

-- The very first person to create an account becomes the app admin.
create or replace function public.fc_profiles_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.username := lower(btrim(new.username));
  new.full_name := btrim(new.full_name);
  if not exists (select 1 from public.fc_profiles) then
    new.is_admin := true;
  end if;
  return new;
end $$;

drop trigger if exists fc_profiles_before_insert on public.fc_profiles;
create trigger fc_profiles_before_insert before insert on public.fc_profiles
  for each row execute function public.fc_profiles_before_insert();

create or replace function public.fc_message_preview(p_body text, p_attachments jsonb, p_kind text, out preview text, out kind text)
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

create or replace function public.fc_messages_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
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

drop trigger if exists fc_messages_before_insert on public.fc_messages;
create trigger fc_messages_before_insert before insert on public.fc_messages
  for each row execute function public.fc_messages_before_insert();

create or replace function public.fc_messages_after_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v record;
begin
  select * into v from public.fc_message_preview(new.body, new.attachments, new.kind);
  update public.fc_conversations
     set last_message_at = new.created_at,
         last_message_preview = v.preview,
         last_message_kind = v.kind,
         last_message_sender = new.sender_id
   where id = new.conversation_id;
  if new.sender_id is not null then
    update public.fc_conversation_members
       set last_read_at = new.created_at
     where conversation_id = new.conversation_id
       and user_id = new.sender_id
       and last_read_at < new.created_at;
  end if;
  return null;
end $$;

drop trigger if exists fc_messages_after_insert on public.fc_messages;
create trigger fc_messages_after_insert after insert on public.fc_messages
  for each row execute function public.fc_messages_after_insert();

create or replace function public.fc_messages_before_update()
returns trigger language plpgsql security definer set search_path = public as $$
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

drop trigger if exists fc_messages_before_update on public.fc_messages;
create trigger fc_messages_before_update before update on public.fc_messages
  for each row execute function public.fc_messages_before_update();

-- keep the chat-list preview right when the latest message is edited/deleted
create or replace function public.fc_messages_after_update()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v record;
begin
  if new.body is not distinct from old.body and new.deleted_at is not distinct from old.deleted_at then
    return null;
  end if;
  if new.deleted_at is not null then
    update public.fc_conversations
       set last_message_preview = 'Message deleted', last_message_kind = 'deleted'
     where id = new.conversation_id and last_message_at = new.created_at;
    -- a deleted message can't stay pinned
    update public.fc_conversations
       set pinned_message_id = null, pinned_by = null, pinned_at = null
     where id = new.conversation_id and pinned_message_id = new.id;
  else
    select * into v from public.fc_message_preview(new.body, new.attachments, new.kind);
    update public.fc_conversations
       set last_message_preview = v.preview, last_message_kind = v.kind
     where id = new.conversation_id and last_message_at = new.created_at;
  end if;
  return null;
end $$;

drop trigger if exists fc_messages_after_update on public.fc_messages;
create trigger fc_messages_after_update after update on public.fc_messages
  for each row execute function public.fc_messages_after_update();

create or replace function public.fc_comments_before_insert()
returns trigger language plpgsql as $$
begin
  new.body := regexp_replace(new.body, '^\s+|\s+$', '', 'g');
  new.created_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists fc_comments_before_insert on public.fc_post_comments;
create trigger fc_comments_before_insert before insert on public.fc_post_comments
  for each row execute function public.fc_comments_before_insert();

-- ---------------------------------------------------------------------
-- 4. RPC functions used by the app
-- ---------------------------------------------------------------------

-- the result columns changed in this version, so the old function is replaced
drop function if exists public.fc_my_conversations();
create function public.fc_my_conversations()
returns table (
  id uuid, type text, title text, description text, avatar_path text, created_by uuid,
  last_message_at timestamptz, last_message_preview text, last_message_kind text,
  last_message_sender uuid, created_at timestamptz,
  my_role text, muted boolean, pinned boolean, last_read_at timestamptz,
  unread_count integer, member_ids uuid[],
  my_state text, invited_by uuid, pending_ids uuid[], peer_state text,
  can_send boolean, blocked_by_me boolean,
  pinned_message_id uuid, pinned_by uuid, pinned_at timestamptz, block_changed_at timestamptz
)
language sql stable security definer set search_path = public as $$
  select c.id, c.type, c.title, c.description, c.avatar_path, c.created_by,
         c.last_message_at, c.last_message_preview, c.last_message_kind,
         c.last_message_sender, c.created_at,
         me.role, me.muted, me.pinned, me.last_read_at,
         (select count(*)::int
            from public.fc_messages m
           where m.conversation_id = c.id
             and m.created_at > me.last_read_at
             and m.sender_id is distinct from me.user_id
             and m.kind = 'text'
             and m.deleted_at is null),
         array(select cm.user_id
                 from public.fc_conversation_members cm
                where cm.conversation_id = c.id
                order by cm.joined_at),
         me.state,
         me.invited_by,
         array(select cm.user_id
                 from public.fc_conversation_members cm
                where cm.conversation_id = c.id and cm.state = 'pending'),
         case when c.type = 'direct' then
           (select o.state from public.fc_conversation_members o
             where o.conversation_id = c.id and o.user_id <> me.user_id limit 1)
         end,
         public.fc_can_send(c.id),
         case when c.type = 'direct' then exists (
           select 1 from public.fc_conversation_members o
             join public.fc_blocks b on b.blocker_id = me.user_id and b.blocked_id = o.user_id
            where o.conversation_id = c.id and o.user_id <> me.user_id)
         else false end,
         c.pinned_message_id, c.pinned_by, c.pinned_at, c.block_changed_at
    from public.fc_conversation_members me
    join public.fc_conversations c on c.id = me.conversation_id
   where me.user_id = auth.uid()
     and me.state <> 'declined'
     and public.fc_is_member()
   order by c.last_message_at desc;
$$;

create or replace function public.fc_mark_read(p_conv uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_ts timestamptz;
begin
  select max(created_at) into v_ts from public.fc_messages where conversation_id = p_conv;
  if v_ts is null then return; end if;
  -- people looking at a message request don't send read receipts until they accept
  update public.fc_conversation_members
     set last_read_at = v_ts
   where conversation_id = p_conv and user_id = auth.uid() and state = 'active' and last_read_at < v_ts;
end $$;

-- Opens (or starts) the direct chat with someone. Messaging a PRIVATE account starts
-- a message request: they see it under Requests and decide whether to accept.
create or replace function public.fc_get_or_create_direct(p_other uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_key text;
  v_id uuid;
  v_private boolean;
begin
  if not public.fc_is_member() then raise exception 'Not allowed'; end if;
  if p_other is null or p_other = v_me then raise exception 'Choose someone else to chat with'; end if;
  select is_private into v_private from public.fc_profiles where id = p_other and active;
  if not found then
    raise exception 'This person is not available';
  end if;
  v_key := least(v_me::text, p_other::text) || ':' || greatest(v_me::text, p_other::text);
  select id into v_id from public.fc_conversations where direct_key = v_key;
  if v_id is null then
    if exists (select 1 from public.fc_blocks where blocker_id = p_other and blocked_id = v_me) then
      raise exception 'You can''t message this person';
    end if;
    insert into public.fc_conversations (type, direct_key, created_by)
    values ('direct', v_key, v_me)
    on conflict (direct_key) do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from public.fc_conversations where direct_key = v_key;
    end if;
  end if;
  -- starting the chat yourself counts as accepting it (e.g. a request you declined earlier)
  insert into public.fc_conversation_members (conversation_id, user_id, state)
  values (v_id, v_me, 'active')
  on conflict (conversation_id, user_id) do update
    set state = 'active'
    where public.fc_conversation_members.state <> 'active';
  insert into public.fc_conversation_members (conversation_id, user_id, state, invited_by)
  values (v_id, p_other, case when v_private then 'pending' else 'active' end, v_me)
  on conflict do nothing;
  return v_id;
end $$;

-- Answer a message request or group invite.
create or replace function public.fc_respond_request(p_conv uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_state text;
  v_type text;
  v_ts timestamptz;
begin
  select m.state, c.type into v_state, v_type
    from public.fc_conversation_members m
    join public.fc_conversations c on c.id = m.conversation_id
   where m.conversation_id = p_conv and m.user_id = v_me;
  if not found or not public.fc_is_member() then raise exception 'Request not found'; end if;
  if v_state = 'active' then return; end if;

  if p_accept then
    select max(created_at) into v_ts from public.fc_messages where conversation_id = p_conv;
    update public.fc_conversation_members
       set state = 'active',
           last_read_at = greatest(last_read_at, coalesce(v_ts, now()))
     where conversation_id = p_conv and user_id = v_me;
    if v_type = 'group' then
      insert into public.fc_messages (conversation_id, sender_id, kind, body)
      values (p_conv, v_me, 'system', public.fc_name(v_me) || ' joined the group');
    end if;
  elsif v_type = 'group' then
    -- declining a group invite simply removes you from it
    delete from public.fc_conversation_members where conversation_id = p_conv and user_id = v_me;
  else
    update public.fc_conversation_members set state = 'declined'
     where conversation_id = p_conv and user_id = v_me;
  end if;
end $$;

-- Block / unblock someone. Blocking also declines a pending request from them.
create or replace function public.fc_set_block(p_user uuid, p_block boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_conv uuid;
begin
  if not public.fc_is_member() then raise exception 'Not allowed'; end if;
  if p_user is null or p_user = v_me then raise exception 'You can''t block yourself'; end if;
  if not exists (select 1 from public.fc_profiles where id = p_user) then raise exception 'User not found'; end if;

  if p_block then
    insert into public.fc_blocks (blocker_id, blocked_id) values (v_me, p_user) on conflict do nothing;
  else
    delete from public.fc_blocks where blocker_id = v_me and blocked_id = p_user;
  end if;

  select c.id into v_conv from public.fc_conversations c
   where c.direct_key = least(v_me::text, p_user::text) || ':' || greatest(v_me::text, p_user::text);
  if v_conv is not null then
    if p_block then
      update public.fc_conversation_members set state = 'declined'
       where conversation_id = v_conv and user_id = v_me and state = 'pending';
    end if;
    -- both people's apps watch this and refresh the chat right away
    update public.fc_conversations set block_changed_at = now() where id = v_conv;
  end if;
end $$;

-- Pin (or unpin) one message at the top of a chat.
create or replace function public.fc_pin_message(p_message uuid, p_pin boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_conv uuid;
begin
  select conversation_id into v_conv from public.fc_messages
   where id = p_message and kind = 'text' and deleted_at is null;
  if v_conv is null or not public.fc_can_send(v_conv) then raise exception 'Message not found'; end if;
  if p_pin then
    update public.fc_conversations
       set pinned_message_id = p_message, pinned_by = v_me, pinned_at = now()
     where id = v_conv and pinned_message_id is distinct from p_message;
    if found then
      insert into public.fc_messages (conversation_id, sender_id, kind, body)
      values (v_conv, v_me, 'system', public.fc_name(v_me) || ' pinned a message');
    end if;
  else
    update public.fc_conversations
       set pinned_message_id = null, pinned_by = null, pinned_at = null
     where id = v_conv and pinned_message_id = p_message;
  end if;
end $$;

create or replace function public.fc_create_group(
  p_title text, p_member_ids uuid[], p_description text default null, p_avatar_path text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if not public.fc_is_member() then raise exception 'Not allowed'; end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'Group name is required'; end if;
  insert into public.fc_conversations (type, title, description, avatar_path, created_by)
  values ('group', left(btrim(p_title), 80),
          nullif(left(btrim(coalesce(p_description, '')), 500), ''),
          nullif(p_avatar_path, ''), v_me)
  returning id into v_id;
  insert into public.fc_conversation_members (conversation_id, user_id, role) values (v_id, v_me, 'admin');
  -- private accounts get an invite they can accept or decline; people who blocked you are skipped
  insert into public.fc_conversation_members (conversation_id, user_id, role, state, invited_by)
  select v_id, p.id, 'member', case when p.is_private then 'pending' else 'active' end, v_me
    from public.fc_profiles p
   where p.id = any (coalesce(p_member_ids, '{}'::uuid[])) and p.active and p.id <> v_me
     and not exists (select 1 from public.fc_blocks b where b.blocker_id = p.id and b.blocked_id = v_me)
  on conflict do nothing;
  insert into public.fc_messages (conversation_id, sender_id, kind, body)
  values (v_id, v_me, 'system', public.fc_name(v_me) || ' created the group');
  return v_id;
end $$;

create or replace function public.fc_update_group(
  p_conv uuid, p_title text, p_description text default null, p_avatar_path text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_old public.fc_conversations;
  v_title text := left(btrim(coalesce(p_title, '')), 80);
  v_avatar text := nullif(p_avatar_path, '');
begin
  if not public.fc_is_conv_admin(p_conv) then raise exception 'Only group admins can edit the group'; end if;
  select * into v_old from public.fc_conversations where id = p_conv and type = 'group';
  if not found then raise exception 'Group not found'; end if;
  if v_title = '' then raise exception 'Group name is required'; end if;
  update public.fc_conversations
     set title = v_title,
         description = nullif(left(btrim(coalesce(p_description, '')), 500), ''),
         avatar_path = v_avatar
   where id = p_conv;
  if v_old.title is distinct from v_title then
    insert into public.fc_messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system', public.fc_name(v_me) || ' renamed the group to "' || v_title || '"');
  end if;
  if v_old.avatar_path is distinct from v_avatar then
    insert into public.fc_messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system', public.fc_name(v_me) ||
            case when v_avatar is null then ' removed the group photo' else ' changed the group photo' end);
  end if;
end $$;

create or replace function public.fc_add_group_members(p_conv uuid, p_member_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_added uuid[];
  v_invited uuid[];
  v_names text;
begin
  if not public.fc_is_conv_admin(p_conv) then raise exception 'Only group admins can add people'; end if;
  if not exists (select 1 from public.fc_conversations where id = p_conv and type = 'group') then
    raise exception 'Group not found';
  end if;
  with ins as (
    insert into public.fc_conversation_members (conversation_id, user_id, role, state, invited_by)
    select p_conv, p.id, 'member', case when p.is_private then 'pending' else 'active' end, v_me
      from public.fc_profiles p
     where p.id = any (coalesce(p_member_ids, '{}'::uuid[])) and p.active
       and not exists (select 1 from public.fc_blocks b where b.blocker_id = p.id and b.blocked_id = v_me)
    on conflict do nothing
    returning user_id, state
  )
  select array_agg(user_id) filter (where state = 'active'),
         array_agg(user_id) filter (where state = 'pending')
    into v_added, v_invited
    from ins;
  if v_added is not null then
    select string_agg(full_name, ', ' order by full_name) into v_names
      from public.fc_profiles where id = any (v_added);
    insert into public.fc_messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system', public.fc_name(v_me) || ' added ' || v_names);
  end if;
  if v_invited is not null then
    select string_agg(full_name, ', ' order by full_name) into v_names
      from public.fc_profiles where id = any (v_invited);
    insert into public.fc_messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system', public.fc_name(v_me) || ' invited ' || v_names);
  end if;
end $$;

create or replace function public.fc_remove_group_member(p_conv uuid, p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_left int;
  v_state text;
begin
  if p_user is null then raise exception 'Nobody to remove'; end if;
  if not exists (select 1 from public.fc_conversations where id = p_conv and type = 'group') then
    raise exception 'Group not found';
  end if;
  if p_user <> v_me and not public.fc_is_conv_admin(p_conv) then
    raise exception 'Only group admins can remove people';
  end if;
  if p_user = v_me and not public.fc_is_conv_member(p_conv) then
    raise exception 'You are not in this group';
  end if;
  delete from public.fc_conversation_members where conversation_id = p_conv and user_id = p_user
  returning state into v_state;
  if not found then return; end if;

  -- invites that nobody accepted don't keep a group alive
  select count(*) into v_left from public.fc_conversation_members where conversation_id = p_conv and state = 'active';
  if v_left = 0 then
    delete from public.fc_conversations where id = p_conv;
    return;
  end if;

  if not exists (select 1 from public.fc_conversation_members
                  where conversation_id = p_conv and role = 'admin' and state = 'active') then
    update public.fc_conversation_members set role = 'admin'
     where conversation_id = p_conv
       and user_id = (select user_id from public.fc_conversation_members
                       where conversation_id = p_conv and state = 'active' order by joined_at limit 1);
  end if;

  -- cancelling an invite that was never accepted is not announced
  if v_state = 'active' then
    insert into public.fc_messages (conversation_id, sender_id, kind, body)
    values (p_conv, v_me, 'system',
            case when p_user = v_me then public.fc_name(v_me) || ' left the group'
                 else public.fc_name(v_me) || ' removed ' || public.fc_name(p_user) end);
  end if;
end $$;

create or replace function public.fc_set_group_role(p_conv uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fc_is_conv_admin(p_conv) then raise exception 'Only group admins can change roles'; end if;
  if p_role not in ('admin', 'member') then raise exception 'Invalid role'; end if;
  update public.fc_conversation_members set role = p_role
   where conversation_id = p_conv and user_id = p_user and state = 'active';
  if not found then raise exception 'Only people who joined the group can be admins'; end if;
  if not exists (select 1 from public.fc_conversation_members
                  where conversation_id = p_conv and role = 'admin' and state = 'active') then
    raise exception 'A group needs at least one admin';
  end if;
end $$;

-- one reaction per person per message; same emoji again removes it
create or replace function public.fc_toggle_reaction(p_message uuid, p_emoji text)
returns jsonb language plpgsql security definer set search_path = public as $$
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
    from public.fc_messages
   where id = p_message and deleted_at is null and kind = 'text'
   for update;
  if v_conv is null or not public.fc_can_send(v_conv) then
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
  update public.fc_messages set reactions = v_reactions where id = p_message;
  return v_reactions;
end $$;

create or replace function public.fc_heartbeat()
returns void language sql security definer set search_path = public as $$
  update public.fc_profiles set last_seen_at = now() where id = auth.uid();
$$;

create or replace function public.fc_create_post(
  p_id uuid, p_body text, p_media jsonb, p_visibility text, p_audience uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_body text := nullif(regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g'), '');
  v_media jsonb := coalesce(p_media, '[]'::jsonb);
  v_prefix text;
  v_item jsonb;
begin
  if not public.fc_is_member() then raise exception 'Not allowed'; end if;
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

  insert into public.fc_posts (id, author_id, body, media, visibility)
  values (v_id, v_me, v_body, v_media, p_visibility);

  if p_visibility = 'selected' then
    insert into public.fc_post_audience (post_id, user_id)
    select v_id, p.id from public.fc_profiles p
     where p.id = any (coalesce(p_audience, '{}'::uuid[])) and p.active and p.id <> v_me
    on conflict do nothing;
    if not found then raise exception 'Choose at least one person to share with'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.fc_update_post(
  p_id uuid, p_body text, p_visibility text, p_audience uuid[] default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_me uuid := auth.uid();
  v_post public.fc_posts;
  v_body text := nullif(regexp_replace(coalesce(p_body, ''), '^\s+|\s+$', '', 'g'), '');
begin
  select * into v_post from public.fc_posts where id = p_id;
  if not found or v_post.author_id <> v_me or not public.fc_is_member() then
    raise exception 'Post not found';
  end if;
  if p_visibility is null or p_visibility not in ('everyone', 'selected', 'private') then
    raise exception 'Invalid visibility';
  end if;
  if v_body is null and jsonb_array_length(v_post.media) = 0 then
    raise exception 'A post needs some text or media';
  end if;
  if v_body is not null and char_length(v_body) > 5000 then raise exception 'Post is too long'; end if;
  update public.fc_posts
     set body = v_body,
         visibility = p_visibility,
         edited_at = case when body is distinct from v_body then now() else edited_at end,
         -- only posts for everyone can stay pinned to the top of the feed
         pinned_at = case when p_visibility = 'everyone' then pinned_at end
   where id = p_id;
  delete from public.fc_post_audience where post_id = p_id;
  if p_visibility = 'selected' then
    insert into public.fc_post_audience (post_id, user_id)
    select p_id, p.id from public.fc_profiles p
     where p.id = any (coalesce(p_audience, '{}'::uuid[])) and p.active and p.id <> v_me
    on conflict do nothing;
    if not found then raise exception 'Choose at least one person to share with'; end if;
  end if;
end $$;

-- admins pin important posts (for everyone) to the top of the feed
create or replace function public.fc_pin_post(p_post uuid, p_pin boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fc_is_admin() then raise exception 'Only admins can pin posts'; end if;
  if p_pin then
    update public.fc_posts set pinned_at = now() where id = p_post and visibility = 'everyone';
    if not found then raise exception 'Only posts shared with everyone can be pinned'; end if;
  else
    update public.fc_posts set pinned_at = null where id = p_post;
  end if;
end $$;

-- admins can deactivate / reactivate accounts and grant admin rights
create or replace function public.fc_admin_set_member(p_user uuid, p_active boolean default null, p_is_admin boolean default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.fc_is_admin() then raise exception 'Only admins can do this'; end if;
  if p_user = auth.uid() and (p_active is false or p_is_admin is false) then
    raise exception 'You cannot deactivate or demote yourself';
  end if;
  update public.fc_profiles
     set active = coalesce(p_active, active),
         is_admin = coalesce(p_is_admin, is_admin)
   where id = p_user;
  if not found then raise exception 'User not found'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 5. Privileges (explicit, so it works even if the project does not
--    auto-expose new tables)
-- ---------------------------------------------------------------------

grant usage on schema public to authenticated, service_role;

revoke all on table
  public.fc_profiles, public.fc_conversations, public.fc_conversation_members, public.fc_messages,
  public.fc_posts, public.fc_post_audience, public.fc_post_likes, public.fc_post_comments,
  public.fc_blocks
from anon, authenticated;

grant all on table
  public.fc_profiles, public.fc_conversations, public.fc_conversation_members, public.fc_messages,
  public.fc_posts, public.fc_post_audience, public.fc_post_likes, public.fc_post_comments,
  public.fc_blocks
to service_role;

grant select on public.fc_profiles to authenticated;
grant update (full_name, company, role, joining_date, gender, avatar_path, bio, is_private, presence, status_text)
  on public.fc_profiles to authenticated;

grant select on public.fc_blocks to authenticated;

grant select on public.fc_conversations to authenticated;

grant select on public.fc_conversation_members to authenticated;
grant update (muted, pinned) on public.fc_conversation_members to authenticated;

grant select on public.fc_messages to authenticated;
grant insert (id, conversation_id, sender_id, body, attachments, reply_to_id, forwarded) on public.fc_messages to authenticated;
grant update (body, deleted_at) on public.fc_messages to authenticated;

grant select, delete on public.fc_posts to authenticated;
grant select on public.fc_post_audience to authenticated;
grant select, delete on public.fc_post_likes to authenticated;
grant insert (post_id, user_id) on public.fc_post_likes to authenticated;
grant select, delete on public.fc_post_comments to authenticated;
grant insert (id, post_id, author_id, body) on public.fc_post_comments to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.fc_is_member()',
    'public.fc_is_admin()',
    'public.fc_is_conv_member(uuid)',
    'public.fc_is_conv_admin(uuid)',
    'public.fc_is_blocked_between(uuid, uuid)',
    'public.fc_can_send(uuid)',
    'public.fc_respond_request(uuid, boolean)',
    'public.fc_set_block(uuid, boolean)',
    'public.fc_pin_message(uuid, boolean)',
    'public.fc_pin_post(uuid, boolean)',
    'public.fc_in_post_audience(uuid)',
    'public.fc_is_post_author(uuid)',
    'public.fc_can_view_post(uuid)',
    'public.fc_try_uuid(text)',
    'public.fc_name(uuid)',
    'public.fc_message_preview(text, jsonb, text)',
    'public.fc_my_conversations()',
    'public.fc_mark_read(uuid)',
    'public.fc_get_or_create_direct(uuid)',
    'public.fc_create_group(text, uuid[], text, text)',
    'public.fc_update_group(uuid, text, text, text)',
    'public.fc_add_group_members(uuid, uuid[])',
    'public.fc_remove_group_member(uuid, uuid)',
    'public.fc_set_group_role(uuid, uuid, text)',
    'public.fc_toggle_reaction(uuid, text)',
    'public.fc_heartbeat()',
    'public.fc_create_post(uuid, text, jsonb, text, uuid[])',
    'public.fc_update_post(uuid, text, text, uuid[])',
    'public.fc_admin_set_member(uuid, boolean, boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;

  foreach f in array array[
    'public.fc_profiles_before_insert()',
    'public.fc_messages_before_insert()',
    'public.fc_messages_after_insert()',
    'public.fc_messages_before_update()',
    'public.fc_messages_after_update()',
    'public.fc_comments_before_insert()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 6. Row Level Security
--    Every policy also requires an active Free Chat profile, so users of
--    OTHER apps in this shared project can never read Free Chat data.
-- ---------------------------------------------------------------------

alter table public.fc_profiles enable row level security;
alter table public.fc_conversations enable row level security;
alter table public.fc_conversation_members enable row level security;
alter table public.fc_messages enable row level security;
alter table public.fc_posts enable row level security;
alter table public.fc_post_audience enable row level security;
alter table public.fc_post_likes enable row level security;
alter table public.fc_post_comments enable row level security;
alter table public.fc_blocks enable row level security;

-- blocks (you only ever see your own list)
drop policy if exists fc_blocks_select on public.fc_blocks;
create policy fc_blocks_select on public.fc_blocks for select to authenticated
  using (blocker_id = (select auth.uid()) and (select public.fc_is_member()));

-- profiles
drop policy if exists fc_profiles_select on public.fc_profiles;
create policy fc_profiles_select on public.fc_profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.fc_is_member()));

drop policy if exists fc_profiles_update_self on public.fc_profiles;
create policy fc_profiles_update_self on public.fc_profiles for update to authenticated
  using (id = (select auth.uid()) and (select public.fc_is_member()))
  with check (id = (select auth.uid()));

-- conversations
drop policy if exists fc_conversations_select on public.fc_conversations;
create policy fc_conversations_select on public.fc_conversations for select to authenticated
  using (public.fc_is_conv_member(id));

-- members
drop policy if exists fc_members_select on public.fc_conversation_members;
create policy fc_members_select on public.fc_conversation_members for select to authenticated
  using (public.fc_is_conv_member(conversation_id));

drop policy if exists fc_members_update_self on public.fc_conversation_members;
create policy fc_members_update_self on public.fc_conversation_members for update to authenticated
  using (user_id = (select auth.uid()) and (select public.fc_is_member()))
  with check (user_id = (select auth.uid()));

-- messages
drop policy if exists fc_messages_select on public.fc_messages;
create policy fc_messages_select on public.fc_messages for select to authenticated
  using (public.fc_is_conv_member(conversation_id));

drop policy if exists fc_messages_insert on public.fc_messages;
create policy fc_messages_insert on public.fc_messages for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and kind = 'text'
    and public.fc_can_send(conversation_id));

drop policy if exists fc_messages_update_own on public.fc_messages;
create policy fc_messages_update_own on public.fc_messages for update to authenticated
  using (sender_id = (select auth.uid()) and kind = 'text' and deleted_at is null
         and public.fc_is_conv_member(conversation_id))
  with check (sender_id = (select auth.uid()));

-- posts
drop policy if exists fc_posts_select on public.fc_posts;
create policy fc_posts_select on public.fc_posts for select to authenticated
  using (
    (select public.fc_is_member())
    and (
      author_id = (select auth.uid())
      or visibility = 'everyone'
      or (visibility = 'selected' and public.fc_in_post_audience(id))
    ));

drop policy if exists fc_posts_delete on public.fc_posts;
create policy fc_posts_delete on public.fc_posts for delete to authenticated
  using ((author_id = (select auth.uid()) and (select public.fc_is_member())) or (select public.fc_is_admin()));

-- audience (the author sees the full list, everyone else only their own row)
drop policy if exists fc_post_audience_select on public.fc_post_audience;
create policy fc_post_audience_select on public.fc_post_audience for select to authenticated
  using ((user_id = (select auth.uid()) and (select public.fc_is_member())) or public.fc_is_post_author(post_id));

-- likes
drop policy if exists fc_post_likes_select on public.fc_post_likes;
create policy fc_post_likes_select on public.fc_post_likes for select to authenticated
  using (public.fc_can_view_post(post_id));

drop policy if exists fc_post_likes_insert on public.fc_post_likes;
create policy fc_post_likes_insert on public.fc_post_likes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.fc_can_view_post(post_id));

drop policy if exists fc_post_likes_delete on public.fc_post_likes;
create policy fc_post_likes_delete on public.fc_post_likes for delete to authenticated
  using (user_id = (select auth.uid()));

-- comments
drop policy if exists fc_post_comments_select on public.fc_post_comments;
create policy fc_post_comments_select on public.fc_post_comments for select to authenticated
  using (public.fc_can_view_post(post_id));

drop policy if exists fc_post_comments_insert on public.fc_post_comments;
create policy fc_post_comments_insert on public.fc_post_comments for insert to authenticated
  with check (author_id = (select auth.uid()) and public.fc_can_view_post(post_id));

drop policy if exists fc_post_comments_delete on public.fc_post_comments;
create policy fc_post_comments_delete on public.fc_post_comments for delete to authenticated
  using (
    (author_id = (select auth.uid()) and (select public.fc_is_member()))
    or public.fc_is_post_author(post_id)
    or (select public.fc_is_admin()));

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
    and (select public.fc_is_member()));

drop policy if exists fc_avatars_delete on storage.objects;
create policy fc_avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'fc-avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists fc_chat_select on storage.objects;
create policy fc_chat_select on storage.objects for select to authenticated
  using (
    bucket_id = 'fc-chat'
    and public.fc_is_conv_member(public.fc_try_uuid((storage.foldername(name))[1])));

drop policy if exists fc_chat_insert on storage.objects;
create policy fc_chat_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fc-chat'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.fc_can_send(public.fc_try_uuid((storage.foldername(name))[1])));

drop policy if exists fc_chat_delete on storage.objects;
create policy fc_chat_delete on storage.objects for delete to authenticated
  using (bucket_id = 'fc-chat' and (storage.foldername(name))[2] = (select auth.uid())::text);

drop policy if exists fc_feed_select on storage.objects;
create policy fc_feed_select on storage.objects for select to authenticated
  using (
    bucket_id = 'fc-feed'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or public.fc_can_view_post(public.fc_try_uuid((storage.foldername(name))[2]))
    ));

drop policy if exists fc_feed_insert on storage.objects;
create policy fc_feed_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'fc-feed'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.fc_is_member()));

drop policy if exists fc_feed_delete on storage.objects;
create policy fc_feed_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'fc-feed'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.fc_is_admin())));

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
    'fc_profiles', 'fc_conversations', 'fc_conversation_members', 'fc_messages',
    'fc_posts', 'fc_post_likes', 'fc_post_comments'
  ] loop
    if not exists (
      select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

commit;

-- Tell PostgREST to pick up the new tables/functions right away.
notify pgrst, 'reload schema';
