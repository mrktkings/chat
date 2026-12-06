import { useMemo, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { cn, firstName } from '../lib/utils';
import { useAuth } from '../stores/auth';
import { useBlocks } from '../stores/blocks';
import { openDirectWith } from '../stores/chat';
import { activeProfiles, presenceOf, useTeam } from '../stores/team';
import { toastError } from '../stores/toast';
import type { Profile } from '../types';
import { Avatar } from './Avatar';

const ORDER = { online: 0, away: 1, dnd: 2, offline: 3 } as const;

/** Teammates who are connected right now (online first, then away, then do-not-disturb). */
export function useOnlineTeammates(): Profile[] {
  const profiles = useTeam((s) => s.profiles);
  const online = useTeam((s) => s.online);
  const me = useAuth((s) => s.profile?.id);
  const blocked = useBlocks((s) => s.ids);
  return useMemo(
    () =>
      activeProfiles(profiles)
        .filter((p) => p.id !== me && online[p.id] && !blocked[p.id])
        .sort((a, b) => ORDER[presenceOf(a, true)] - ORDER[presenceOf(b, true)] || a.full_name.localeCompare(b.full_name)),
    [profiles, online, me, blocked],
  );
}

/** An avatar inside a slowly turning gradient ring, like a "story". */
export function StoryRing({ children, size, spin = true, className }: { children: ReactNode; size: number; spin?: boolean; className?: string }) {
  return (
    <span className={cn('relative grid shrink-0 place-items-center rounded-full', className)} style={{ width: size + 8, height: size + 8 }}>
      <span
        aria-hidden="true"
        className={cn(
          'absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,var(--fc-grad-a),var(--fc-grad-c),var(--fc-accent),var(--fc-grad-b),var(--fc-grad-a))]',
          spin && 'animate-spin-slow',
        )}
      />
      <span className="relative rounded-full bg-surface p-[2.5px]">{children}</span>
    </span>
  );
}

/**
 * A horizontal row of everyone online — tap a face to open a chat with them.
 * `withMe` adds a "Your status" bubble first (links to Settings).
 */
export function OnlineNowRow({
  size = 54,
  withMe,
  empty,
  className,
}: {
  size?: number;
  withMe?: boolean;
  empty?: ReactNode;
  className?: string;
}) {
  const people = useOnlineTeammates();
  const me = useAuth((s) => s.profile);
  const navigate = useNavigate();

  if (people.length === 0 && !withMe) return <>{empty ?? null}</>;

  const open = async (p: Profile) => {
    try {
      const id = await openDirectWith(p.id);
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, 'Could not open the chat');
    }
  };

  const label = 'w-[4.5rem] truncate text-center text-xs font-semibold';

  return (
    <div className={className}>
      <ul className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 pt-0.5" aria-label="Online now">
        {withMe && me && (
          <li className="shrink-0">
            <Link to="/settings" className="group flex flex-col items-center gap-1.5" aria-label="Set your status">
              <span className="relative grid place-items-center" style={{ width: size + 8, height: size + 8 }}>
                <span className="rounded-full border-2 border-dashed border-line p-[2px] transition-colors group-hover:border-brand-text">
                  <Avatar profile={me} size={size - 2} />
                </span>
                <span className="absolute bottom-0.5 right-0.5 grid size-6 place-items-center rounded-full bg-brand-gradient text-white shadow-glow ring-[3px] ring-surface">
                  <Plus className="size-3.5" strokeWidth={3} aria-hidden="true" />
                </span>
              </span>
              <span className={cn(label, 'text-ink-2')}>{me.status_text ? me.status_text : 'Your status'}</span>
            </Link>
          </li>
        )}
        {people.map((p, i) => (
          <li key={p.id} className="shrink-0 animate-pop-in" style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
            <button
              type="button"
              onClick={() => void open(p)}
              className="group flex flex-col items-center gap-1.5 transition-transform duration-200 hover:-translate-y-0.5 active:scale-95"
              aria-label={`Chat with ${p.full_name}`}
              title={p.status_text ? `${p.full_name} — ${p.status_text}` : p.full_name}
            >
              <StoryRing size={size} spin={presenceOf(p, true) === 'online'}>
                <Avatar profile={p} size={size - 4} online />
              </StoryRing>
              <span className={cn(label, 'text-ink')}>{firstName(p.full_name)}</span>
            </button>
          </li>
        ))}
        {people.length === 0 && withMe && (
          <li className="flex min-w-0 items-center px-2 text-sm text-ink-3">{empty ?? 'Nobody else is online right now.'}</li>
        )}
      </ul>
    </div>
  );
}
