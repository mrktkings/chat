import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ArrowLeft,
  Ban,
  BellOff,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Inbox,
  Lock,
  MessageCirclePlus,
  Mic,
  Pin,
  RefreshCw,
  Video,
} from 'lucide-react';
import { cn, firstName } from '../../lib/utils';
import { formatListTime } from '../../lib/time';
import { myId } from '../../stores/auth';
import { isVisibleRequest, loadConversations, openDirectWith, requestCount, useChat } from '../../stores/chat';
import { activeProfiles, matchesQuery, useTeam } from '../../stores/team';
import { useDrafts } from '../../stores/drafts';
import { toastError } from '../../stores/toast';
import type { Conversation } from '../../types';
import { Avatar, ConversationAvatar, otherMemberId } from '../Avatar';
import { SearchInput } from '../PeoplePicker';
import { Button, CountBadge, EmptyState, IconButton, Skeleton } from '../ui';
import { ChatsArt, PeopleArt } from '../art';
import { NewChatModal } from './NewChatModal';
import { OnlineNowRow } from '../OnlineNow';

type Filter = 'all' | 'unread' | 'groups' | 'requests';

export function useConversationTitle(c: Conversation | undefined): string {
  const otherId = c && c.type === 'direct' ? otherMemberId(c) : null;
  const other = useTeam((s) => (otherId ? s.profiles[otherId] : undefined));
  if (!c) return '';
  if (c.type === 'group') return c.title || 'Group';
  return other?.full_name ?? 'Unknown';
}

