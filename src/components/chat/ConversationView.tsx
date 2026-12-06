import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { ArrowLeft, Info, MessageCircleOff, UploadCloud } from 'lucide-react';
import { LIMITS } from '../../lib/config';
import { prepareForChat, prepareInOrder, revokePrepared, type PreparedFile } from '../../lib/media';
import { formatLastSeen } from '../../lib/time';
import { cn, firstName, plural } from '../../lib/utils';
import { openConversation, setActiveConversation, typingUserIds, useChat } from '../../stores/chat';
import { PRESENCE_LABEL, presenceOf, useTeam } from '../../stores/team';
import { toast, toastError } from '../../stores/toast';
import type { Conversation, Message } from '../../types';
import { ConversationAvatar, otherMemberId } from '../Avatar';
import { Button, EmptyState, IconButton, PageSpinner } from '../ui';
import { ChatInfo } from './ChatInfo';
import { useConversationTitle } from './ChatList';
import { Composer } from './Composer';
import { CannotSend, IncomingRequest, RequestSentNote } from './RequestPanels';
import { MessageList } from './MessageList';

export function ConversationView({ convId }: { convId: string }) {
  const conv = useChat((s) => s.conversations[convId]);
  const loaded = useChat((s) => s.loaded);
  const exists = Boolean(conv);

  // open / close the conversation (marks it read, loads messages, tracks "active")
  useEffect(() => {
    if (!exists) return;
    void openConversation(convId);
    return () => {
      if (useChat.getState().activeId === convId) setActiveConversation(null);
    };
  }, [convId, exists]);

  if (!conv) {
    if (!loaded) return <PageSpinner label="Loading chat" />;
    return (
      <div className="flex h-full w-full flex-col bg-surface">
        <div className="pt-safe lg:hidden">
          <div className="flex h-16 items-center px-2">
            <BackButton />
          </div>
        </div>
        <EmptyState
          className="flex-1 bg-chat"
          icon={<MessageCircleOff />}
          title="Chat not found"
          body="This chat doesn't exist, or you're no longer a member of it."
          action={<BackToChats />}
        />
      </div>
    );
  }

  return <OpenConversation conv={conv} />;
}

function BackToChats() {
  const navigate = useNavigate();
  return (
    <Button variant="secondary" onClick={() => navigate('/chats')}>
      Back to chats
    </Button>
  );
}

function BackButton() {
  const navigate = useNavigate();
  return (
    <IconButton label="Back to chats" className="lg:hidden" onClick={() => navigate('/chats')}>
      <ArrowLeft />
    </IconButton>
  );
}

function OpenConversation({ conv }: { conv: Conversation }) {
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [pending, setPending] = useState<PreparedFile[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const alive = useRef(true);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const preparingRef = useRef(0);

  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const infoOpen = params.get('info') === '1';

  const openInfo = useCallback(() => {
    if (infoOpen) return;
    setParams({ info: '1' }, { state: { infoPushed: true } });
  }, [infoOpen, setParams]);

  const closeInfo = useCallback(() => {
    if ((location.state as { infoPushed?: boolean } | null)?.infoPushed) navigate(-1);
    else setParams({}, { replace: true });
  }, [location.state, navigate, setParams]);

  // unsent picked files must release their preview URLs
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      revokePrepared(pendingRef.current);
    };
  }, []);

  const onReply = useCallback((m: Message) => {
    setEditing(null);
    setReplyTo(m);
  }, []);
  const onEdit = useCallback((m: Message) => {
    setReplyTo(null);
    setEditing(m);
  }, []);
  const onCancelReply = useCallback(() => setReplyTo(null), []);
  const onCancelEdit = useCallback(() => setEditing(null), []);

  const onRemovePending = useCallback((id: string) => {
    setPending((list) => {
      const gone = list.filter((f) => f.id === id);
      revokePrepared(gone);
      return list.filter((f) => f.id !== id);
    });
  }, []);
  // after sending: the preview URLs now belong to the sent message, so do not revoke them
  const onClearPending = useCallback(() => setPending([]), []);

  const addFiles = useCallback(async (files: File[], asDocument: boolean) => {
    if (files.length === 0) return;
    const room = LIMITS.attachmentsPerMessage - pendingRef.current.length - preparingRef.current;
    if (room <= 0) {
      toast(`You can send up to ${LIMITS.attachmentsPerMessage} files in one message`);
      return;
    }
    const take = files.slice(0, room);
    if (files.length > room) toast(`Only ${plural(room, 'more file')} fit in this message — the rest were skipped`);

    preparingRef.current += take.length;
    setPreparing(preparingRef.current);

    await prepareInOrder(take, (f) => prepareForChat(f, asDocument), {
      onReady: (batch) => {
        if (alive.current) setPending((list) => [...list, ...batch]);
        else revokePrepared(batch);
      },
      onError: (f, e) => toastError(e, `Could not add ${f.name}`),
      onSettled: () => {
        preparingRef.current -= 1;
        if (alive.current) setPreparing(preparingRef.current);
      },
    });
  }, []);

  const onAddFiles = useCallback((files: File[], asDocument: boolean) => void addFiles(files, asDocument), [addFiles]);

  const request = conv.my_state === 'pending';
  const canCompose = !request && conv.can_send;

  // drag & drop files anywhere on the conversation
  const hasFiles = (e: DragEvent) => canCompose && Array.from(e.dataTransfer?.types ?? []).includes('Files');
  const dragHandlers = {
    onDragEnter: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    },
    onDragOver: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    },
    onDragLeave: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDragging(false);
    },
    onDrop: (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      if (editing) {
        toast('Finish editing your message first');
        return;
      }
      const files = Array.from(e.dataTransfer.files ?? []);
      if (files.length) void addFiles(files, false);
    },
  };

  return (
    <div className="relative flex h-full min-w-0 flex-1">
      <div className="relative flex min-w-0 flex-1 flex-col bg-chat" {...dragHandlers}>
        <ConversationHeader conv={conv} onOpenInfo={openInfo} infoOpen={infoOpen} />
        <MessageList conv={conv} onReply={onReply} onEdit={onEdit} />
        {request ? (
          <IncomingRequest conv={conv} />
        ) : !conv.can_send ? (
          <CannotSend conv={conv} />
        ) : (
          <>
            {conv.type === 'direct' && conv.peer_state === 'pending' && <RequestSentNote conv={conv} />}
            <Composer
              key={conv.id}
              conv={conv}
              replyTo={replyTo}
              onCancelReply={onCancelReply}
              editing={editing}
              onCancelEdit={onCancelEdit}
              pending={pending}
              preparing={preparing}
              onRemovePending={onRemovePending}
              onClearPending={onClearPending}
              onAddFiles={onAddFiles}
            />
          </>
        )}

        {dragging && (
          <div className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-brand-text bg-surface/90 text-center backdrop-blur-sm animate-fade-in">
            <span className="grid size-16 animate-float place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow">
              <UploadCloud className="size-8" aria-hidden="true" />
            </span>
            <p className="font-display text-xl font-semibold text-ink">Drop files to share</p>
            <p className="text-sm text-ink-2">Photos, videos and documents up to {Math.round(LIMITS.fileBytes / 1024 / 1024)} MB each</p>
          </div>
        )}
      </div>

      {infoOpen && <ChatInfo conv={conv} onClose={closeInfo} />}
    </div>
  );
}

