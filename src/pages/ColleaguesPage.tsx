import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Lock, MessageCircle, Send } from 'lucide-react';
import { cn, plural } from '../lib/utils';
import { useAuth } from '../stores/auth';
import { openDirectWith, usePeerState } from '../stores/chat';
import { activeProfiles, matchesQuery, presenceOf, useTeam } from '../stores/team';
import { toastError } from '../stores/toast';
import type { Profile } from '../types';
import { Avatar } from '../components/Avatar';
import { PeopleArt } from '../components/art';
import { useBlocks } from '../stores/blocks';
import { SearchInput } from '../components/PeoplePicker';
import { Badge, Button, EmptyState, Skeleton } from '../components/ui';

type Filter = 'all' | 'online' | 'new';

const NEW_DAYS = 30;

export default function ColleaguesPage() {
  const profiles = useTeam((s) => s.profiles);
  const online = useTeam((s) => s.online);
  const loaded = useTeam((s) => s.loaded);
  const me = useAuth((s) => s.profile?.id);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const all = useMemo(() => activeProfiles(profiles), [profiles]);
  const list = useMemo(() => {
    const now = Date.now();
    return all
      .filter((p) => matchesQuery(p, q))
      .filter((p) =>
        filter === 'online' ? Boolean(online[p.id]) : filter === 'new' ? now - new Date(p.created_at).getTime() < NEW_DAYS * 86_400_000 : true,
      )
      .sort(
        (a, b) =>
          Number(b.id === me) - Number(a.id === me) ||
          Number(Boolean(online[b.id])) - Number(Boolean(online[a.id])) ||
          a.full_name.localeCompare(b.full_name),
      );
  }, [all, q, filter, online, me]);

  const onlineCount = all.filter((p) => online[p.id]).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-line bg-surface pt-safe">
        <div className="mx-auto max-w-3xl px-4 pb-3 pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-ink">Colleagues</h1>
            {loaded && (
              <p className="text-sm text-ink-3">
                {plural(all.length, 'colleague')}
                {onlineCount > 0 && <> · {onlineCount} online</>}
              </p>
            )}
          </div>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput value={q} onChange={setQ} placeholder="Search by name, role or company" className="sm:max-w-sm sm:flex-1" />
            <div className="flex gap-1.5" role="tablist" aria-label="Filter colleagues">
              {(
                [
                  ['all', 'All'],
                  ['online', 'Online now'],
                  ['new', 'New'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={filter === value}
                  onClick={() => setFilter(value)}
                  className={cn(
                    'h-8 rounded-full px-3 text-[13px] font-medium transition-colors duration-150',
                    filter === value ? 'bg-ink text-surface' : 'bg-surface-2 text-ink-2 hover:text-ink',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="mx-auto max-w-3xl px-3 py-4 sm:px-4">
          {!loaded ? (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {Array.from({ length: 8 }).map((_, i) => (
                <li key={i} className="flex items-center gap-3 px-4 py-3">
                  <Skeleton className="size-11 rounded-full" />
                  <span className="flex flex-1 flex-col gap-1.5">
                    <Skeleton className="h-3.5 w-40" />
                    <Skeleton className="h-3 w-28" />
                  </span>
                </li>
              ))}
            </ul>
          ) : list.length === 0 ? (
            <EmptyState
              art={<PeopleArt />}
              title={q ? 'No colleague matches your search' : filter === 'online' ? 'No colleagues are online right now' : 'No colleagues here yet'}
              body={
                q
                  ? 'Try a different name, role or company.'
                  : filter === 'all'
                    ? 'Share the app link so your colleagues can create their accounts.'
                    : undefined
              }
            />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {list.map((p) => (
                <li key={p.id}>
                  <PersonRow p={p} isMe={p.id === me} online={Boolean(online[p.id])} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

const PRESENCE_LABEL = { away: 'Away', dnd: 'Busy' } as const;

function PersonRow({ p, isMe, online }: { p: Profile; isMe: boolean; online: boolean }) {
  const navigate = useNavigate();
  const blocked = useBlocks((s) => Boolean(s.ids[p.id]));
  const peerState = usePeerState(p.id);
  const presence = presenceOf(p, online);
  // private accounts get a request unless they've already accepted a chat with me
  const asRequest = p.is_private && peerState !== 'active';
  const message = async () => {
    try {
      const id = await openDirectWith(p.id);
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, 'Could not open the chat');
    }
  };
  const sub = [p.role, p.company].filter(Boolean).join(' · ') || `@${p.username}`;
  return (
    <div className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-surface-2/60 sm:px-4">
      <Link to={`/u/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar profile={p} size={44} online={online} />
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[15px] font-semibold text-ink">{p.full_name}</span>
            {p.is_private && <Lock className="size-3.5 shrink-0 text-ink-3" aria-label="Private account" />}
            {isMe && <Badge tone="muted">You</Badge>}
            {p.is_admin && <Badge tone="muted">Admin</Badge>}
            {blocked && <Badge tone="danger">Blocked</Badge>}
          </span>
          <span className="block truncate text-[13px] text-ink-3">
            {sub}
            {(presence === 'away' || presence === 'dnd') && <> · {PRESENCE_LABEL[presence]}</>}
          </span>
          {p.status_text && <span className="block truncate text-[13px] text-ink-2">{p.status_text}</span>}
        </span>
      </Link>
      {!isMe && !blocked && (
        <Button
          variant="secondary"
          size="sm"
          className="shrink-0"
          onClick={() => void message()}
          aria-label={asRequest ? `Send ${p.full_name} a message request` : `Message ${p.full_name}`}
        >
          {asRequest ? <Send className="size-4" aria-hidden="true" /> : <MessageCircle className="size-4" aria-hidden="true" />}
          <span className="hidden sm:inline">{asRequest ? 'Request' : 'Message'}</span>
        </Button>
      )}
    </div>
  );
}
