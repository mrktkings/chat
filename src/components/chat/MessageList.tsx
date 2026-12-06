import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Pin, X } from 'lucide-react';
import { formatDayLabel, sameDay, tsKey } from '../../lib/time';
import { firstName } from '../../lib/utils';
import { myId } from '../../stores/auth';
import { ensureMessage, loadOlder, pinMessage, previewOf, typingUserIds, useChat } from '../../stores/chat';
import { profileName, useTeam } from '../../stores/team';
import { toast, toastError } from '../../stores/toast';
import type { Conversation, Message } from '../../types';
import { IconButton, Spinner } from '../ui';
import { ChatWallpaper, ChatsArt } from '../art';
import { useLook } from '../../lib/theme';
import { MessageBubble, type Receipt } from './MessageBubble';

type Row =
  | { type: 'day'; key: string; label: string }
  | { type: 'unread'; key: string; count: number }
  | { type: 'msg'; key: string; msg: Message; first: boolean; last: boolean };

const GROUP_GAP_MS = 5 * 60_000;

function sameRun(a: Message, b: Message): boolean {
  return (
    a.kind === 'text' &&
    b.kind === 'text' &&
    a.sender_id === b.sender_id &&
    Math.abs((b._t ?? 0) - (a._t ?? 0)) / 1000 < GROUP_GAP_MS &&
    sameDay(a.created_at, b.created_at)
  );
}

