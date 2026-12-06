import { memo, useEffect, useRef, useState, type ReactNode, type TouchEvent as ReactTouchEvent } from 'react';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCheck,
  Clock3,
  Copy,
  Download,
  Forward,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Reply,
  RotateCcw,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import { BUCKETS, QUICK_REACTIONS } from '../../lib/config';
import { downloadObject } from '../../lib/storage';
import { formatTime } from '../../lib/time';
import { cn, isEmojiOnly, isTouchDevice, linkify } from '../../lib/utils';
import { deleteMessage, discardMessage, ensureMessage, pinMessage, previewOf, retryMessage, toggleReaction, useChat } from '../../stores/chat';
import { profileName, useTeam } from '../../stores/team';
import { toast, toastError } from '../../stores/toast';
import type { Message } from '../../types';
import { myId } from '../../stores/auth';
import { UserAvatar, nameColorFor } from '../Avatar';
import { AudioPlayer, FileCard, MediaGrid, type MediaLike } from '../media';
import { Modal } from '../ui/Modal';
import { MenuItem, Popover } from '../ui/Popover';
import { confirmDialog } from '../ui/Confirm';
import { EmojiPicker } from './EmojiPicker';
import { ForwardModal } from './ForwardModal';

export type Receipt = 'sent' | 'delivered' | 'seen';

export interface BubbleProps {
  msg: Message;
  mine: boolean;
  isGroup: boolean;
  /** first message of a run from the same sender */
  first: boolean;
  /** last message of a run from the same sender */
  last: boolean;
  /** my messages: sent (one tick), delivered (two), seen (two blue); undefined while it is being worked out */
  receipt?: Receipt;
  highlighted: boolean;
  /** I can reply / react / pin here (not a request I haven't accepted, not blocked) */
  canAct: boolean;
  /** this is the chat's pinned message */
  pinned: boolean;
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onJumpTo: (id: string) => void;
}

export function RichText({ text, className }: { text: string; className?: string }) {
  return (
    <span className={cn('whitespace-pre-wrap break-words [overflow-wrap:anywhere]', className)}>
      {linkify(text).map((part, i) =>
        part.type === 'link' ? (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">
            {part.value}
          </a>
        ) : (
          <span key={i}>{part.value}</span>
        ),
      )}
    </span>
  );
}

function ReplyQuote({ id, convId, mine, onJumpTo }: { id: string; convId: string; mine: boolean; onJumpTo: (id: string) => void }) {
  const original = useChat((s) => s.messages[convId]?.find((m) => m.id === id) ?? s.extra[id]);
  useEffect(() => {
    if (!original) void ensureMessage(id);
  }, [id, original]);
  const name = useTeam((s) => (original?.sender_id ? s.profiles[original.sender_id]?.full_name : undefined));
  const preview = original ? previewOf(original).text : 'Original message';
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onJumpTo(id);
      }}
      className={cn(
        'mb-1 block w-full min-w-40 rounded-lg border-l-[3px] px-2.5 py-1.5 text-left text-[13px]',
        mine ? 'border-on-brand/60 bg-on-brand/10 text-on-brand' : 'border-brand-text bg-surface-2 text-ink',
      )}
    >
      <span className={cn('block truncate font-semibold', mine ? 'text-on-brand' : 'text-brand-text')}>{name ?? 'Message'}</span>
      <span className={cn('line-clamp-2', mine ? 'text-on-brand/75' : 'text-ink-2')}>{preview}</span>
    </button>
  );
}

function Reactions({ msg, mine }: { msg: Message; mine: boolean }) {
  const profiles = useTeam((s) => s.profiles);
  const me = myId();
  const entries = Object.entries(msg.reactions ?? {}).filter(([, ids]) => ids.length > 0);
  if (entries.length === 0) return null;
  return (
    <div className={cn('-mt-1.5 flex flex-wrap gap-1', mine ? 'justify-end pr-2' : 'pl-2')}>
      {entries.map(([emoji, ids]) => {
        const names = ids.map((id) => profiles[id]?.full_name ?? 'Someone').join(', ');
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => void toggleReaction(msg, emoji)}
            title={names}
            aria-label={`${emoji} ${ids.length} — ${names}`}
            className={cn(
              'relative z-[1] inline-flex h-7 items-center gap-1 rounded-full border px-2 text-sm shadow-sm transition-colors',
              me && ids.includes(me) ? 'border-brand/50 bg-brand-soft' : 'border-line bg-surface hover:bg-surface-2',
            )}
          >
            <span className="leading-none">{emoji}</span>
            {ids.length > 1 && <span className="text-xs font-semibold text-ink-2 tabular-nums">{ids.length}</span>}
          </button>
        );
      })}
    </div>
  );
}

