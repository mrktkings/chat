import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Lock, MessageCircle, Send } from 'lucide-react';
import { formatTenure } from '../lib/time';
import { cn, plural } from '../lib/utils';
import { useAuth } from '../stores/auth';
import { openDirectWith, usePeerState } from '../stores/chat';
import { activeProfiles, matchesQuery, presenceOf, useTeam } from '../stores/team';
import { toastError } from '../stores/toast';
import type { Profile } from '../types';
import { Avatar, gradientFor } from '../components/Avatar';
import { PeopleArt } from '../components/art';
import { useBlocks } from '../stores/blocks';
import { SearchInput } from '../components/PeoplePicker';
import { Badge, EmptyState, Skeleton } from '../components/ui';

type Filter = 'all' | 'online' | 'new';

const NEW_DAYS = 30;

export default function PeoplePage() {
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
        <div className="mx-auto max-w-6xl px-4 pb-3 pt-4">
          <div className="flex items-baseline justify-between gap-3">
            <h1 className="font-display text-[1.75rem] font-bold tracking-tight text-ink">People</h1>
            {loaded && (
              <p className="text-sm text-ink-3">
                {plural(all.length, 'member')}
                {onlineCount > 0 && <span className="text-brand-text"> · {onlineCount} online</span>}
              </p>
            )}
          </div>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput value={q} onChange={setQ} placeholder="Search by name, role or company" className="sm:max-w-sm sm:flex-1" />
            <div className="flex gap-1.5" role="tablist" aria-label="Filter people">
              {(
                [
                  ['all', 'Everyone'],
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
                    'h-9 rounded-full px-3.5 text-[13px] font-semibold transition-[background-color,color,box-shadow] duration-200',
                    filter === value ? 'bg-brand-gradient text-white shadow-glow' : 'bg-surface-2 text-ink-2 hover:text-ink',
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
        <div className="mx-auto max-w-6xl px-3 py-4 sm:px-4">
          {!loaded ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <li key={i} className="flex flex-col items-center gap-2 rounded-3xl border border-line bg-surface p-4 pt-8">
                  <Skeleton className="size-[76px] rounded-full" />
                  <Skeleton className="h-3.5 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                  <Skeleton className="mt-2 h-10 w-full rounded-2xl" />
                </li>
              ))}
            </ul>
          ) : list.length === 0 ? (
            <EmptyState
              art={<PeopleArt />}
              title={q ? 'No one matches your search' : filter === 'online' ? 'Nobody else is online right now' : 'No one here yet'}
              body={
                q
                  ? 'Try a different name, role or company.'
                  : filter === 'all'
                    ? 'Share the app link so your team can create their accounts.'
                    : undefined
              }
            />
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {list.map((p, i) => (
                <li key={p.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}>
                  <PersonCard p={p} isMe={p.id === me} online={Boolean(online[p.id])} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

const PRESENCE_CHIP = {
  online: { text: 'Online', dot: 'bg-online' },
  away: { text: 'Away', dot: 'bg-away' },
  dnd: { text: 'Busy', dot: 'bg-dnd' },
} as const;

function PersonCard({ p, isMe, online }: { p: Profile; isMe: boolean; online: boolean }) {
  const navigate = useNavigate();
  const tenure = formatTenure(p.joining_date);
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
  const chip = presence === 'offline' ? null : PRESENCE_CHIP[presence];
  return (
    <div className="group relative flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-soft transition-[box-shadow,transform,border-color] duration-200 hover:-translate-y-1 hover:border-brand-text/40 hover:shadow-pop">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[4.5rem]" style={gradientFor(p.id)}>
        <span className="absolute inset-0 bg-[radial-gradient(120%_120%_at_100%_0%,rgb(255_255_255/0.35),transparent_55%)]" />
        <span className="absolute inset-0 doodles opacity-25" style={{ backgroundColor: 'white' }} />
      </span>
      {chip && (
        <span className="absolute right-2.5 top-2.5 z-[1] inline-flex items-center gap-1.5 rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-white backdrop-blur">
          <span className={cn('size-2 rounded-full', chip.dot)} aria-hidden="true" />
          {chip.text}
        </span>
      )}
      <Link to={`/u/${p.id}`} className="relative flex flex-1 flex-col items-center px-3 pb-3 pt-7 text-center">
        <span className="rounded-full bg-surface p-1 transition-transform duration-300 group-hover:scale-105 group-hover:-rotate-3">
          <Avatar profile={p} size={76} online={online} />
        </span>
        <span className="mt-2 flex max-w-full items-center justify-center gap-1.5">
          <span className="truncate font-display text-[17px] font-semibold text-ink">{p.full_name}</span>
          {p.is_private && <Lock className="size-3.5 shrink-0 text-ink-3" aria-label="Private account" />}
        </span>
        <span className="block max-w-full truncate text-[13px] text-ink-2">{[p.role, p.company].filter(Boolean).join(' · ') || `@${p.username}`}</span>
        {p.status_text ? (
          <span className="mt-1.5 max-w-full truncate rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-text">{p.status_text}</span>
        ) : (
          tenure && <span className="mt-1 block max-w-full truncate text-xs text-ink-3">{tenure.startsWith('Join') ? tenure : `${tenure} here`}</span>
        )}
        {(isMe || p.is_admin || blocked) && (
          <span className="mt-2 flex flex-wrap justify-center gap-1">
            {isMe && <Badge tone="muted">You</Badge>}
            {p.is_admin && <Badge>Admin</Badge>}
            {blocked && <Badge tone="danger">Blocked</Badge>}
          </span>
        )}
      </Link>
      {!isMe && !blocked && (
        <div className="px-3 pb-3">
          <button
            type="button"
            onClick={() => void message()}
            aria-label={asRequest ? `Send ${p.full_name} a message request` : `Message ${p.full_name}`}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-2xl bg-brand-soft text-sm font-semibold text-brand-text transition-[background-color,color,box-shadow] duration-200 hover:bg-brand-gradient hover:text-white hover:shadow-glow"
          >
            {asRequest ? <Send className="size-4" aria-hidden="true" /> : <MessageCircle className="size-4" aria-hidden="true" />}
            {asRequest ? 'Request' : 'Say hi'}
          </button>
        </div>
      )}
    </div>
  );
}
