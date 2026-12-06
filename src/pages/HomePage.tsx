import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  Heart,
  ImagePlus,
  MessageCircle,
  MessageCirclePlus,
  Newspaper,
  PartyPopper,
  Pin,
  Sparkles,
  UserSearch,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { APP_NAME } from '../lib/config';
import { formatRelative, parseTs } from '../lib/time';
import { cn, firstName, plural } from '../lib/utils';
import { useAuth } from '../stores/auth';
import { requestCount, totalUnread, useChat } from '../stores/chat';
import { loadPinned, loadPosts, useFeed } from '../stores/feed';
import { useProfile, useTeam } from '../stores/team';
import type { Post } from '../types';
import { Avatar } from '../components/Avatar';
import { ChatsArt, FeedArt, StarField } from '../components/art';
import { ConversationRow, useConversationTitle } from '../components/chat/ChatList';
import { NewChatModal } from '../components/chat/NewChatModal';
import { PostComposer } from '../components/feed/PostComposer';
import { useTeamHighlights } from '../components/feed/TeamHighlights';
import { OnlineNowRow, useOnlineTeammates } from '../components/OnlineNow';
import { Button, Skeleton } from '../components/ui';
import type { Conversation } from '../types';

const dateFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Up late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  if (h < 22) return 'Good evening';
  return 'Up late';
}

