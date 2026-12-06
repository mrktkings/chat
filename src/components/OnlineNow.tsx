import { useMemo } from 'react';
import { useNavigate } from 'react-router';
import { firstName } from '../lib/utils';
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

/** A horizontal row of everyone online (top of the chat list) — tap a face to open a chat. */
export function OnlineNowRow({ size = 48, className }: { size?: number; className?: string }) {
  const people = useOnlineTeammates();
  const navigate = useNavigate();
  if (people.length === 0) return null;

  const open = async (p: Profile) => {
    try {
      const id = await openDirectWith(p.id);
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, 'Could not open the chat');
    }
  };

  return (
    <div className={className}>
      <ul className="no-scrollbar flex gap-1 overflow-x-auto" aria-label="Online now">
        {people.map((p) => (
          <li key={p.id} className="shrink-0">
            <button
              type="button"
              onClick={() => void open(p)}
              className="flex w-16 flex-col items-center gap-1 rounded-xl py-1.5 transition-colors hover:bg-surface-2"
              aria-label={`Chat with ${p.full_name}`}
              title={p.status_text ? `${p.full_name} — ${p.status_text}` : p.full_name}
            >
              <Avatar profile={p} size={size} online />
              <span className="w-full truncate px-1 text-center text-xs text-ink-2">{firstName(p.full_name)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
