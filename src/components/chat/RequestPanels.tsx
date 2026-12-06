import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Ban, Check, Lock, MessageCircleOff, ShieldOff, X } from 'lucide-react';
import { firstName } from '../../lib/utils';
import { respondToRequest } from '../../stores/chat';
import { useProfile } from '../../stores/team';
import { toastError } from '../../stores/toast';
import type { Conversation } from '../../types';
import { askToBlock, unblockPerson } from '../blockActions';
import { UserAvatar, otherMemberId } from '../Avatar';
import { Button } from '../ui';

const panel = 'shrink-0 border-t border-line bg-surface px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]';

/** Shown instead of the message box while I haven't answered a message request or group invite. */
export function IncomingRequest({ conv }: { conv: Conversation }) {
  const navigate = useNavigate();
  const isGroup = conv.type === 'group';
  const otherId = isGroup ? null : otherMemberId(conv);
  const other = useProfile(otherId);
  const inviter = useProfile(conv.invited_by);
  const [busy, setBusy] = useState<'accept' | 'decline' | 'block' | null>(null);

  const answer = async (accept: boolean) => {
    setBusy(accept ? 'accept' : 'decline');
    try {
      await respondToRequest(conv.id, accept);
      if (!accept) navigate('/chats', { replace: true });
    } catch (e) {
      toastError(e, accept ? 'Could not accept' : 'Could not decline');
    } finally {
      setBusy(null);
    }
  };

  const block = async () => {
    if (!otherId) return;
    setBusy('block');
    const done = await askToBlock(otherId, other?.full_name ?? 'this person');
    setBusy(null);
    if (done) navigate('/chats', { replace: true });
  };

  const name = other?.full_name ?? 'Someone';
  const details = other ? [other.role, other.company].filter(Boolean).join(' · ') : '';

  return (
    <div className={panel} role="region" aria-label={isGroup ? 'Group invite' : 'Message request'}>
      <div className="mx-auto flex max-w-xl flex-col items-center text-center">
        {isGroup ? (
          <span className="grid size-12 place-items-center rounded-full bg-amber-500/15 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300">
            <Lock className="size-5" aria-hidden="true" />
          </span>
        ) : (
          <UserAvatar userId={otherId} size={56} />
        )}
        <p className="mt-3 text-base font-semibold text-ink">
          {isGroup ? `${inviter ? firstName(inviter.full_name) : 'Someone'} invited you to join ${conv.title || 'a group'}` : `${name} wants to chat`}
        </p>
        {!isGroup && details && <p className="text-[13px] text-ink-3">{details}</p>}
        <p className="mt-1 max-w-md text-sm text-ink-2">
          {isGroup
            ? "Join to reply and get new messages. If you decline, you won't be added."
            : "Accept to reply. They won't see that you've read their messages until you do."}
        </p>
        <div className={`mt-4 grid w-full max-w-md gap-2 ${isGroup ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {!isGroup && (
            <Button variant="danger-soft" onClick={() => void block()} loading={busy === 'block'} disabled={busy !== null}>
              <Ban className="size-4" aria-hidden="true" /> Block
            </Button>
          )}
          <Button variant="secondary" onClick={() => void answer(false)} loading={busy === 'decline'} disabled={busy !== null}>
            <X className="size-4" aria-hidden="true" /> Decline
          </Button>
          <Button onClick={() => void answer(true)} loading={busy === 'accept'} disabled={busy !== null}>
            <Check className="size-4" aria-hidden="true" /> {isGroup ? 'Join' : 'Accept'}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Shown instead of the message box when this chat can't take new messages. */
export function CannotSend({ conv }: { conv: Conversation }) {
  const otherId = conv.type === 'direct' ? otherMemberId(conv) : null;
  const other = useProfile(otherId);
  const [busy, setBusy] = useState(false);
  const name = other?.full_name ?? 'this person';

  if (conv.blocked_by_me && otherId) {
    return (
      <div className={panel} role="region" aria-label="Blocked">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-3 text-center sm:flex-row sm:text-left">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-danger-soft text-danger">
            <ShieldOff className="size-5" aria-hidden="true" />
          </span>
          <p className="flex-1 text-sm text-ink-2">
            You blocked <b className="text-ink">{name}</b>. Unblock them to send messages again.
          </p>
          <Button
            variant="soft"
            size="sm"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              await unblockPerson(otherId, name);
              setBusy(false);
            }}
          >
            Unblock
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={panel} role="region" aria-label="Messaging unavailable">
      <p className="mx-auto flex max-w-xl items-center justify-center gap-2 text-center text-sm text-ink-2">
        <MessageCircleOff className="size-4 shrink-0 text-ink-3" aria-hidden="true" />
        {conv.type === 'direct' ? `You can't message ${name} right now.` : "You can't send messages in this group right now."}
      </p>
    </div>
  );
}

/** A small note above the message box while my request to a private account is waiting. */
export function RequestSentNote({ conv }: { conv: Conversation }) {
  const otherId = otherMemberId(conv);
  const other = useProfile(otherId);
  return (
    <div className="flex shrink-0 items-center justify-center gap-2 border-t border-line bg-brand-soft/60 px-4 py-2 text-center text-[13px] text-ink-2">
      <Lock className="size-3.5 shrink-0 text-brand-text" aria-hidden="true" />
      <span>
        <b className="font-semibold text-ink">{firstName(other?.full_name) || 'They'}</b> has a private account — your messages arrive as a request
        until they accept.
      </span>
    </div>
  );
}