export default function HomePage() {
  const me = useAuth((s) => s.profile);
  const unread = useChat((s) => totalUnread(s.conversations));
  const requests = useChat((s) => requestCount(s.conversations));
  const online = useOnlineTeammates();
  const [newChat, setNewChat] = useState<null | 'chat' | 'group'>(null);
  const [composer, setComposer] = useState(false);

  // the feed preview needs the first page of posts (the Feed tab reuses it)
  useEffect(() => {
    if (!useFeed.getState().lists.all?.loaded) void loadPosts('all');
    void loadPinned();
  }, []);

  const text = greeting();
  const postsToday = useFeed((s) => {
    const since = Date.now() - 86_400_000;
    return (s.lists.all?.ids ?? []).filter((id) => s.byId[id] && parseTs(s.byId[id].created_at) > since).length;
  });

  const summary =
    unread + requests === 0
      ? "You're all caught up — nice! ✨"
      : [unread > 0 && `${plural(unread, 'unread message')}`, requests > 0 && plural(requests, 'message request')].filter(Boolean).join(' and ') +
        ' waiting for you.';

  return (
    <div className="h-full overflow-y-auto scroll-thin">
      <div className="mx-auto flex max-w-6xl flex-col gap-5 px-3 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-5 md:pt-5">
        {/* ---------------- hero ---------------- */}
        <section className="relative animate-rise overflow-hidden rounded-[28px] bg-hero p-5 text-white shadow-pop sm:p-7" aria-label="Welcome">
          <StarField count={34} seed={5} />
          <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-24 size-72 animate-blob rounded-full bg-[color-mix(in_oklab,var(--fc-accent)_45%,transparent)] blur-3xl" />
          <span aria-hidden="true" className="pointer-events-none absolute -bottom-28 left-1/3 size-72 animate-blob rounded-full bg-[color-mix(in_oklab,var(--fc-grad-a)_50%,transparent)] blur-3xl [animation-delay:-7s]" />
          <ChatsArt className="pointer-events-none absolute -right-4 top-4 hidden w-[230px] opacity-90 md:block lg:right-6" />

          <div className="relative max-w-xl">
            <p className="text-sm font-semibold text-white/75">{dateFmt.format(new Date())}</p>
            <h1 className="mt-1 font-display text-[2.1rem] font-bold leading-[1.05] tracking-tight sm:text-[2.75rem]">
              {text},{' '}
              <span className="whitespace-nowrap">
                <span className="text-gradient animate-gradient [--fc-brand-text:#fff]">{firstName(me?.full_name) || 'there'}</span>{' '}
                <span className="inline-block origin-[70%_70%] animate-wave" aria-hidden="true">
                  👋
                </span>
              </span>
            </h1>
            <p className="mt-2 text-[15px] text-white/85 sm:text-base">{summary}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link
                to="/chats"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-4 text-[15px] font-bold sm:px-5 text-[#140b2e] shadow-[0_10px_30px_-10px_rgb(0_0_0/0.5)] transition-transform hover:scale-[1.03] active:scale-[0.98]"
              >
                <MessageCircle className="size-[18px]" aria-hidden="true" /> {unread > 0 ? 'Catch up' : 'Open chats'}
              </Link>
              <button
                type="button"
                onClick={() => setComposer(true)}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-white/15 px-4 text-[15px] font-bold sm:px-5 text-white ring-1 ring-white/25 backdrop-blur transition-colors hover:bg-white/25"
              >
                <ImagePlus className="size-[18px]" aria-hidden="true" /> Share something
              </button>
            </div>
          </div>

          <dl className="relative mt-6 grid grid-cols-3 gap-2 sm:max-w-lg">
            <Stat label="Unread" value={unread} to="/chats" />
            <Stat label="Online" value={online.length} to="/people" />
            <Stat label="Posts today" value={postsToday} to="/feed" />
          </dl>
        </section>

        {/* ---------------- online now ---------------- */}
        <Card
          title="Online now"
          icon={<span className="relative flex size-2.5"><span className="absolute inset-0 animate-ping-soft rounded-full bg-online" /><span className="relative size-2.5 rounded-full bg-online" /></span>}
          action={<SeeAll to="/people">Everyone</SeeAll>}
          delay={60}
        >
          <OnlineNowRow size={58} withMe empty="Nobody else is online right now — leave them a message!" />
        </Card>

        {/* ---------------- quick actions ---------------- */}
        <section aria-label="Quick actions" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <QuickAction icon={MessageCirclePlus} label="New chat" sub="Message a teammate" tone="grape" onClick={() => setNewChat('chat')} delay={90} />
          <QuickAction icon={Users} label="New group" sub="Start a room" tone="candy" onClick={() => setNewChat('group')} delay={120} />
          <QuickAction icon={ImagePlus} label="Share a post" sub="Photo, video or news" tone="sea" onClick={() => setComposer(true)} delay={150} />
          <QuickAction icon={UserSearch} label="Find people" sub="Browse your team" tone="lime" to="/people" delay={180} />
        </section>

        {/* ---------------- chats + feed ---------------- */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <RecentChats onNewChat={() => setNewChat('chat')} />
          <div className="flex min-w-0 flex-col gap-5">
            <FromTheFeed onPost={() => setComposer(true)} />
            <Celebrations />
          </div>
        </div>

        <p className="pt-2 text-center text-xs text-ink-3">
          {APP_NAME} · private to your team <Heart className="mb-0.5 inline size-3 fill-like text-like" aria-hidden="true" />
        </p>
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
    <Link to={to} className="group rounded-2xl bg-white/10 px-3 py-2.5 ring-1 ring-white/15 backdrop-blur transition-colors hover:bg-white/20">
      <dt className="truncate text-xs font-semibold text-white/75">{label}</dt>
      <dd className="font-display text-[1.65rem] font-bold leading-tight tabular-nums">{value > 99 ? '99+' : value}</dd>
    </Link>
  );
}

function Card({
  title,
  icon,
  action,
  children,
  delay = 0,
  className,
}: {
  title: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn('animate-rise rounded-3xl border border-line bg-surface p-4 shadow-soft sm:p-5', className)}
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink">
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SeeAll({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="group inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm font-semibold text-brand-text hover:bg-brand-soft">
      {children}
      <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </Link>
  );
}

const TONES: Record<'grape' | 'candy' | 'sea' | 'lime', { tile: string; glow: string }> = {
  grape: { tile: 'linear-gradient(135deg, #8b5cf6, #6d28d9)', glow: 'rgb(139 92 246 / 0.35)' },
  candy: { tile: 'linear-gradient(135deg, #fb7185, #f97316)', glow: 'rgb(251 113 133 / 0.35)' },
  sea: { tile: 'linear-gradient(135deg, #22d3ee, #3b82f6)', glow: 'rgb(34 211 238 / 0.32)' },
  lime: { tile: 'linear-gradient(135deg, #34d399, #65a30d)', glow: 'rgb(52 211 153 / 0.32)' },
};

function QuickAction({
  icon: Icon,
  label,
  sub,
  tone,
  onClick,
  to,
  delay,
}: {
  icon: LucideIcon;
  label: string;
  sub: string;
  tone: keyof typeof TONES;
  onClick?: () => void;
  to?: string;
  delay: number;
}) {
  const t = TONES[tone];
  const body = (
    <>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-8 size-28 rounded-full opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
        style={{ background: t.glow }}
      />
      <span
        className="relative grid size-12 place-items-center rounded-2xl text-white shadow-[0_10px_24px_-10px_var(--g)] transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110"
        style={{ backgroundImage: t.tile, '--g': t.glow } as CSSProperties}
      >
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <span className="relative mt-3 block font-display text-[17px] font-semibold text-ink">{label}</span>
      <span className="relative block text-[13px] text-ink-3">{sub}</span>
    </>
  );
  const cls =
    'group relative block animate-rise overflow-hidden rounded-3xl border border-line bg-surface p-4 text-left shadow-soft transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-1 hover:border-brand-text/30 hover:shadow-pop active:translate-y-0 sm:p-5';
  return to ? (
    <Link to={to} className={cls} style={{ animationDelay: `${delay}ms` }}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls} style={{ animationDelay: `${delay}ms` }}>
      {body}
    </button>
  );
}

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
    <Card title="Jump back in" icon={<MessageCircle className="size-5 text-brand-text" aria-hidden="true" />} action={<SeeAll to="/chats">All chats</SeeAll>} delay={200} className="lg:self-start">
      {!loaded ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 px-1">
              <Skeleton className="size-12 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-1/2" />
                <Skeleton className="h-3 w-3/4" />
              </div>
            </div>
          ))}
        </div>
      ) : list.length === 0 ? (
        <div className="flex flex-col items-center py-4 text-center">
          <ChatsArt className="w-[160px]" />
          <p className="mt-3 font-display text-lg font-semibold text-ink">No chats yet</p>
          <p className="mt-1 max-w-xs text-sm text-ink-2">Say hi to a teammate or start a group for your project.</p>
          <Button className="mt-4" onClick={onNewChat}>
            <MessageCirclePlus className="size-4" aria-hidden="true" /> Start a chat
          </Button>
        </div>
      ) : (
        <ul className="-mx-2 flex flex-col gap-0.5">
          {list.map((c) => (
            <li key={c.id}>
              <RecentRow c={c} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function RecentRow({ c }: { c: Conversation }) {
  const title = useConversationTitle(c);
  return <ConversationRow c={c} title={title} active={false} />;
}

function FromTheFeed({ onPost }: { onPost: () => void }) {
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

  return (
    <Card title="From the feed" icon={<Newspaper className="size-5 text-brand-text" aria-hidden="true" />} action={<SeeAll to="/feed">Open feed</SeeAll>} delay={240}>
      {!loaded && !pinned ? (
        <div className="space-y-3">
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : !pinned && latest.length === 0 ? (
        <div className="flex flex-col items-center py-3 text-center">
          <FeedArt className="w-[150px]" />
          <p className="mt-2 text-sm text-ink-2">No posts yet — be the first to share a win.</p>
          <Button size="sm" className="mt-3" onClick={onPost}>
            <ImagePlus className="size-4" aria-hidden="true" /> Create a post
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {pinned && (
            <li>
              <PostTeaser post={pinned} pinned />
            </li>
          )}
          {latest.map((p) => (
            <li key={p.id}>
              <PostTeaser post={p} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PostTeaser({ post, pinned }: { post: Post; pinned?: boolean }) {
  const author = useProfile(post.author_id);
  const photos = post.media.filter((m) => m.kind === 'image').length;
  const videos = post.media.length - photos;
  const mediaText = [photos > 0 && plural(photos, 'photo'), videos > 0 && plural(videos, 'video')].filter(Boolean).join(' · ');
  return (
    <Link
      to="/feed"
      className={cn(
        'group relative block overflow-hidden rounded-2xl border p-3 transition-colors',
        pinned ? 'border-transparent bg-brand-soft hover:brightness-[0.98]' : 'border-line bg-surface-2/60 hover:bg-surface-2',
      )}
    >
      {pinned && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-brand-gradient" />}
      <div className="flex items-center gap-2.5">
        <Avatar profile={author} size={32} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink">{author?.full_name ?? 'Someone'}</span>
          <span className="block text-xs text-ink-3">{formatRelative(post.created_at)}</span>
        </span>
        {pinned && (
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-gradient px-2 py-0.5 text-[11px] font-bold text-white">
            <Pin className="size-3 rotate-45" aria-hidden="true" /> Pinned
          </span>
        )}
      </div>
      {post.body && <p className="mt-2 line-clamp-2 text-[14px] leading-snug text-ink-2">{post.body}</p>}
      <div className="mt-2 flex items-center gap-3 text-xs font-medium text-ink-3">
        {mediaText && (
          <span className="inline-flex items-center gap-1">
            <ImagePlus className="size-3.5" aria-hidden="true" /> {mediaText}
          </span>
        )}
        <span className="inline-flex items-center gap-1">
          <Heart className={cn('size-3.5', post.likes.length > 0 && 'fill-like text-like')} aria-hidden="true" /> {post.likes.length}
        </span>
        <span className="inline-flex items-center gap-1">
          <MessageCircle className="size-3.5" aria-hidden="true" /> {post.comment_count}
        </span>
      </div>
    </Link>
  );
}

function Celebrations() {
  const { anniversaries, newcomers } = useTeamHighlights();
  const me = useAuth((s) => s.profile?.id);
  const online = useTeam((s) => s.online);
  if (anniversaries.length === 0 && newcomers.length === 0) return null;
  const items = [
    ...anniversaries.map(({ p, a }) => ({
      p,
      tag: a.inDays === 0 ? 'Today!' : a.inDays === 1 ? 'Tomorrow' : `In ${a.inDays} days`,
      text: `${plural(a.years, 'year')} at the company${p.id === me ? ' — congrats!' : ''}`,
      icon: <PartyPopper className="size-3.5" aria-hidden="true" />,
    })),
    ...newcomers.map((p) => ({
      p,
      tag: 'New',
      text: p.role ? `Joined as ${p.role}` : 'Just joined the team',
      icon: <Sparkles className="size-3.5" aria-hidden="true" />,
    })),
  ].slice(0, 5);
  return (
    <Card title="Celebrate the team" icon={<span aria-hidden="true">🎉</span>} delay={280}>
      <ul className="flex flex-col gap-2">
        {items.map(({ p, tag, text, icon }) => (
          <li key={`${p.id}-${tag}`}>
            <Link to={`/u/${p.id}`} className="flex items-center gap-3 rounded-2xl px-2 py-1.5 transition-colors hover:bg-surface-2">
              <Avatar profile={p} size={40} online={Boolean(online[p.id])} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-ink">{p.full_name}</span>
                <span className="block truncate text-xs text-ink-3">{text}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-on-accent">
                {icon}
                {tag}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
