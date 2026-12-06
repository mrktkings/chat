import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { MessageCircle, PartyPopper, Send, Sparkles, Users, type LucideIcon } from 'lucide-react';
import { formatDateOnly, parseDateOnly, parseTs, upcomingAnniversary } from '../../lib/time';
import { cn, firstName, plural } from '../../lib/utils';
import { useAuth } from '../../stores/auth';
import { useIsBlocked } from '../../stores/blocks';
import { openDirectWith, usePeerState } from '../../stores/chat';
import { activeProfiles, useTeam } from '../../stores/team';
import { toastError } from '../../stores/toast';
import type { Profile } from '../../types';
import { Avatar } from '../Avatar';
import { IconButton } from '../ui';

const NEW_MEMBER_DAYS = 21;

function isNewMember(p: Profile): boolean {
  const now = Date.now();
  const joined = parseDateOnly(p.joining_date);
  if (joined && joined.getTime() <= now && now - joined.getTime() < NEW_MEMBER_DAYS * 86_400_000) return true;
  return now - parseTs(p.created_at) < NEW_MEMBER_DAYS * 86_400_000;
}

export function useTeamHighlights() {
  const profiles = useTeam((s) => s.profiles);
  const online = useTeam((s) => s.online);
  const me = useAuth((s) => s.profile?.id);
  return useMemo(() => {
    const people = activeProfiles(profiles);
    const anniversaries = people
      .map((p) => ({ p, a: upcomingAnniversary(p.joining_date, 7) }))
      .filter((x): x is { p: Profile; a: { inDays: number; years: number } } => x.a !== null)
      .sort((x, y) => x.a.inDays - y.a.inDays)
      .slice(0, 6);
    const newcomers = people
      .filter((p) => p.id !== me && isNewMember(p))
      .sort((a, b) => parseTs(b.created_at) - parseTs(a.created_at))
      .slice(0, 6);
    const onlineCount = people.filter((p) => online[p.id]).length;
    return { anniversaries, newcomers, total: people.length, onlineCount };
  }, [profiles, online, me]);
}

function SayHi({ p }: { p: Profile }) {
  const navigate = useNavigate();
  const me = useAuth((s) => s.profile?.id);
  const blocked = useIsBlocked(p.id);
  const peerState = usePeerState(p.id);
  if (p.id === me || blocked) return null;
  // private accounts get a request unless they've already accepted a chat with me
  const asRequest = p.is_private && peerState !== 'active';
  return (
    <IconButton
      label={asRequest ? `Send ${p.full_name} a message request` : `Message ${p.full_name}`}
      size="sm"
      variant="soft"
      onClick={async () => {
        try {
          const id = await openDirectWith(p.id);
          navigate(`/chats/${id}`);
        } catch (e) {
          toastError(e, 'Could not open the chat');
        }
      }}
    >
      {asRequest ? <Send /> : <MessageCircle />}
    </IconButton>
  );
}

function Card({ title, icon: Icon, tone, children, className }: { title: string; icon?: LucideIcon; tone?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-xl border border-line bg-surface p-4', className)} aria-label={title}>
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-ink">
        {Icon && (
          <span aria-hidden="true" className={cn('grid size-7 shrink-0 place-items-center rounded-lg', tone)}>
            <Icon className="size-4" />
          </span>
        )}
        {title}
      </h2>
      {children}
    </section>
  );
}

function PersonRow({ p, sub }: { p: Profile; sub: string }) {
  const online = useTeam((s) => Boolean(s.online[p.id]));
  return (
    <li className="flex items-center gap-3">
      <Link to={`/u/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 hover:opacity-90">
        <Avatar profile={p} size={38} online={online} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-ink">{p.full_name}</span>
          <span className="block truncate text-xs text-ink-3">{sub}</span>
        </span>
      </Link>
      <SayHi p={p} />
    </li>
  );
}

/** Work anniversaries + new members + team size (feed sidebar). */
export function TeamHighlights({ className }: { className?: string }) {
  const { anniversaries, newcomers, total, onlineCount } = useTeamHighlights();
  const me = useAuth((s) => s.profile?.id);
  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {anniversaries.length > 0 && (
        <Card title="Work anniversaries" icon={PartyPopper} tone="bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <ul className="flex flex-col gap-2">
            {anniversaries.map(({ p, a }) => (
              <PersonRow
                key={p.id}
                p={p}
                sub={`${plural(a.years, 'year')} ${a.inDays === 0 ? 'today' : a.inDays === 1 ? 'tomorrow' : `in ${a.inDays} days`}${p.id === me ? ' — congrats!' : ''}`}
              />
            ))}
          </ul>
        </Card>
      )}
      {newcomers.length > 0 && (
        <Card title="New to the team" icon={Sparkles} tone="bg-sky-500/15 text-sky-600 dark:text-sky-400">
          <ul className="flex flex-col gap-2">
            {newcomers.map((p) => (
              <PersonRow
                key={p.id}
                p={p}
                sub={
                  [p.role, p.joining_date ? `joined ${formatDateOnly(p.joining_date)}` : null].filter(Boolean).join(' · ') ||
                  `Say hi to ${firstName(p.full_name)}`
                }
              />
            ))}
          </ul>
        </Card>
      )}
      <Card title="Your team" icon={Users} tone="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
        <p className="text-sm text-ink-2">
          {plural(total, 'member')}
          {onlineCount > 0 && (
            <>
              {' · '}
              <span className="text-ink">{onlineCount} online now</span>
            </>
          )}
        </p>
        <Link to="/colleagues" className="mt-2 inline-block text-sm font-medium text-brand-text hover:underline">
          See all colleagues
        </Link>
      </Card>
    </div>
  );
}

/** Compact strip for phones/tablets: only shows when there is something to celebrate. */
export function TeamHighlightsStrip() {
  const { anniversaries, newcomers } = useTeamHighlights();
  const items = [
    ...anniversaries.map(({ p, a }) => ({
      p,
      text: `${plural(a.years, 'yr')} ${a.inDays === 0 ? 'today' : a.inDays === 1 ? 'tomorrow' : `in ${a.inDays}d`}`,
    })),
    ...newcomers.map((p) => ({ p, text: 'New here' })),
  ];
  if (items.length === 0) return null;
  return (
    <section aria-label="Team highlights" className="rounded-xl border border-line bg-surface p-3">
      <ul className="flex gap-3 overflow-x-auto no-scrollbar">
        {items.map(({ p, text }) => (
          <li key={`${p.id}-${text}`} className="shrink-0">
            <Link to={`/u/${p.id}`} className="flex w-20 flex-col items-center gap-1.5 text-center">
              <Avatar profile={p} size={52} />
              <span className="w-full truncate text-xs font-semibold text-ink">{firstName(p.full_name)}</span>
              <span className="text-[11px] text-ink-3">{text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