function useLongPress(onLongPress: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };
  return {
    onTouchStart: (e: ReactTouchEvent) => {
      const t = e.touches[0];
      start.current = { x: t.clientX, y: t.clientY };
      timer.current = setTimeout(() => {
        timer.current = null;
        if (navigator.vibrate) navigator.vibrate(12);
        onLongPress();
      }, 430);
    },
    onTouchMove: (e: ReactTouchEvent) => {
      const t = e.touches[0];
      if (start.current && (Math.abs(t.clientX - start.current.x) > 8 || Math.abs(t.clientY - start.current.y) > 8)) cancel();
    },
    onTouchEnd: cancel,
    onTouchCancel: cancel,
  };
}

function MessageBubbleImpl({ msg, mine, isGroup, first, last, receipt, highlighted, canAct, pinned, onReply, onEdit, onJumpTo }: BubbleProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [forwardOpen, setForwardOpen] = useState(false);
  // only messages that arrive while the chat is open get the "pop in" animation
  const [fresh] = useState(() => Boolean(msg._status) || Date.now() * 1000 - (msg._t ?? 0) < 6_000_000);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [reactAnchor, setReactAnchor] = useState<HTMLElement | null>(null);
  const [pickerAnchor, setPickerAnchor] = useState<HTMLElement | null>(null);
  const longPress = useLongPress(() => setSheetOpen(true));

  if (msg.kind === 'system') {
    return (
      <div className={cn('my-2 flex justify-center px-4', fresh && 'animate-pop-in')} data-mid={msg.id}>
        <span className="glass max-w-[85%] rounded-full border border-line px-3.5 py-1.5 text-center text-xs font-medium text-ink-2 shadow-soft">
          {msg.body}
        </span>
      </div>
    );
  }

  const deleted = Boolean(msg.deleted_at);
  const media: MediaLike[] = msg.attachments
    .filter((a) => a.kind === 'image' || a.kind === 'video')
    .map((a) => ({
      path: a.path,
      kind: a.kind as 'image' | 'video',
      poster: a.poster,
      width: a.width,
      height: a.height,
      duration: a.duration,
      name: a.name,
    }));
  const audios = msg.attachments.filter((a) => a.kind === 'audio');
  const files = msg.attachments.filter((a) => a.kind === 'file');
  const body = msg.body ?? '';
  const emojiOnly = !deleted && msg.attachments.length === 0 && !msg.reply_to_id && isEmojiOnly(body);
  const sending = msg._status === 'sending';
  const failed = msg._status === 'failed';
  const canEdit = mine && !deleted && !msg._status && msg.kind === 'text';
  const canReact = canAct && !deleted && !msg._status;
  const mediaOnly = media.length > 0 && !body && files.length === 0 && audios.length === 0 && !msg.reply_to_id;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      toast('Copied');
    } catch {
      toast('Could not copy', 'error');
    }
  };
  const downloadAll = async () => {
    for (const a of msg.attachments) {
      try {
        await downloadObject(BUCKETS.chat, a.path, a.name);
      } catch (e) {
        toastError(e, 'Could not download');
      }
    }
  };
  const remove = async () => {
    const ok = await confirmDialog({
      title: 'Delete message?',
      body: 'It will be removed for everyone in this chat.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (ok) void deleteMessage(msg);
  };

  // Time and ticks sit on my bubble, on the plain chat background (emoji-only messages have no
  // bubble), or over a photo. Ticks are monochrome: delivered ones are faded, seen ones are solid.
  const tone: 'bubble' | 'plain' | 'photo' = mediaOnly ? 'photo' : mine && !emojiOnly ? 'bubble' : 'plain';
  const meta = (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap text-[11px] leading-none tabular-nums',
        tone === 'photo' ? 'text-white/80' : tone === 'bubble' ? 'text-on-brand/60' : 'text-ink-3',
      )}
    >
      {pinned && !deleted && <Pin className="size-3 rotate-45" aria-label="Pinned" />}
      {msg.edited_at && !deleted && <span>edited</span>}
      <span>{formatTime(msg.created_at)}</span>
      {mine &&
        !deleted &&
        (sending ? (
          <Clock3 className="size-3.5" aria-label="Sending" />
        ) : failed ? (
          <AlertCircle className="size-3.5 text-danger" aria-label="Not sent" />
        ) : receipt === 'seen' ? (
          <CheckCheck
            className={cn('size-4', tone === 'photo' ? 'text-white' : tone === 'bubble' ? 'text-tick-seen' : 'text-tick-seen-plain')}
            strokeWidth={2.75}
            aria-label="Seen"
          />
        ) : receipt === 'delivered' ? (
          <CheckCheck className="size-4" aria-label="Delivered" />
        ) : receipt === 'sent' ? (
          <Check className="size-3.5" aria-label="Sent" />
        ) : (
          <span className="w-4" aria-hidden="true" />
        ))}
    </span>
  );

  const actions: Array<{ key: string; icon: ReactNode; label: string; run: () => void; danger?: boolean }> = [];
  if (canReact) actions.push({ key: 'reply', icon: <Reply />, label: 'Reply', run: () => onReply(msg) });
  if (!deleted && !msg._status && (body || msg.attachments.length))
    actions.push({ key: 'forward', icon: <Forward />, label: 'Forward', run: () => setForwardOpen(true) });
  if (canReact)
    actions.push({
      key: 'pin',
      icon: pinned ? <PinOff /> : <Pin />,
      label: pinned ? 'Unpin' : 'Pin to top',
      run: () => void pinMessage(msg, !pinned).catch((e) => toastError(e, pinned ? 'Could not unpin' : 'Could not pin')),
    });
  if (body && !deleted) actions.push({ key: 'copy', icon: <Copy />, label: 'Copy text', run: () => void copy() });
  if (canEdit && body) actions.push({ key: 'edit', icon: <Pencil />, label: 'Edit', run: () => onEdit(msg) });
  if (msg.attachments.length && !deleted && !msg._status)
    actions.push({
      key: 'download',
      icon: <Download />,
      label: msg.attachments.length > 1 ? 'Download all' : 'Download',
      run: () => void downloadAll(),
    });
  if (mine && !deleted && !msg._status) actions.push({ key: 'delete', icon: <Trash2 />, label: 'Delete', run: () => void remove(), danger: true });

  const bubbleShape = mine
    ? cn('rounded-[18px]', last ? 'rounded-br-[6px]' : '', !first && 'rounded-tr-[6px]')
    : cn('rounded-[18px]', last ? 'rounded-bl-[6px]' : '', !first && 'rounded-tl-[6px]');

  return (
    <div
      data-mid={msg.id}
      className={cn(
        'group/msg flex w-full gap-2 px-3 sm:px-5',
        mine ? 'justify-end' : 'justify-start',
        first ? 'mt-3' : 'mt-0.5',
        fresh && (mine ? 'origin-bottom-right animate-bubble' : 'origin-bottom-left animate-bubble'),
      )}
    >
      {!mine && isGroup && (
        <span className="w-8 shrink-0 self-end">{last && <UserAvatar userId={msg.sender_id} size={32} showOnline={false} />}</span>
      )}
      <div className={cn('flex min-w-0 max-w-[min(80%,560px)] flex-col', mine ? 'items-end' : 'items-start')}>
        {!mine && isGroup && first && (
          <span className="mb-1 ml-3 text-xs font-bold" style={nameColorFor(msg.sender_id)}>
            {profileName(msg.sender_id)}
          </span>
        )}
        <div className={cn('flex max-w-full items-center gap-1', mine ? 'flex-row-reverse' : 'flex-row')}>
          <div
            {...(isTouchDevice() ? longPress : {})}
            onContextMenu={(e) => {
              if (!isTouchDevice()) return;
              e.preventDefault();
              setSheetOpen(true);
            }}
            className={cn(
              'relative min-w-0 max-w-full transition-shadow duration-300 [-webkit-touch-callout:none]',
              emojiOnly
                ? 'px-1'
                : cn(
                    bubbleShape,
                    mine ? 'bg-brand-gradient text-on-brand' : 'bg-bubble-in text-ink shadow-bubble',
                    media.length || files.length || audios.length ? 'p-1' : 'px-3.5 py-2',
                    // photos/files set the width; a long caption wraps under them
                    (media.length > 0 || files.length > 0) && 'w-min',
                  ),
              highlighted && 'ring-4 ring-brand-text/40',
              sending && 'opacity-90',
            )}
          >
            {deleted ? (
              <span className={cn('flex items-center gap-1.5 py-0.5 text-[15px] italic', mine ? 'text-on-brand/70' : 'text-ink-3')}>
                <Ban className="size-4" aria-hidden="true" /> This message was deleted
                <span className="ml-2 not-italic">{meta}</span>
              </span>
            ) : (
              <>
                {msg.forwarded && (
                  <span
                    className={cn(
                      'flex items-center gap-1 text-[12px] font-medium italic',
                      mine ? 'text-on-brand/70' : 'text-ink-3',
                      media.length || files.length || audios.length ? 'px-2 pb-1 pt-1' : '-mt-0.5 mb-0.5',
                    )}
                  >
                    <Forward className="size-3.5" aria-hidden="true" /> Forwarded
                  </span>
                )}
                {msg.reply_to_id && (
                  <div className={cn(media.length || files.length || audios.length ? 'px-0' : '-mx-1')}>
                    <ReplyQuote id={msg.reply_to_id} convId={msg.conversation_id} mine={mine} onJumpTo={onJumpTo} />
                  </div>
                )}
                {media.length > 0 && (
                  <div className="relative overflow-hidden rounded-2xl">
                    <MediaGrid bucket={BUCKETS.chat} items={media} variant="chat" />
                    {mediaOnly && (
                      <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded-full bg-black/50 px-2 py-1">
                        {meta}
                      </span>
                    )}
                  </div>
                )}
                {audios.map((a) => (
                  <div key={a.path} className="px-2">
                    <AudioPlayer bucket={BUCKETS.chat} path={a.path} duration={a.duration} mine={mine} />
                  </div>
                ))}
                {files.length > 0 && (
                  <div className={cn('flex flex-col gap-1', media.length && 'mt-1')}>
                    {files.map((a) => (
                      <FileCard key={a.path} bucket={BUCKETS.chat} path={a.path} name={a.name} size={a.size} mime={a.mime} mine={mine} />
                    ))}
                  </div>
                )}
                {body ? (
                  <div
                    className={cn(media.length || files.length || audios.length ? 'px-2.5 pb-1.5 pt-1.5' : '', emojiOnly && 'text-4xl leading-tight')}
                  >
                    <RichText text={body} className="text-[15px] leading-[1.45]" />
                    {!emojiOnly && <span className="float-right ml-3 mt-1.5 translate-y-0.5">{meta}</span>}
                    {emojiOnly && <div className="mt-0.5 text-right text-base">{meta}</div>}
                  </div>
                ) : !mediaOnly ? (
                  <div className="flex justify-end px-2 pb-1">{meta}</div>
                ) : null}
                {sending && msg._progress !== undefined && (
                  <div
                    className="mx-2 mb-1 mt-1 h-1 overflow-hidden rounded-full bg-on-brand/25"
                    role="progressbar"
                    aria-valuenow={Math.round((msg._progress ?? 0) * 100)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Uploading"
                  >
                    <div
                      className="h-full rounded-full bg-on-brand transition-[width] duration-200"
                      style={{ width: `${Math.max(4, (msg._progress ?? 0) * 100)}%` }}
                    />
                  </div>
                )}
              </>
            )}
          </div>

          {/* desktop hover actions */}
          {!deleted && !msg._status && (
            <div className="hidden shrink-0 items-center opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover/msg:opacity-100 md:flex">
              {canReact && (
                <button
                  type="button"
                  onClick={(e) => setReactAnchor(e.currentTarget)}
                  aria-label="React"
                  title="React"
                  className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
                >
                  <SmilePlus className="size-[18px]" aria-hidden="true" />
                </button>
              )}
              {canReact && (
                <button
                  type="button"
                  onClick={() => onReply(msg)}
                  aria-label="Reply"
                  title="Reply"
                  className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
                >
                  <Reply className="size-[18px]" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={(e) => setMenuAnchor(e.currentTarget)}
                aria-label="More actions"
                title="More"
                className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"
              >
                <MoreHorizontal className="size-[18px]" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {failed && (
          <div className="mt-1 flex items-center gap-3 pr-1 text-xs font-medium text-danger">
            <span className="flex items-center gap-1">
              <AlertCircle className="size-3.5" aria-hidden="true" /> {msg._error || 'Not sent'}
            </span>
            <button type="button" onClick={() => retryMessage(msg)} className="inline-flex items-center gap-1 underline">
              <RotateCcw className="size-3.5" aria-hidden="true" /> Retry
            </button>
            <button type="button" onClick={() => discardMessage(msg)} className="underline">
              Remove
            </button>
          </div>
        )}

        <Reactions msg={msg} mine={mine} />
      </div>

      {/* quick reactions (desktop) */}
      <Popover
        anchor={reactAnchor}
        open={Boolean(reactAnchor)}
        onClose={() => setReactAnchor(null)}
        placement={mine ? 'top-end' : 'top-start'}
        className="min-w-0 p-1"
        label="React"
      >
        <div className="flex items-center gap-0.5">
          {QUICK_REACTIONS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => {
                setReactAnchor(null);
                void toggleReaction(msg, e);
              }}
              className="grid size-10 place-items-center rounded-full text-[22px] transition-transform hover:scale-110 hover:bg-surface-2"
              aria-label={`React ${e}`}
            >
              {e}
            </button>
          ))}
          <button
            type="button"
            onClick={(ev) => {
              const anchor = reactAnchor;
              setReactAnchor(null);
              setPickerAnchor(anchor ?? ev.currentTarget);
            }}
            className="grid size-10 place-items-center rounded-full text-ink-2 hover:bg-surface-2"
            aria-label="More reactions"
          >
            <SmilePlus className="size-5" aria-hidden="true" />
          </button>
        </div>
      </Popover>

      <Popover
        anchor={pickerAnchor}
        open={Boolean(pickerAnchor)}
        onClose={() => setPickerAnchor(null)}
        placement={mine ? 'top-end' : 'top-start'}
        role="dialog"
        label="Pick a reaction"
      >
        <EmojiPicker
          onPick={(e) => {
            setPickerAnchor(null);
            void toggleReaction(msg, e);
          }}
        />
      </Popover>

      <Popover
        anchor={menuAnchor}
        open={Boolean(menuAnchor)}
        onClose={() => setMenuAnchor(null)}
        placement={mine ? 'bottom-end' : 'bottom-start'}
        label="Message actions"
      >
        {actions.map((a) => (
          <MenuItem
            key={a.key}
            icon={a.icon}
            danger={a.danger}
            onClick={() => {
              setMenuAnchor(null);
              a.run();
            }}
          >
            {a.label}
          </MenuItem>
        ))}
      </Popover>

      {forwardOpen && <ForwardModal msg={msg} open onClose={() => setForwardOpen(false)} />}

      {/* touch: long-press action sheet */}
      <Modal open={sheetOpen} onClose={() => setSheetOpen(false)} size="sm" bare>
        <div className="px-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {canReact && (
            <div className="mb-2 flex items-center justify-between rounded-2xl bg-surface-2 p-1.5">
              {QUICK_REACTIONS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => {
                    setSheetOpen(false);
                    void toggleReaction(msg, e);
                  }}
                  className="grid size-11 place-items-center rounded-full text-[26px] active:bg-surface-3"
                  aria-label={`React ${e}`}
                >
                  {e}
                </button>
              ))}
            </div>
          )}
          {actions.map((a) => (
            <MenuItem
              key={a.key}
              icon={a.icon}
              danger={a.danger}
              onClick={() => {
                setSheetOpen(false);
                a.run();
              }}
            >
              {a.label}
            </MenuItem>
          ))}
          {actions.length === 0 && !canReact && <p className="py-4 text-center text-sm text-ink-3">No actions available</p>}
        </div>
      </Modal>
    </div>
  );
}

export const MessageBubble = memo(MessageBubbleImpl);
