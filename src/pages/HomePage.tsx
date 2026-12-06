import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChevronRight, ImagePlus, MessageCircle, MessageCirclePlus, PenSquare, Pin, UserSearch, Users } from 'lucide-react';
import { formatRelative, parseTs } from '../lib/time';
import { cn, firstName, plural } from '../lib/utils';
import { useAuth } from '../stores/auth';
import { openDirectWith, requestCount, totalUnread, useChat } from '../stores/chat';
import { loadPinned, loadPosts, useFeed } from '../stores/feed';
import { PRESENCE_LABEL, presenceOf, useProfile } from '../stores/team';
import { toastError } from '../stores/toast';
import type { Conversation, Post, Profile } from '../types';
import { Avatar } from '../components/Avatar';
import { ConversationRow, useConversationTitle } from '../components/chat/ChatList';
import { NewChatModal } from '../components/chat/NewChatModal';
import { PostComposer } from '../components/feed/PostComposer';
import { useTeamHighlights } from '../components/feed/TeamHighlights';
import { useOnlineTeammates } from '../components/OnlineNow';
import { Button, Skeleton } from '../components/ui';

const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomePage() {
  const me = useAuth((s) => s.profile);
  const unread = useChat((s) => totalUnread(s.conversations));
  const requests = useChat((s) => requestCount(s.conversations));
  const online = useOnlineTeammates();
  const [newChat, setNewChat] = useState<null | 'chat' | 'group'>(null);
  const [composer, setComposer] = useState(false);

  // the posts preview needs the first page of the feed (the Feed tab reuses it)
  useEffect(() => {
    if (!useFeed.getState().lists.all?.loaded) void loadPosts('all');
    void loadPinned();
  }, []);

  const postsToday = useFeed((s) => {
    const since = Date.now() - 86_400_000;
    return (s.lists.all?.ids ?? []).filter((id) => s.byId[id] && parseTs(s.byId[id].created_at) > since).length;
  });

  const summary =
    unread + requests === 0
      ? "You're all caught up."
      : [unread > 0 && plural(unread, 'unread message'), requests > 0 && plural(requests, 'message request')].filter(Boolean).join(' and ') +
        ' waiting.';

  return (
    <div className="h-full overflow-y-auto scroll-thin">
      <div className="mx-auto flex max-w-5xl flex-col gap-7 px-4 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 md:pt-8">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm text-ink-3">{dateFmt.format(new Date())}</p>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">
              {greeting()}, {firstName(me?.full_name) || 'there'}
            </h1>
            <p className="mt-1 text-[15px] text-ink-2">{summary}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setComposer(true)}>
              <PenSquare className="size-4" aria-hidden="true" /> New post
            </Button>
            <Button onClick={() => setNewChat('chat')}>
              <MessageCirclePlus className="size-4" aria-hidden="true" /> New chat
            </Button>
          </div>
        </header>

        <dl className="grid grid-cols-3 divide-x divide-line overflow-hidden rounded-2xl border border-line bg-surface">
          <Stat label="Unread" value={unread} to="/chats" />
          <Stat label="Online now" value={online.length} to="/people" />
          <Stat label="Posts today" value={postsToday} to="/feed" />
        </dl>

        <div className="grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex min-w-0 flex-col gap-7">
            <RecentChats onNewChat={() => setNewChat('chat')} />
            <LatestPosts onPost={() => setComposer(true)} />
          </div>
          <div className="flex min-w-0 flex-col gap-7">
            <OnlineList people={online} />
            <Celebrations />
            <Shortcuts onNewGroup={() => setNewChat('group')} onPost={() => setComposer(true)} />
          </div>
        </div>
      </div>

      <NewChatModal open={newChat !== null} group={newChat === 'group'} onClose={() => setNewChat(null)} />
      <PostComposer open={composer} initialFiles={null} onClose={() => setComposer(false)} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* pieces                                                               */
/* ------------------------------------------------------------------ */

function Stat({ label, value, to }: { label: string; value: number; to: string }) {
  return (
    <Link to={to} className="px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5">
      <dt className="truncate text-[13px] text-ink-3">{label}</dt>
      <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink">{value > 99 ? '99+' : value}</dd>
    </Link>
  );
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SeeAll({ to, children = 'See all' }: { to: string; children?: ReactNode }) {
  return (
    <Link to={to} className="text-sm font-medium text-ink-3 hover:text-ink">
      {children}
    </Link>
  );
}

const box = 'rounded-2xl border border-line bg-surface';

function RecentChats({ onNewChat }: { onNewChat: () => void }) {
  const conversations = useChat((s) => s.conversations);
  const loaded = useChat((s) => s.loaded);
  const list = useMemo(
    () =>
      Object.values(conversations)
        .filter((c) => c.my_state === 'active' && (c.type === 'group' || c.last_message_preview !== null))
        .sort(
          (a, b) =>
            Number(b.unread_count > 0 && !b.muted) - Number(a.unread_count > 0 && !a.muted) ||
            (a.last_message_at < b.last_message_at ? 1 : -1),
        )
        .slice(0, 5),
    [conversations],
  );

  return (
    <Section title="Recent chats" action={<SeeAll to="/chats" />}>
      <div className={cn(box, 'p-1.5')}>
        {!loaded ? (
          <div className="space-y-1 p-1.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 p-1.5">
                <Skeleton className="size-11 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-1/3" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[15px] font-medium text-ink">No conversations yet</p>
            <p className="mt-1 text-sm text-ink-3">Message a teammate or start a group for your project.</p>
            <Button variant="secondary" size="sm" className="mt-4" onClick={onNewChat}>
              <MessageCirclePlus className="size-4" aria-hidden="true" /> Start a chat
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col">
            {list.map((c) => (
              <li key={c.id}>
                <RecentRow c={c} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

function RecentRow({ c }: { c: Conversation }) {
  const title = useConversationTitle(c);
  return <ConversationRow c={c} title={title} active={false} />;
}

function LatestPosts({ onPost }: { onPost: () => void }) {
  const loaded = useFeed((s) => Boolean(s.lists.all?.loaded));
  const ids = useFeed((s) => s.lists.all?.ids);
  const pinnedIds = useFeed((s) => s.pinned);
  const byId = useFeed((s) => s.byId);

  const pinned = pinnedIds.map((id) => byId[id]).find((p): p is Post => Boolean(p));
  const latest = (ids ?? [])
    .filter((id) => !pinnedIds.includes(id))
    .map((id) => byId[id])
    .filter((p): p is Post => Boolean(p))
    .slice(0, pinned ? 2 : 3);
  const posts = pinned ? [pinned, ...latest] : latest;

  return (
    <Section title="Latest posts" action={<SeeAll to="/feed">Open feed</SeeAll>}>
      <div className={box}>
        {!loaded && posts.length === 0 ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        ) : posts.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[15px] font-medium text-ink">Nothing posted yet</p>
            <p className="mt-1 text-sm text-ink-3">Share an update, a photo or a win with the team.</p>
            <Button variant="secondary" size="sm" className="mt-4" onClick={onPost}>
              <PenSquare className="size-4" aria-hidden="true" /> Write a post
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {posts.map((p) => (
              <li key={p.id}>
                <PostTeaser post={p} pinned={p === pinned} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

function PostTeaser({ post, pinned }: { post: Post; pinned?: boolean }) {
  const author = useProfile(post.author_id);
  const photos = post.media.filter((m) => m.kind === 'image').length;
  const videos = post.media.length - photos;
  const mediaText = [photos > 0 && plural(photos, 'photo'), videos > 0 && plural(videos, 'video')].filter(Boolean).join(', ');
  return (
    <Link to="/feed" className="flex gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2/60">
      <Avatar profile={author} size={36} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-sm font-semibold text-ink">{author?.full_name ?? 'Someone'}</span>
          <span className="shrink-0 text-xs text-ink-3">{formatRelative(post.created_at)}</span>
          {pinned && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ink-3">
              <Pin className="size-3 rotate-45" aria-hidden="true" /> Pinned
            </span>
          )}
        </span>
        {post.body && <span className="mt-0.5 line-clamp-2 block text-sm leading-snug text-ink-2">{post.body}</span>}
        <span className="mt-1.5 flex items-center gap-3 text-xs text-ink-3">
          {mediaText && (
            <span className="inline-flex items-center gap-1">
              <ImagePlus className="size-3.5" aria-hidden="true" /> {mediaText}
            </span>
          )}
          <span>{plural(post.likes.length, 'like')}</span>
          <span>{plural(post.comment_count, 'comment')}</span>
        </span>
      </span>
    </Link>
  );
}

function OnlineList({ people }: { people: Profile[] }) {
  const navigate = useNavigate();
  const shown = people.slice(0, 6);
  const open = async (p: Profile) => {
    try {
      const id = await openDirectWith(p.id);
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, 'Could not open the chat');
    }
  };
  return (
    <Section title="Online now" action={people.length > shown.length ? <SeeAll to="/people">{`All ${people.length}`}</SeeAll> : undefined}>
      <div className={cn(box, 'p-1.5')}>
        {shown.length === 0 ? (
          <p className="px-3 py-4 text-sm text-ink-3">Nobody else is online right now.</p>
        ) : (
          <ul>
            {shown.map((p) => {
              const state = presenceOf(p, true);
              const sub = p.status_text || (state === 'online' ? p.role || PRESENCE_LABEL[state] : PRESENCE_LABEL[state]);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => void open(p)}
                    className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
                    aria-label={`Message ${p.full_name}`}
                  >
                    <Avatar profile={p} size={34} online />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{p.full_name}</span>
                      <span className="block truncate text-xs text-ink-3">{sub}</span>
                    </span>
                    <MessageCircle className="size-4 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Section>
  );
}

function Celebrations() {
  const { anniversaries, newcomers } = useTeamHighlights();
  const me = useAuth((s) => s.profile?.id);
  if (anniversaries.length === 0 && newcomers.length === 0) return null;
  const items = [
    ...anniversaries.map(({ p, a }) => ({
      p,
      text: `${plural(a.years, 'year')} at the company ${a.inDays === 0 ? 'today' : a.inDays === 1 ? 'tomorrow' : `in ${a.inDays} days`}${p.id === me ? ' (you)' : ''}`,
    })),
    ...newcomers.map((p) => ({ p, text: p.role ? `New · ${p.role}` : 'Just joined' })),
  ].slice(0, 5);
  return (
    <Section title="Team news">
      <ul className={cn(box, 'p-1.5')}>
        {items.map(({ p, text }) => (
          <li key={`${p.id}-${text}`}>
            <Link to={`/u/${p.id}`} className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface-2">
              <Avatar profile={p} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{p.full_name}</span>
                <span className="block truncate text-xs text-ink-3">{text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Shortcuts({ onNewGroup, onPost }: { onNewGroup: () => void; onPost: () => void }) {
  const row = 'flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-2';
  const icon = 'size-[18px] text-ink-3';
  return (
    <Section title="Shortcuts">
      <div className={cn(box, 'p-1.5')}>
        <button type="button" className={row} onClick={onNewGroup}>
          <Users className={icon} aria-hidden="true" /> <span className="flex-1">Create a group</span>
          <ChevronRight className="size-4 text-ink-3" aria-hidden="true" />
        </button>
        <button type="button" className={row} onClick={onPost}>
          <ImagePlus className={icon} aria-hidden="true" /> <span className="flex-1">Share a photo or video</span>
          <ChevronRight className="size-4 text-ink-3" aria-hidden="true" />
        </button>
        <Link to="/people" className={row}>
          <UserSearch className={icon} aria-hidden="true" /> <span className="flex-1">Find someone</span>
          <ChevronRight className="size-4 text-ink-3" aria-hidden="true" />
        </Link>
      </div>
    </Section>
  );
}