function ConversationHeader({ conv, onOpenInfo, infoOpen }: { conv: Conversation; onOpenInfo: () => void; infoOpen: boolean }) {
  const title = useConversationTitle(conv);
  const isGroup = conv.type === 'group';
  const otherId = isGroup ? null : otherMemberId(conv);
  const other = useTeam((s) => (otherId ? s.profiles[otherId] : undefined));
  const otherOnline = useTeam((s) => (otherId ? Boolean(s.online[otherId]) : false));
  const onlineCount = useTeam((s) => (isGroup ? conv.member_ids.filter((id) => s.online[id]).length : 0));
  const typingMap = useChat((s) => s.typing[conv.id]);
  const profiles = useTeam((s) => s.profiles);
  const typers = typingUserIds(typingMap);

  let subtitle: string;
  let subtitleTone: 'brand' | 'muted' = 'muted';
  if (typers.length > 0) {
    subtitleTone = 'brand';
    subtitle = isGroup
      ? typers.length === 1
        ? `${firstName(profiles[typers[0]]?.full_name) || 'Someone'} is typing…`
        : `${typers.length} people are typing…`
      : 'typing…';
  } else if (isGroup) {
    subtitle = `${plural(conv.member_ids.length, 'member')}${onlineCount > 0 ? ` · ${onlineCount} online` : ''}`;
  } else if (other && !other.active) {
    subtitle = 'Account deactivated';
  } else if (otherOnline) {
    const state = presenceOf(other, true);
    subtitleTone = state === 'online' ? 'brand' : 'muted';
    subtitle = PRESENCE_LABEL[state];
    if (other?.status_text) subtitle += ` · ${other.status_text}`;
  } else {
    subtitle = formatLastSeen(other?.last_seen_at);
    if (other?.status_text) subtitle += ` · ${other.status_text}`;
  }
  if (!isGroup && conv.peer_state === 'pending' && typers.length === 0) {
    subtitleTone = 'muted';
    subtitle = 'Request sent · waiting for them to accept';
  }

  return (
    <header className="glass relative z-[4] shrink-0 border-b border-line pt-safe">
      <div className="flex h-16 items-center gap-1 px-2 sm:px-3">
        <BackButton />
        <button
          type="button"
          onClick={onOpenInfo}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1.5 py-1.5 text-left transition-colors hover:bg-surface-2"
          aria-label={`${title} — open ${isGroup ? 'group' : 'contact'} info`}
        >
          <ConversationAvatar conversation={conv} size={42} />
          <span className="min-w-0">
            <span className="block truncate font-display text-[17px] font-semibold leading-tight text-ink">{title}</span>
            <span
              className={cn('block truncate text-[13px] leading-tight', subtitleTone === 'brand' ? 'font-medium text-brand-text' : 'text-ink-3')}
              aria-live="polite"
            >
              {subtitle}
            </span>
          </span>
        </button>
        <IconButton label={isGroup ? 'Group info' : 'Contact info'} onClick={onOpenInfo} active={infoOpen} aria-pressed={infoOpen}>
          <Info />
        </IconButton>
      </div>
    </header>
  );
}