export function MessageList({ conv, onReply, onEdit }: { conv: Conversation; onReply: (m: Message) => void; onEdit: (m: Message) => void }) {
  const convId = conv.id;
  const messages = useChat((s) => s.messages[convId]);
  const hasMore = useChat((s) => s.hasMore[convId]);
  const loadingOlder = useChat((s) => s.loadingOlder[convId]);
  const members = useChat((s) => s.members[convId]);
  const typingMap = useChat((s) => s.typing[convId]);
  const profiles = useTeam((s) => s.profiles);
  const me = myId();

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);
  const [newBelow, setNewBelow] = useState(0);
  const [highlight, setHighlight] = useState<string | null>(null);
  // snapshot of where "unread" started when the chat was opened
  const [unreadFrom] = useState<number | null>(() => (conv.unread_count > 0 ? tsKey(conv.last_read_at) : null));
  const initialDone = useRef(false);
  const prevFirst = useRef<string | null>(null);
  const prevLast = useRef<string | null>(null);
  const anchor = useRef<{ height: number; top: number } | null>(null);

  // how far everyone else has got: received -> two ticks, read -> two blue ticks on my messages.
  // In a group that means everyone who has joined (not open invites) and still has an account.
  const receipts = useMemo(() => {
    if (!members) return null;
    let read = Infinity;
    let delivered = Infinity;
    for (const m of members) {
      if (m.user_id === me || profiles[m.user_id]?.active === false) continue;
      if (conv.type === 'group' && m.state !== 'active') continue;
      const r = tsKey(m.last_read_at);
      read = Math.min(read, r);
      delivered = Math.min(delivered, Math.max(r, tsKey(m.last_delivered_at)));
    }
    // nobody else here (e.g. "My files"): it stays at one tick
    return read === Infinity ? { read: 0, delivered: 0 } : { read, delivered };
  }, [members, me, profiles, conv.type]);

  const receiptFor = (m: Message): Receipt | undefined => {
    if (m.sender_id !== me || m._status || !receipts) return undefined;
    const t = m._t ?? 0;
    return t <= receipts.read ? 'seen' : t <= receipts.delivered ? 'delivered' : 'sent';
  };

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const list = messages ?? [];
    const isUnread = (m: Message) => unreadFrom !== null && (m._t ?? 0) > unreadFrom && m.sender_id !== me && m.kind === 'text';
    const unreadCount = list.filter(isUnread).length;
    let unreadPlaced = false;
    let lastMsgRow: Extract<Row, { type: 'msg' }> | null = null;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      const prev = list[i - 1];
      if (!prev || !sameDay(prev.created_at, m.created_at)) {
        out.push({ type: 'day', key: `day-${m.id}`, label: formatDayLabel(m.created_at) });
      }
      let breakBefore = false;
      if (!unreadPlaced && unreadCount > 0 && isUnread(m)) {
        out.push({ type: 'unread', key: 'unread', count: unreadCount });
        unreadPlaced = true;
        breakBefore = true;
      }
      const row: Extract<Row, { type: 'msg' }> = {
        type: 'msg',
        key: m.id,
        msg: m,
        first: breakBefore || !prev || !sameRun(prev, m),
        last: true,
      };
      if (lastMsgRow) lastMsgRow.last = row.first;
      lastMsgRow = row;
      out.push(row);
    }
    return out;
  }, [messages, unreadFrom, me]);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  // keep position when older messages are added; follow new ones when at the bottom
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const list = messages ?? [];
    if (!el || list.length === 0) return;
    const firstId = list[0].id;
    const lastId = list[list.length - 1].id;

    if (!initialDone.current) {
      const divider = el.querySelector<HTMLElement>('[data-unread-divider]');
      if (divider) el.scrollTop = Math.max(0, divider.offsetTop - 80);
      else el.scrollTop = el.scrollHeight;
      initialDone.current = true;
    } else if (anchor.current && firstId !== prevFirst.current) {
      el.scrollTop = el.scrollHeight - anchor.current.height + anchor.current.top;
      anchor.current = null;
    } else if (lastId !== prevLast.current) {
      const last = list[list.length - 1];
      if (atBottomRef.current || last.sender_id === me) {
        el.scrollTop = el.scrollHeight;
        setNewBelow(0);
      } else if (last.sender_id !== me) {
        setNewBelow((n) => n + 1);
      }
    }
    prevFirst.current = firstId;
    prevLast.current = lastId;
  }, [messages, me]);

  // stay pinned to the bottom when images / typing bubble change the height
  useEffect(() => {
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (atBottomRef.current && !anchor.current) scrollToBottom();
    });
    ro.observe(content);
    return () => ro.disconnect();
  }, [scrollToBottom]);

  // load older messages when the top comes into view
  useEffect(() => {
    const el = scrollRef.current;
    const top = topRef.current;
    if (!el || !top) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting || !initialDone.current) return;
        const s = useChat.getState();
        if (s.loadingOlder[convId] || s.hasMore[convId] === false || !s.messages[convId]?.length) return;
        anchor.current = { height: el.scrollHeight, top: el.scrollTop };
        void loadOlder(convId).finally(() => {
          // nothing was added -> forget the anchor
          requestAnimationFrame(() => {
            if (anchor.current && !useChat.getState().loadingOlder[convId]) anchor.current = null;
          });
        });
      },
      { root: el, rootMargin: '400px 0px 0px 0px' },
    );
    io.observe(top);
    return () => io.disconnect();
  }, [convId]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    atBottomRef.current = bottom;
    if (bottom !== atBottom) setAtBottom(bottom);
    if (bottom && newBelow) setNewBelow(0);
  };

  const jumpTo = useCallback((id: string) => {
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-mid="${id}"]`);
    if (!el) {
      toast('That message is further up — scroll up to load it');
      return;
    }
    atBottomRef.current = false;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    setHighlight(id);
    setTimeout(() => setHighlight((h) => (h === id ? null : h)), 1600);
  }, []);

  const typers = typingUserIds(typingMap);
  const typingText =
    typers.length === 0
      ? ''
      : typers.length === 1
        ? `${firstName(profiles[typers[0]]?.full_name) || 'Someone'} is typing`
        : typers.length === 2
          ? `${firstName(profiles[typers[0]]?.full_name)} and ${firstName(profiles[typers[1]]?.full_name)} are typing`
          : 'Several people are typing';

  const wallpaper = useLook((s) => s.wallpaper);
  const pinnedId = conv.pinned_message_id;
  const canAct = conv.can_send && conv.my_state === 'active';

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <ChatWallpaper kind={wallpaper} />
      {pinnedId && <PinnedBar conv={conv} messageId={pinnedId} onJump={jumpTo} />}
      <div
        ref={scrollRef}
        onScroll={onScroll}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-thin"
        aria-label="Messages"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
      >
        <div
          ref={contentRef}
          className="mx-auto flex min-h-full w-full max-w-[920px] flex-col justify-end pb-3 pt-2"
        >
          <div ref={topRef} aria-hidden="true" className="h-px" />
          {messages === undefined ? (
            <div className="flex flex-1 items-center justify-center py-16 text-ink-3">
              <Spinner className="size-6" label="Loading messages" />
            </div>
          ) : (
            <>
              {loadingOlder && (
                <div className="flex justify-center py-3 text-ink-3">
                  <Spinner label="Loading older messages" />
                </div>
              )}
              {hasMore === false && messages.length > 0 && (
                <p className="mx-auto my-4 max-w-xs text-center text-xs text-ink-3">
                  {conv.type === 'group' ? 'This is the start of the group' : 'This is the start of your conversation'}
                </p>
              )}
              {messages.length === 0 && (
                <div className="flex flex-1 flex-col items-center justify-center px-6 py-12 text-center">
                  <ChatsArt />
                  <p className="mt-4 text-base font-semibold text-ink">No messages yet</p>
                  <p className="mt-1 max-w-xs text-sm text-ink-2">
                    {conv.type === 'direct' && conv.peer_state === 'pending'
                      ? 'Your first message goes to them as a request.'
                      : 'Messages, photos, videos and files you share will appear here.'}
                  </p>
                </div>
              )}
              {rows.map((r) =>
                r.type === 'day' ? (
                  <div key={r.key} className="sticky top-2 z-[2] my-3 flex justify-center">
                    <span className="rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink-2 shadow-soft">{r.label}</span>
                  </div>
                ) : r.type === 'unread' ? (
                  <div key={r.key} data-unread-divider className="my-3 flex items-center gap-3 px-5">
                    <span className="h-px flex-1 bg-danger/40" />
                    <span className="text-xs font-medium text-danger">
                      {r.count} unread message{r.count === 1 ? '' : 's'}
                    </span>
                    <span className="h-px flex-1 bg-danger/40" />
                  </div>
                ) : (
                  <MessageBubble
                    key={r.key}
                    msg={r.msg}
                    mine={r.msg.sender_id === me}
                    isGroup={conv.type === 'group'}
                    first={r.first}
                    last={r.last}
                    receipt={receiptFor(r.msg)}
                    highlighted={highlight === r.msg.id}
                    canAct={canAct}
                    pinned={pinnedId === r.msg.id}
                    onReply={onReply}
                    onEdit={onEdit}
                    onJumpTo={jumpTo}
                  />
                ),
              )}
              {typingText && (
                <div className="mt-3 flex items-center gap-2 px-5" aria-live="polite">
                  <span className="flex items-center gap-1 rounded-full bg-bubble-in px-3 py-2.5 shadow-bubble">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="size-1.5 animate-typing rounded-full bg-ink-3" style={{ animationDelay: `${i * 0.15}s` }} />
                    ))}
                  </span>
                  <span className="text-xs text-ink-3">{typingText}…</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {!atBottom && (
        <button
          type="button"
          onClick={() => {
            scrollToBottom(true);
            setNewBelow(0);
          }}
          className="absolute bottom-4 right-4 flex h-11 animate-pop-in items-center gap-2 rounded-full border border-line bg-surface px-3.5 text-sm font-semibold text-ink shadow-pop"
          aria-label="Scroll to latest messages"
        >
          {newBelow > 0 && <span>{newBelow} new</span>}
          <ArrowDown className="size-5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** The pinned message, floating over the top of the chat. Tap it to jump there. */
function PinnedBar({ conv, messageId, onJump }: { conv: Conversation; messageId: string; onJump: (id: string) => void }) {
  const msg = useChat((s) => s.messages[conv.id]?.find((m) => m.id === messageId) ?? s.extra[messageId]);
  useEffect(() => {
    if (!msg) void ensureMessage(messageId);
  }, [msg, messageId]);
  const by = conv.pinned_by ? (conv.pinned_by === myId() ? 'you' : profileName(conv.pinned_by)) : null;

  return (
    <div className="relative z-[3] shrink-0 border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[920px] items-center gap-1 px-2 py-1 sm:px-4">
        <button
          type="button"
          onClick={() => onJump(messageId)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-surface-2"
        >
          <span className="h-8 w-[3px] shrink-0 rounded-full bg-brand" aria-hidden="true" />
          <span className="min-w-0">
            <span className="flex items-center gap-1 text-xs font-semibold text-ink">
              <Pin className="size-3 rotate-45" aria-hidden="true" />
              Pinned{by ? ` by ${by}` : ''}
            </span>
            <span className="block truncate text-[13px] text-ink-2">{msg ? previewOf(msg).text : 'Loading…'}</span>
          </span>
        </button>
        {conv.can_send && conv.my_state === 'active' && msg && (
          <IconButton label="Unpin message" size="sm" onClick={() => pinMessage(msg, false).catch((e) => toastError(e, 'Could not unpin'))}>
            <X />
          </IconButton>
        )}
      </div>
    </div>
  );
}
