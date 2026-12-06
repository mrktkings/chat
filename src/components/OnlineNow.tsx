import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { ChevronRight } from 'lucide-react';
import { firstName } from '../lib/utils';
import { useAuth } from '../stores/auth';
import { useBlocks } from '../stores/blocks';
import { openDirectWith, useChat } from '../stores/chat';
import { activeProfiles, presenceOf, useTeam } from '../stores/team';
import { toastError } from '../stores/toast';
import type { Profile } from '../types';
import { Avatar } from './Avatar';

const ORDER = { online: 0, away: 1, dnd: 2, offline: 3 } as const;

/** Colleagues who are connected right now (online first, then away, then do-not-disturb). */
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

const PREVIEW_MAX = 15;

/**
 * A horizontal preview of colleagues at the top of the chat list: online first, then the people you
 * chat with most recently, then everyone else. Tap a face to open a chat.
 */
export function ColleaguesPreview({ size = 44, className }: { size?: number; className?: string }) {
  const profiles = useTeam((s) => s.profiles);
  const online = useTeam((s) => s.online);
  const me = useAuth((s) => s.profile?.id);
  const blocked = useBlocks((s) => s.ids);
  const conversations = useChat((s) => s.conversations);
  const navigate = useNavigate();

  const { shown, total } = useMemo(() => {
    const lastChat: Record<string, string> = {};
    for (const c of Object.values(conversations)) {
      if (c.type !== 'direct' || c.last_message_preview === null) continue;
      const other = c.member_ids.find((id) => id !== me);
      if (other && (!lastChat[other] || lastChat[other] < c.last_message_at)) lastChat[other] = c.last_message_at;
    }
    const all = activeProfiles(profiles).filter((p) => p.id !== me && !blocked[p.id]);
    all.sort(
      (a, b) =>
        ORDER[presenceOf(a, Boolean(online[a.id]))] - ORDER[presenceOf(b, Boolean(online[b.id]))] ||
        (lastChat[b.id] ?? '').localeCompare(lastChat[a.id] ?? '') ||
        a.full_name.localeCompare(b.full_name),
    );
    return { shown: all.slice(0, PREVIEW_MAX), total: all.length };
  }, [profiles, online, me, blocked, conversations]);

  if (total === 0) return null;

  const open = async (p: Profile) => {
    try {
      const id = await openDirectWith(p.id);
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, 'Could not open the chat');
    }
  };

  return (
    <section className={className} aria-labelledby="colleagues-preview">
      <div className="flex items-center justify-between px-4 pb-0.5 pt-1">
        <h2 id="colleagues-preview" className="text-xs font-semibold uppercase tracking-wider text-ink-3">
          Colleagues
        </h2>
        <Link to="/colleagues" className="flex items-center gap-0.5 rounded-md text-[13px] font-semibold text-brand-text hover:underline">
          See all{total > shown.length ? ` ${total}` : ''}
          <ChevronRight className="size-3.5" aria-hidden="true" />
        </Link>
      </div>
      <ul className="no-scrollbar flex gap-1 overflow-x-auto px-2">
        {shown.map((p) => (
          <li key={p.id} className="shrink-0">
            <button
              type="button"
              onClick={() => void open(p)}
              className="flex w-[62px] flex-col items-center gap-1 rounded-xl py-1.5 transition-colors hover:bg-surface-2"
              aria-label={`Chat with ${p.full_name}`}
              title={p.status_text ? `${p.full_name} — ${p.status_text}` : p.full_name}
            >
              <Avatar profile={p} size={size} online={Boolean(online[p.id])} />
              <span className="w-full truncate px-1 text-center text-xs text-ink-2">{firstName(p.full_name)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
