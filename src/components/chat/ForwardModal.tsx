import { useMemo, useState } from 'react';
import { Check, Forward, Lock } from 'lucide-react';
import { cn } from '../../lib/utils';
import { myId } from '../../stores/auth';
import { useBlocks } from '../../stores/blocks';
import { findDirectWith, forwardMessage, isSelfSpace, openDirectWith, previewOf, useChat } from '../../stores/chat';
import { activeProfiles, matchesQuery, useTeam } from '../../stores/team';
import { toast, toastError } from '../../stores/toast';
import type { Conversation, Message } from '../../types';
import { Avatar, ConversationAvatar, otherMemberId } from '../Avatar';
import { SearchInput } from '../PeoplePicker';
import { Button } from '../ui';
import { Modal } from '../ui/Modal';

const MAX_TARGETS = 10;

/** Pick chats (or colleagues without a chat yet) and send them a copy of a message. */
export function ForwardModal({ msg, open, onClose }: { msg: Message; open: boolean; onClose: () => void }) {
  const conversations = useChat((s) => s.conversations);
  const profiles = useTeam((s) => s.profiles);
  const blocked = useBlocks((s) => s.ids);
  const me = myId();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]); // conversation ids, or "user:<id>" for a new direct chat
  const [busy, setBusy] = useState(false);

  const titleOf = (c: Conversation) =>
    isSelfSpace(c) ? 'You' : c.type === 'group' ? c.title || 'Group' : (profiles[otherMemberId(c) ?? '']?.full_name ?? 'Unknown');

  const chats = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return Object.values(conversations)
      .filter((c) => c.my_state === 'active' && c.can_send && (c.type === 'group' || c.last_message_preview !== null))
      .filter((c) => !needle || titleOf(c).toLowerCase().includes(needle))
      .sort((a, b) => Number(isSelfSpace(b)) - Number(isSelfSpace(a)) || (a.last_message_at < b.last_message_at ? 1 : -1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, profiles, q]);

  // colleagues I haven't chatted with yet (only while searching)
  const people = useMemo(() => {
    if (!q.trim()) return [];
    return activeProfiles(profiles)
      .filter((p) => p.id !== me && !blocked[p.id] && matchesQuery(p, q))
      .filter((p) => {
        const c = findDirectWith(p.id);
        return !c || c.last_message_preview === null;
      })
      .slice(0, 6);
  }, [profiles, q, me, blocked]);

  const toggle = (key: string) => {
    setPicked((list) => {
      if (list.includes(key)) return list.filter((k) => k !== key);
      if (list.length >= MAX_TARGETS) {
        toast(`You can forward to up to ${MAX_TARGETS} chats at once`);
        return list;
      }
      return [...list, key];
    });
  };

  const close = () => {
    if (busy) return;
    setPicked([]);
    setQ('');
    onClose();
  };

  const send = async () => {
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const key of picked) ids.push(key.startsWith('user:') ? await openDirectWith(key.slice(5)) : key);
      const n = await forwardMessage(msg, ids);
      toast(n === 1 ? 'Forwarded' : `Forwarded to ${n} chats`, 'success');
      setBusy(false);
      close();
    } catch (e) {
      setBusy(false);
      toastError(e, 'Could not forward');
    }
  };

  const preview = previewOf(msg).text;

  return (
    <Modal
      open={open}
      onClose={close}
      dismissible={!busy}
      title="Forward message"
      size="md"
      footer={
        <>
          <span className="mr-auto text-sm text-ink-3">{picked.length > 0 ? `${picked.length} selected` : 'Pick one or more chats'}</span>
          <Button variant="ghost" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void send()} disabled={picked.length === 0} loading={busy}>
            <Forward className="size-4" aria-hidden="true" /> Send
          </Button>
        </>
      }
    >
      <div className="mb-3 flex items-center gap-2 rounded-xl border-l-[3px] border-brand-text bg-surface-2 px-3 py-2 text-sm text-ink-2">
        <Forward className="size-4 shrink-0 text-brand-text" aria-hidden="true" />
        <span className="line-clamp-2">{preview}</span>
      </div>
      <SearchInput value={q} onChange={setQ} placeholder="Search chats or colleagues" autoFocus />
      <ul role="listbox" aria-multiselectable="true" aria-label="Chats" className="-mx-2 mt-2 flex flex-col">
        {chats.map((c) => (
          <Row
            key={c.id}
            selected={picked.includes(c.id)}
            onClick={() => toggle(c.id)}
            avatar={<ConversationAvatar conversation={c} size={42} />}
            title={titleOf(c)}
            sub={c.type === 'group' ? 'Group' : 'Chat'}
          />
        ))}
        {people.map((p) => (
          <Row
            key={p.id}
            selected={picked.includes(`user:${p.id}`)}
            onClick={() => toggle(`user:${p.id}`)}
            avatar={<Avatar profile={p} size={42} />}
            title={p.full_name}
            sub={p.is_private ? 'Private account — they get a request' : 'New chat'}
            locked={p.is_private}
          />
        ))}
      </ul>
      {chats.length === 0 && people.length === 0 && (
        <p className="py-8 text-center text-sm text-ink-3">{q ? 'Nothing matches your search' : 'No chats to forward to yet'}</p>
      )}
    </Modal>
  );
}

function Row({
  selected,
  onClick,
  avatar,
  title,
  sub,
  locked,
}: {
  selected: boolean;
  onClick: () => void;
  avatar: React.ReactNode;
  title: string;
  sub: string;
  locked?: boolean;
}) {
  return (
    <li>
      <button
        type="button"
        role="option"
        aria-selected={selected}
        onClick={onClick}
        className={cn(
          'flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors',
          selected ? 'bg-brand-soft' : 'hover:bg-surface-2',
        )}
      >
        {avatar}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-semibold text-ink">{title}</span>
            {locked && <Lock className="size-3.5 shrink-0 text-ink-3" aria-label="Private account" />}
          </span>
          <span className="block truncate text-[13px] text-ink-3">{sub}</span>
        </span>
        <span
          className={cn(
            'grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors',
            selected ? 'border-transparent bg-brand text-on-brand' : 'border-line',
          )}
          aria-hidden="true"
        >
          {selected && <Check className="size-3.5" strokeWidth={3} />}
        </span>
      </button>
    </li>
  );
}