export function ChatList({ activeId }: { activeId?: string }) {
  const conversations = useChat((s) => s.conversations);
  const loaded = useChat((s) => s.loaded);
  const loadError = useChat((s) => s.loadError);
  const profiles = useTeam((s) => s.profiles);
  const online = useTeam((s) => s.online);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [newOpen, setNewOpen] = useState(false);
  const navigate = useNavigate();
  const me = myId();
  const requests = useChat((s) => requestCount(s.conversations));
  // Once the last request is answered, go back to the full list, where an accepted chat now lives.
  if (filter === 'requests' && requests === 0) setFilter('all');

  const titleOf = (c: Conversation) => {
    if (c.type === 'group') return c.title || 'Group';
    const other = otherMemberId(c);
    return (other && profiles[other]?.full_name) || 'Unknown';
  };

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (
      Object.values(conversations)
        .filter((c) => c.type === 'group' || c.last_message_preview !== null || c.id === activeId)
        // requests live in their own list until they're accepted
        .filter((c) => (filter === 'requests' ? isVisibleRequest(c) : c.my_state !== 'pending'))
        .filter((c) => (filter === 'unread' ? c.unread_count > 0 : filter === 'groups' ? c.type === 'group' : true))
        .filter((c) => {
          if (!needle) return true;
          if (titleOf(c).toLowerCase().includes(needle)) return true;
          if (c.type === 'direct') {
            const other = profiles[otherMemberId(c) ?? ''];
            return other ? matchesQuery(other, needle) : false;
          }
          return false;
        })
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (a.last_message_at < b.last_message_at ? 1 : -1))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, q, filter, activeId, profiles]);

  const peopleMatches = useMemo(() => {
    if (!q.trim()) return [];
    return activeProfiles(profiles)
      .filter((p) => p.id !== me && matchesQuery(p, q))
      .slice(0, 8);
  }, [q, profiles, me]);

  const startChat = async (userId: string) => {
    try {
      const id = await openDirectWith(userId);
      setQ('');
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, 'Could not open the chat');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 px-4 pb-2 pt-4">
        <div className="flex items-center justify-between">
          {filter === 'requests' ? (
            <div className="flex min-w-0 items-center gap-1">
              <IconButton label="Back to all chats" onClick={() => setFilter('all')} className="-ml-2">
                <ArrowLeft />
              </IconButton>
              <h1 className="truncate font-display text-[1.6rem] font-bold tracking-tight text-ink">Requests</h1>
            </div>
          ) : (
            <h1 className="font-display text-[1.75rem] font-bold tracking-tight text-ink">Chats</h1>
          )}
          <IconButton label="New chat" variant="primary" onClick={() => setNewOpen(true)}>
            <MessageCirclePlus />
          </IconButton>
        </div>
        <SearchInput value={q} onChange={setQ} placeholder="Search chats or people" className="mt-3" />
        <div className="no-scrollbar -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4" role="tablist" aria-label="Filter chats">
          {(
            [['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups'], ...(requests > 0 ? ([['requests', 'Requests']] as const) : [])] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={cn(
                'relative flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-200 pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:inset-x-0',
                filter === value ? 'bg-brand-gradient text-white shadow-glow' : 'bg-surface-2 text-ink-2 hover:text-ink',
              )}
            >
              {value === 'requests' && <Inbox className="size-3.5" aria-hidden="true" />}
              {label}
              {value === 'requests' && requests > 0 && (
                <span
                  className={cn(
                    'grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] font-bold',
                    filter === value ? 'bg-white/25 text-white' : 'bg-accent text-on-accent',
                  )}
                >
                  {requests}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin pb-3">
        {!loaded ? (
          <div className="space-y-1 px-2 pt-2">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-2 py-2.5">
                <Skeleton className="size-12 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-1/2" />
                  <Skeleton className="h-3 w-3/4" />
                </div>
              </div>
            ))}
          </div>
        ) : loadError && list.length === 0 ? (
          <EmptyState
            icon={<RefreshCw />}
            title="Couldn't load chats"
            body={loadError}
            action={
              <Button variant="secondary" onClick={() => void loadConversations()}>
                Try again
              </Button>
            }
          />
        ) : list.length === 0 && peopleMatches.length === 0 && !(filter === 'all' && requests > 0 && !q) ? (
          q ? (
            <EmptyState art={<PeopleArt className="w-[170px]" />} title="No matches" body={`No chats or people match “${q}”.`} />
          ) : filter !== 'all' ? (
            <p className="px-6 py-10 text-center text-sm text-ink-3">{filter === 'unread' ? "You're all caught up." : 'No groups yet.'}</p>
          ) : (
            <EmptyState
              art={<ChatsArt />}
              title="No chats yet"
              body="Start a conversation with a teammate or create a group."
              action={
                <Button onClick={() => setNewOpen(true)}>
                  <MessageCirclePlus className="size-4" aria-hidden="true" /> Start a chat
                </Button>
              }
            />
          )
        ) : (
          <>
            {filter === 'all' && !q && <OnlineNowRow size={50} className="px-3 pb-1 pt-1" />}
            {filter === 'all' && requests > 0 && !q && <RequestsEntry count={requests} onOpen={() => setFilter('requests')} />}
            {filter === 'requests' && list.length > 0 && (
              <p className="flex items-start gap-2 px-5 pb-2 pt-1 text-[13px] text-ink-2">
                <Lock className="mt-0.5 size-3.5 shrink-0 text-brand-text" aria-hidden="true" />
                Open a request to accept or decline it. People can't see that you've read their messages until you accept.
              </p>
            )}
            <ul className="flex flex-col gap-0.5 px-2 pt-1">
              {list.map((c, i) => (
                <li key={c.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }}>
                  <ConversationRow c={c} title={titleOf(c)} active={c.id === activeId} />
                </li>
              ))}
            </ul>
            {peopleMatches.length > 0 && (
              <div className="mt-3 px-2">
                <p className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-ink-3">People</p>
                <ul>
                  {peopleMatches.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => void startChat(p.id)}
                        className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left hover:bg-surface-2"
                      >
                        <Avatar profile={p} size={42} online={Boolean(online[p.id])} />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate font-semibold text-ink">{p.full_name}</span>
                            {p.is_private && <Lock className="size-3.5 shrink-0 text-ink-3" aria-label="Private account" />}
                          </span>
                          <span className="block truncate text-[13px] text-ink-3">{[p.role, p.company].filter(Boolean).join(' · ')}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>

      <NewChatModal open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}

function RequestsEntry({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <div className="px-2 pb-1 pt-1">
      <button
        type="button"
        onClick={onOpen}
        className="group flex w-full animate-rise items-center gap-3 rounded-2xl border border-brand-text/25 bg-brand-soft/70 px-3 py-2.5 text-left transition-colors hover:bg-brand-soft"
      >
        <span className="relative grid size-[50px] shrink-0 place-items-center rounded-full bg-brand-gradient text-white shadow-glow">
          <span className="absolute inset-0 animate-ping-soft rounded-full bg-brand/40" aria-hidden="true" />
          <Inbox className="relative size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink">Message requests</span>
          <span className="block truncate text-sm text-ink-2">{count === 1 ? '1 request is' : `${count} requests are`} waiting for you</span>
        </span>
        <CountBadge count={count} label="requests" />
        <ChevronRight className="size-5 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </button>
    </div>
  );
}

const kindIcon: Record<string, typeof ImageIcon> = {
  image: ImageIcon,
  video: Video,
  audio: Mic,
  file: FileText,
  deleted: Ban,
};

export function ConversationRow({ c, title, active }: { c: Conversation; title: string; active: boolean }) {
  const me = myId();
  const typingMap = useChat((s) => s.typing[c.id]);
  const sender = useTeam((s) => (c.last_message_sender ? s.profiles[c.last_message_sender] : undefined));
  const now = Date.now();
  const typers = typingMap ? Object.entries(typingMap).filter(([, until]) => until > now) : [];
  const unread = c.unread_count > 0;
  const request = c.my_state === 'pending';
  const Icon = c.last_message_kind ? kindIcon[c.last_message_kind] : undefined;
  const inviter = useTeam((s) => (request && c.invited_by ? s.profiles[c.invited_by] : undefined));
  const draft = useDrafts((s) => (active ? undefined : s[c.id]));

  let prefix = '';
  if (c.last_message_kind !== 'system' && c.last_message_kind !== 'deleted' && c.last_message_preview) {
    if (c.last_message_sender === me) prefix = 'You: ';
    else if (c.type === 'group' && sender) prefix = `${firstName(sender.full_name)}: `;
  }

  return (
    <Link
      to={`/chats/${c.id}`}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors duration-150',
        active ? 'bg-brand-soft' : unread ? 'bg-brand-soft/35 hover:bg-brand-soft/60' : 'hover:bg-surface-2',
      )}
    >
      {active && <span aria-hidden="true" className="absolute inset-y-3 left-0 w-1 rounded-full bg-brand-gradient" />}
      <ConversationAvatar conversation={c} size={50} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={cn('truncate text-[15px] text-ink', unread ? 'font-bold' : 'font-semibold')}>{title}</span>
          <span className={cn('shrink-0 text-xs tabular-nums', unread ? 'font-bold text-brand-text' : 'text-ink-3')}>
            {formatListTime(c.last_message_preview !== null ? c.last_message_at : c.created_at)}
          </span>
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className={cn('flex min-w-0 flex-1 items-center gap-1 truncate text-sm', unread ? 'font-medium text-ink' : 'text-ink-2')}>
            {request && c.type === 'group' ? (
              <span className="truncate font-medium text-brand-text">
                {inviter ? `${firstName(inviter.full_name)} invited you to join` : 'You were invited to join'}
              </span>
            ) : draft && typers.length === 0 ? (
              <>
                <span className="shrink-0 font-semibold text-accent">Draft:</span>
                <span className="truncate">{draft}</span>
              </>
            ) : typers.length > 0 ? (
              <span className="flex items-center gap-1 truncate font-medium text-brand-text">
                <span className="flex gap-0.5" aria-hidden="true">
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="size-1 animate-typing rounded-full bg-current" style={{ animationDelay: `${i * 0.18}s` }} />
                  ))}
                </span>
                typing
              </span>
            ) : c.last_message_preview === null ? (
              <span className="truncate italic text-ink-3">{c.type === 'group' ? 'New group' : 'Say hello 👋'}</span>
            ) : (
              <>
                {prefix && <span className="shrink-0">{prefix}</span>}
                {Icon && <Icon className="size-4 shrink-0 text-ink-3" aria-hidden="true" />}
                <span className={cn('truncate', (c.last_message_kind === 'system' || c.last_message_kind === 'deleted') && 'italic')}>
                  {c.last_message_preview}
                </span>
              </>
            )}
          </span>
          {request && (
            <span className="shrink-0 rounded-full bg-accent px-1.5 py-px text-[10px] font-bold uppercase tracking-wide text-on-accent">Request</span>
          )}
          {c.pinned && <Pin className="size-3.5 shrink-0 rotate-45 text-ink-3" aria-label="Pinned" />}
          {c.muted && <BellOff className="size-3.5 shrink-0 text-ink-3" aria-label="Muted" />}
          <CountBadge count={c.unread_count} muted={c.muted} />
        </span>
      </span>
    </Link>
  );
}
