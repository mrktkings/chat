import { useState, type CSSProperties } from 'react';
import { Users } from 'lucide-react';
import { avatarUrl } from '../lib/storage';
import { cn, initials } from '../lib/utils';
import type { Conversation, Presence, Profile } from '../types';
import { PRESENCE_LABEL, useIsOnline, useProfile, type PresenceState } from '../stores/team';
import { myId } from '../stores/auth';

type MiniProfile = Pick<Profile, 'id' | 'full_name' | 'avatar_path'> & {
  presence?: Presence;
};

/** Colourful gradients for people without a photo (picked from their id, so it never changes). */
const GRADIENTS: Array<[string, string]> = [
  ['#7c5cff', '#b14cff'],
  ['#5b7cfa', '#7c5cff'],
  ['#ff5fa2', '#a855f7'],
  ['#f59e0b', '#ec4899'],
  ['#10b981', '#3b82f6'],
  ['#06b6d4', '#6366f1'],
  ['#f43f5e', '#f97316'],
  ['#8b5cf6', '#ec4899'],
];

export function gradientFor(id?: string | null): CSSProperties {
  let h = 0;
  const s = id ?? '';
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const [a, b] = GRADIENTS[h % GRADIENTS.length];
  return { backgroundImage: `linear-gradient(135deg, ${a}, ${b})` };
}

/**
 * A readable name colour per person (group chats colour each sender's name, like their avatar).
 * Mixed with the text colour so it stays legible on light and dark backgrounds.
 */
export function nameColorFor(id?: string | null): CSSProperties {
  let h = 0;
  const s = id ?? '';
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const [a] = GRADIENTS[h % GRADIENTS.length];
  return { color: `color-mix(in oklab, ${a} 72%, var(--fc-ink))` };
}

const DOT_COLOR: Record<Exclude<PresenceState, 'offline'>, string> = {
  online: 'bg-online',
  away: 'bg-away',
  dnd: 'bg-dnd',
};

/** Green = online, amber = away, red = do not disturb. */
export function PresenceDot({ state, size, className }: { state: PresenceState; size: number; className?: string }) {
  if (state === 'offline') return null;
  return (
    <span
      className={cn('absolute bottom-0 right-0 grid place-items-center rounded-full ring-2 ring-surface', DOT_COLOR[state], className)}
      style={{ width: size, height: size }}
      title={PRESENCE_LABEL[state]}
    >
      {state === 'dnd' && <span className="h-[2px] w-1/2 rounded-full bg-white" />}
      {state === 'away' && <span className="size-1/2 -translate-x-[15%] -translate-y-[15%] rounded-full bg-surface" />}
      <span className="sr-only">{PRESENCE_LABEL[state]}</span>
    </span>
  );
}

export function Avatar({
  profile,
  size = 40,
  online,
  presence,
  ring,
  className,
}: {
  profile?: MiniProfile | null;
  size?: number;
  /** shows the status dot (colour follows the person's availability) */
  online?: boolean;
  /** explicit dot state (wins over `online`) */
  presence?: PresenceState;
  /** gradient ring, e.g. for new team members */
  ring?: boolean;
  className?: string;
}) {
  const url = avatarUrl(profile?.avatar_path);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const dot = Math.max(10, Math.round(size * 0.28));
  const state: PresenceState =
    presence ?? (!online ? 'offline' : profile?.presence === 'dnd' ? 'dnd' : profile?.presence === 'away' ? 'away' : 'online');

  const face =
    url && failedUrl !== url ? (
      <img
        src={url}
        alt=""
        draggable={false}
        loading="lazy"
        decoding="async"
        onError={() => setFailedUrl(url)}
        className="size-full rounded-full bg-surface-3 object-cover"
      />
    ) : (
      <span
        aria-hidden="true"
        className="grid size-full select-none place-items-center rounded-full font-display font-semibold text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.25)]"
        style={{
          ...gradientFor(profile?.id),
          fontSize: Math.max(10, Math.round(size * 0.4)),
        }}
      >
        {initials(profile?.full_name)}
      </span>
    );

  return (
    <span className={cn('relative inline-flex shrink-0', className)} style={{ width: size, height: size }}>
      {ring ? (
        <span className="size-full rounded-full bg-brand-gradient p-[2px]">
          <span className="block size-full rounded-full bg-surface p-[2px]">{face}</span>
        </span>
      ) : (
        face
      )}
      <PresenceDot state={state} size={dot} />
    </span>
  );
}

/** Avatar for a profile id that also shows the live status dot. */
export function UserAvatar({
  userId,
  size = 40,
  showOnline = true,
  className,
}: {
  userId: string | null | undefined;
  size?: number;
  showOnline?: boolean;
  className?: string;
}) {
  const profile = useProfile(userId);
  const online = useIsOnline(userId);
  return (
    <Avatar
      profile={profile ?? (userId ? { id: userId, full_name: '?', avatar_path: null } : null)}
      size={size}
      online={showOnline && online}
      className={className}
    />
  );
}

export function GroupAvatar({
  conversation,
  size = 40,
  className,
}: {
  conversation: Pick<Conversation, 'id' | 'avatar_path'>;
  size?: number;
  className?: string;
}) {
  const url = avatarUrl(conversation.avatar_path);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return (
    <span className={cn('relative inline-flex shrink-0', className)} style={{ width: size, height: size }}>
      {url && failedUrl !== url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          loading="lazy"
          onError={() => setFailedUrl(url)}
          className="size-full rounded-full bg-surface-3 object-cover"
        />
      ) : (
        <span aria-hidden="true" className="grid size-full place-items-center rounded-full text-white" style={gradientFor(conversation.id)}>
          <Users style={{ width: size * 0.46, height: size * 0.46 }} />
        </span>
      )}
    </span>
  );
}

/** The other person in a direct chat (or yourself if something is odd). */
export function otherMemberId(c: Pick<Conversation, 'member_ids'>): string | null {
  const me = myId();
  return c.member_ids.find((id) => id !== me) ?? c.member_ids[0] ?? null;
}

export function ConversationAvatar({ conversation, size = 44 }: { conversation: Conversation; size?: number }) {
  if (conversation.type === 'group') return <GroupAvatar conversation={conversation} size={size} />;
  return <UserAvatar userId={otherMemberId(conversation)} size={size} />;
}
