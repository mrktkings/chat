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
import { myId, useAuth } from '../../stores/auth';
import { isSelfSpace, isVisibleRequest, loadConversations, openDirectWith, openMyFiles, requestCount, useChat } from '../../stores/chat';
import { activeProfiles, matchesQuery, useTeam } from '../../stores/team';
import { useDrafts } from '../../stores/drafts';
import { toastError } from '../../stores/toast';
import type { Conversation } from '../../types';
import { Avatar, ConversationAvatar, otherMemberId } from '../Avatar';
import { SearchInput } from '../PeoplePicker';
import { NotificationPrompt } from '../NotificationPrompt';
import { Button, ChipTabs, CountBadge, EmptyState, IconButton, Skeleton } from '../ui';
import { ChatsArt, PeopleArt } from '../art';
import { NewChatModal } from './NewChatModal';
import { ColleaguesPreview } from '../OnlineNow';

type Filter = 'all' | 'unread' | 'groups' | 'requests';

export function useConversationTitle(c: Conversation | undefined): string {
  const otherId = c && c.type === 'direct' ? otherMemberId(c) : null;
  const other = useTeam((s) => (otherId ? s.profiles[otherId] : undefined));
  if (!c) return '';
  if (isSelfSpace(c)) return 'You';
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
    if (isSelfSpace(c, me)) return 'You';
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
        .filter((c) => (filter === 'unread' ? c.unread_count > 0 : filter === 'groups' ? c.type === 'group' && !isSelfSpace(c, me) : true))
        .filter((c) => {
          if (!needle) return true;
          if (titleOf(c).toLowerCase().includes(needle)) return true;
          if (isSelfSpace(c, me)) return 'my files'.includes(needle);
          if (c.type === 'direct') {
            const other = profiles[otherMemberId(c) ?? ''];
            return other ? matchesQuery(other, needle) : false;
          }
          return false;
        })
        // "You" (your own space) always sits at the top, then pinned chats, then the newest
        .sort(
          (a, b) =>
            Number(isSelfSpace(b, me)) - Number(isSelfSpace(a, me)) ||
            Number(b.pinned) - Number(a.pinned) ||
            (a.last_message_at < b.last_message_at ? 1 : -1),
        )
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, q, filter, activeId, profiles, me]);

  // "You" is there by default: until your own space exists, a placeholder row creates it on tap
  const hasSelf = useMemo(() => Object.values(conversations).some((c) => isSelfSpace(c, me)), [conversations, me]);
  const showSelfPlaceholder = filter === 'all' && !q.trim() && !hasSelf;
  const otherChats = list.filter((c) => !isSelfSpace(c, me)).length;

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
      <header className="shrink-0 pt-safe">
        <div className="flex h-14 items-center gap-1 px-4 md:h-16">
          {filter === 'requests' && (
            <IconButton label="Back to all chats" onClick={() => setFilter('all')} className="-ml-2">
              <ArrowLeft />
            </IconButton>
          )}
          <h1 className="min-w-0 flex-1 truncate text-[22px] font-bold tracking-tight text-ink md:text-2xl">
            {filter === 'requests' ? 'Message requests' : 'Chats'}
          </h1>
          <IconButton label="New chat" variant="soft" onClick={() => setNewOpen(true)}>
            <MessageCirclePlus />
          </IconButton>
        </div>
        <div className="flex flex-col gap-2.5 px-4 pb-3">
          <SearchInput value={q} onChange={setQ} placeholder="Search chats or colleagues" />
          {/* requests open from their own row in the list, so the filters always fit on one line */}
          {filter !== 'requests' && (
            <ChipTabs<Filter>
              label="Filter chats"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'unread', label: 'Unread' },
                { value: 'groups', label: 'Groups' },
              ]}
            />
          )}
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
        ) : list.length === 0 && peopleMatches.length === 0 && !(filter === 'all' && !q) ? (
          q ? (
            <EmptyState art={<PeopleArt className="w-[170px]" />} title="No matches" body={`No chats or colleagues match “${q}”.`} />
          ) : (
            <p className="px-6 py-10 text-center text-sm text-ink-3">
              {filter === 'unread' ? "You're all caught up." : filter === 'requests' ? 'No requests.' : 'No groups yet.'}
            </p>
          )
        ) : (
          <>
            {filter === 'all' && !q && <NotificationPrompt className="px-3 pb-2" />}
            {filter === 'all' && !q && <ColleaguesPreview className="border-b border-line pb-2" />}
            {filter === 'all' && requests > 0 && !q && <RequestsEntry count={requests} onOpen={() => setFilter('requests')} />}
            {filter === 'requests' && list.length > 0 && (
              <p className="flex items-start gap-2 px-5 pb-2 pt-1 text-[13px] text-ink-2">
                <Lock className="mt-0.5 size-3.5 shrink-0 text-ink" aria-hidden="true" />
                Open a request to accept or decline it. People can't see that you've read their messages until you accept.
              </p>
            )}
            <ul className="flex flex-col gap-0.5 px-2 pt-1">
              {showSelfPlaceholder && (
                <li>
                  <SelfEntry />
                </li>
              )}
              {list.map((c) => (
                <li key={c.id}>
                  <ConversationRow c={c} title={titleOf(c)} active={c.id === activeId} />
                </li>
              ))}
            </ul>
            {filter === 'all' && !q && otherChats === 0 && requests === 0 && (
              <EmptyState
                art={<ChatsArt />}
                title="No chats yet"
                body="Say hi to a colleague or create a group."
                action={
                  <Button onClick={() => setNewOpen(true)}>
                    <MessageCirclePlus className="size-4" aria-hidden="true" /> Start a chat
                  </Button>
                }
              />
            )}
            {peopleMatches.length > 0 && (
              <div className="mt-3 px-2">
                <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-ink-3">Colleagues</p>
                <ul>
                  {peopleMatches.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => void startChat(p.id)}
                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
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

/** "You": shown before your own space exists; tapping it creates the space and opens it. */
function SelfEntry() {
  const meProfile = useAuth((s) => s.profile);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const open = async () => {
    if (busy) return;
    setBusy(true);
    try {
      navigate(`/chats/${await openMyFiles()}`);
    } catch (e) {
      toastError(e, 'Could not open your chat');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={() => void open()}
      aria-busy={busy}
      className="relative flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors duration-150 hover:bg-surface-2/70"
    >
      <Avatar profile={meProfile} size={48} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold text-ink">You</span>
        <span className="mt-0.5 block truncate text-sm italic text-ink-3">
          {busy ? 'Opening…' : 'Message yourself · notes and files for all your devices'}
        </span>
      </span>
    </button>
  );
}

function RequestsEntry({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <div className="px-2 pt-1">
      <button
        type="button"
        onClick={onOpen}
        className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-2/70"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-amber-500/15 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300">
          <Inbox className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-ink">Message requests</span>
          <span className="mt-0.5 block truncate text-sm text-ink-2">{count === 1 ? '1 person wants' : `${count} people want`} to chat</span>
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
  const self = isSelfSpace(c, me);

  let prefix = '';
  if (!self && c.last_message_kind !== 'system' && c.last_message_kind !== 'deleted' && c.last_message_preview) {
    if (c.last_message_sender === me) prefix = 'You: ';
    else if (c.type === 'group' && sender) prefix = `${firstName(sender.full_name)}: `;
  }

  return (
    <Link
      to={`/chats/${c.id}`}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors duration-150',
        active ? 'bg-surface-2' : 'hover:bg-surface-2/70',
      )}
    >
      <ConversationAvatar conversation={c} size={48} />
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
              <span className="truncate font-medium text-ink">
                {inviter ? `${firstName(inviter.full_name)} invited you to join` : 'You were invited to join'}
              </span>
            ) : draft && typers.length === 0 ? (
              <>
                <span className="shrink-0 font-medium text-danger">Draft:</span>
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
            ) : c.last_message_preview === null || (self && c.last_message_kind === 'system') ? (
              <span className="truncate italic text-ink-3">
                {self ? 'Message yourself · notes and files for all your devices' : c.type === 'group' ? 'New group' : 'No messages yet'}
              </span>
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
            <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-px text-[11px] font-medium text-ink-2">Request</span>
          )}
          {c.pinned && <Pin className="size-3.5 shrink-0 rotate-45 text-ink-3" aria-label="Pinned" />}
          {c.muted && <BellOff className="size-3.5 shrink-0 text-ink-3" aria-label="Muted" />}
          <CountBadge count={c.unread_count} muted={c.muted} />
        </span>
      </span>
    </Link>
  );
}
