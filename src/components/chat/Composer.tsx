import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { Camera, FileText, Image as ImageIcon, Loader2, Mic, Paperclip, Pencil, Play, Reply, SendHorizontal, Smile, Trash2, X } from 'lucide-react';
import { LIMITS } from '../../lib/config';
import type { PreparedFile } from '../../lib/media';
import { formatBytes, formatDuration, isTouchDevice, middleTruncate, uuid } from '../../lib/utils';
import { editMessage, previewOf, sendMessage } from '../../stores/chat';
import { createTypingSender } from '../../stores/realtime';
import { getDraft, saveDraft } from '../../stores/drafts';
import { profileName } from '../../stores/team';
import { toast, toastError } from '../../stores/toast';
import type { Conversation, Message } from '../../types';
import { fileIconFor } from '../media';
import { IconButton } from '../ui';
import { MenuItem, Popover } from '../ui/Popover';
import { EmojiPicker } from './EmojiPicker';

const canRecord = () => typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

interface Recording {
  recorder: MediaRecorder;
  stream: MediaStream;
  chunks: Blob[];
  startedAt: number;
}

export function Composer({
  conv,
  replyTo,
  onCancelReply,
  editing,
  onCancelEdit,
  pending,
  preparing,
  onRemovePending,
  onClearPending,
  onAddFiles,
}: {
  conv: Conversation;
  replyTo: Message | null;
  onCancelReply: () => void;
  editing: Message | null;
  onCancelEdit: () => void;
  pending: PreparedFile[];
  preparing: number;
  onRemovePending: (id: string) => void;
  onClearPending: () => void;
  onAddFiles: (files: File[], asDocument: boolean) => void;
}) {
  const [text, setText] = useState(() => getDraft(conv.id));
  const [attachAnchor, setAttachAnchor] = useState<HTMLElement | null>(null);
  const [emojiAnchor, setEmojiAnchor] = useState<HTMLElement | null>(null);
  const [rec, setRec] = useState<Recording | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const mediaInput = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const typing = useMemo(() => createTypingSender(conv.id), [conv.id]);
  const touch = isTouchDevice();

  useEffect(() => {
    typing.join();
    return () => typing.stop();
  }, [typing]);

  // editing: put the message text in the box
  useEffect(() => {
    if (editing) {
      setText(editing.body ?? '');
      requestAnimationFrame(() => {
        const ta = taRef.current;
        if (ta) {
          ta.focus();
          ta.setSelectionRange(ta.value.length, ta.value.length);
        }
      });
    }
  }, [editing]);

  useEffect(() => {
    if (replyTo) taRef.current?.focus();
  }, [replyTo]);

  // desktop: ready to type as soon as a chat opens (phones: don't pop the keyboard up)
  useEffect(() => {
    if (!isTouchDevice()) taRef.current?.focus({ preventScroll: true });
  }, []);

  // save drafts per chat
  useEffect(() => {
    if (editing) return;
    const t = setTimeout(() => saveDraft(conv.id, text), 300);
    return () => clearTimeout(t);
  }, [text, conv.id, editing]);

  // auto-grow
  useLayoutEffect(() => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 168)}px`;
  }, [text]);

  // recording timer + limit
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => {
      const secs = (Date.now() - rec.startedAt) / 1000;
      setElapsed(secs);
      if (secs >= LIMITS.voiceSeconds) stopRecording(true);
    }, 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec]);

  // stop the mic if the user leaves the chat while recording (unmount only)
  const recRef = useRef<Recording | null>(null);
  recRef.current = rec;
  useEffect(
    () => () => {
      const r = recRef.current;
      if (r) {
        r.recorder.onstop = null;
        if (r.recorder.state !== 'inactive') r.recorder.stop();
        r.stream.getTracks().forEach((t) => t.stop());
      }
    },
    [],
  );

  const hasContent = text.trim().length > 0 || pending.length > 0;

  const send = () => {
    if (editing) {
      const body = text;
      if (!body.trim() && editing.attachments.length === 0) {
        toast('A message cannot be empty');
        return;
      }
      void editMessage(editing, body);
      onCancelEdit();
      setText(getDraft(conv.id));
      return;
    }
    if (!hasContent || preparing > 0) return;
    sendMessage(conv.id, text, pending, replyTo?.id ?? null);
    setText('');
    saveDraft(conv.id, '');
    onClearPending();
    onCancelReply();
    typing.stop();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !touch && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    } else if (e.key === 'Escape') {
      if (editing) {
        onCancelEdit();
        setText(getDraft(conv.id));
      } else if (replyTo) onCancelReply();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData?.files ?? []);
    if (files.length && !editing) {
      e.preventDefault();
      onAddFiles(files, false);
    }
  };

  const insertEmoji = (emoji: string) => {
    const ta = taRef.current;
    if (!ta) {
      setText((t) => t + emoji);
      return;
    }
    const start = ta.selectionStart ?? text.length;
    const end = ta.selectionEnd ?? text.length;
    const next = text.slice(0, start) + emoji + text.slice(end);
    setText(next);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + emoji.length;
      ta.setSelectionRange(pos, pos);
    });
  };

  const startRecording = async () => {
    if (!canRecord()) {
      toast('Voice messages are not supported in this browser', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(
        (t) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(t),
      );
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.start(250);
      setElapsed(0);
      setRec({ recorder, stream, chunks, startedAt: Date.now() });
    } catch {
      toastError('Microphone permission was denied');
    }
  };

  const stopRecording = (shouldSend: boolean) => {
    const r = rec;
    if (!r) return;
    const seconds = (Date.now() - r.startedAt) / 1000;
    r.recorder.onstop = () => {
      r.stream.getTracks().forEach((t) => t.stop());
      if (!shouldSend) return;
      if (seconds < 1) {
        toast('Hold on a little longer to record a voice message');
        return;
      }
      const type = (r.recorder.mimeType || 'audio/webm').split(';')[0];
      const blob = new Blob(r.chunks, { type });
      const ext = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
      const file: PreparedFile = {
        id: uuid(),
        kind: 'audio',
        name: `Voice message.${ext}`,
        blob,
        mime: type,
        ext,
        size: blob.size,
        duration: seconds,
      };
      sendMessage(conv.id, '', [file], replyTo?.id ?? null);
      onCancelReply();
    };
    recRef.current = null;
    if (r.recorder.state !== 'inactive') r.recorder.stop();
    else r.recorder.onstop?.call(r.recorder, new Event('stop'));
    setRec(null);
  };

  const pickFiles = (input: HTMLInputElement | null, asDocument: boolean) => {
    if (!input) return;
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      input.value = '';
      if (files.length) onAddFiles(files, asDocument);
    };
    input.click();
  };

  const replyName = replyTo ? (replyTo.sender_id ? profileName(replyTo.sender_id) : 'Message') : '';

  return (
    <div className="glass shrink-0 border-t border-line px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-[max(1rem,calc((100%_-_880px)_/_2))]">
      {(replyTo || editing) && (
        <div className="mb-2 flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2">
          {editing ? (
            <Pencil className="size-4 shrink-0 text-brand-text" aria-hidden="true" />
          ) : (
            <Reply className="size-4 shrink-0 text-brand-text" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1 border-l-2 border-brand-text pl-2.5">
            <p className="text-xs font-bold text-brand-text">{editing ? 'Edit message' : `Replying to ${replyName}`}</p>
            <p className="truncate text-[13px] text-ink-2">{previewOf((editing ?? replyTo)!).text}</p>
          </div>
          <IconButton
            label={editing ? 'Cancel editing' : 'Cancel reply'}
            size="sm"
            onClick={() => {
              if (editing) {
                onCancelEdit();
                setText(getDraft(conv.id));
              } else onCancelReply();
            }}
          >
            <X />
          </IconButton>
        </div>
      )}

      {(pending.length > 0 || preparing > 0) && !editing && (
        <div className="-mx-1.5 mb-1 flex gap-2 overflow-x-auto no-scrollbar px-1.5 pb-1 pt-2" aria-label="Files to send">
          {pending.map((f) => {
            const Icon = fileIconFor(f.name, f.mime);
            return (
              <div key={f.id} className="relative shrink-0">
                {f.kind === 'image' && f.previewUrl ? (
                  <img src={f.previewUrl} alt={f.name} className="size-20 rounded-xl object-cover ring-1 ring-line" />
                ) : f.kind === 'video' ? (
                  <div className="relative size-20 overflow-hidden rounded-xl bg-black ring-1 ring-line">
                    {f.posterUrl ? <img src={f.posterUrl} alt="" className="size-full object-cover" /> : null}
                    <span className="absolute inset-0 grid place-items-center">
                      <Play className="size-6 fill-white text-white" aria-hidden="true" />
                    </span>
                    {f.duration ? (
                      <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1 text-[10px] font-semibold text-white">
                        {formatDuration(f.duration)}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex h-20 w-44 items-center gap-2 rounded-xl bg-surface-2 p-2.5 ring-1 ring-line">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
                      <Icon className="size-5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-ink">{middleTruncate(f.name, 22)}</span>
                      <span className="block text-xs text-ink-3">{formatBytes(f.size)}</span>
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onRemovePending(f.id)}
                  aria-label={`Remove ${f.name}`}
                  className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-ink text-surface shadow"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
          {Array.from({ length: preparing }).map((_, i) => (
            <div key={`prep-${i}`} className="grid size-20 shrink-0 place-items-center rounded-xl bg-surface-2 text-ink-3 ring-1 ring-line">
              <Loader2 className="size-5 animate-spin" aria-label="Preparing file" />
            </div>
          ))}
        </div>
      )}

      {rec ? (
        <div className="flex h-12 items-center gap-2">
          <IconButton label="Cancel recording" onClick={() => stopRecording(false)} className="text-danger hover:bg-danger-soft hover:text-danger">
            <Trash2 />
          </IconButton>
          <div className="flex flex-1 items-center gap-3 rounded-full bg-surface-2 px-4 py-2.5">
            <span className="size-2.5 animate-pulse rounded-full bg-danger-fill" aria-hidden="true" />
            <span className="text-[15px] font-semibold text-ink tabular-nums">{formatDuration(elapsed)}</span>
            <span className="truncate text-sm text-ink-3">Recording voice message…</span>
          </div>
          <IconButton label="Send voice message" variant="primary" size="lg" onClick={() => stopRecording(true)}>
            <SendHorizontal />
          </IconButton>
        </div>
      ) : (
        <div className="flex items-end gap-1.5">
          {!editing && (
            <IconButton
              label="Attach"
              size="lg"
              onClick={(e) => setAttachAnchor(attachAnchor ? null : e.currentTarget)}
              aria-expanded={Boolean(attachAnchor)}
            >
              <Paperclip />
            </IconButton>
          )}
          <div className="flex min-h-11 flex-1 items-end rounded-[22px] bg-surface-2 pl-4 pr-1 focus-within:ring-2 focus-within:ring-brand-text/40">
            <textarea
              ref={taRef}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (e.target.value.trim() && !editing) typing.typing();
              }}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              rows={1}
              placeholder={editing ? 'Edit your message' : 'Message'}
              aria-label="Message"
              maxLength={8000}
              className="max-h-[168px] min-h-11 flex-1 resize-none bg-transparent py-[11px] text-base leading-[22px] text-ink placeholder:text-ink-3 outline-none md:text-[15px] scroll-thin"
            />
            <IconButton label="Emoji" size="md" className="mb-0.5" onClick={(e) => setEmojiAnchor(emojiAnchor ? null : e.currentTarget)}>
              <Smile />
            </IconButton>
          </div>
          {hasContent || editing || !canRecord() ? (
            <IconButton
              label={editing ? 'Save' : 'Send'}
              variant="primary"
              size="lg"
              onMouseDown={(e) => e.preventDefault()}
              onClick={send}
              disabled={(!hasContent && !editing) || preparing > 0}
            >
              <SendHorizontal />
            </IconButton>
          ) : (
            <IconButton label="Record voice message" size="lg" variant="soft" onClick={() => void startRecording()}>
              <Mic />
            </IconButton>
          )}
        </div>
      )}

      <Popover anchor={attachAnchor} open={Boolean(attachAnchor)} onClose={() => setAttachAnchor(null)} placement="top-start" label="Attach">
        <MenuItem
          icon={<ImageIcon className="text-brand-text" />}
          onClick={() => {
            setAttachAnchor(null);
            pickFiles(mediaInput.current, false);
          }}
        >
          Photos & videos
        </MenuItem>
        <MenuItem
          icon={<FileText className="text-brand-text" />}
          onClick={() => {
            setAttachAnchor(null);
            pickFiles(docInput.current, true);
          }}
        >
          Document
        </MenuItem>
        {touch && (
          <MenuItem
            icon={<Camera className="text-brand-text" />}
            onClick={() => {
              setAttachAnchor(null);
              pickFiles(cameraInput.current, false);
            }}
          >
            Camera
          </MenuItem>
        )}
        <p className="px-3 pb-1.5 pt-1 text-xs text-ink-3">Any photo, video or file up to {formatBytes(LIMITS.fileBytes)}</p>
      </Popover>

      <Popover anchor={emojiAnchor} open={Boolean(emojiAnchor)} onClose={() => setEmojiAnchor(null)} placement="top-end" role="dialog" label="Emoji">
        <EmojiPicker onPick={insertEmoji} />
      </Popover>

      <input ref={mediaInput} type="file" accept="image/*,video/*" multiple className="hidden" />
      <input ref={docInput} type="file" multiple className="hidden" />
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" />
    </div>
  );
}
