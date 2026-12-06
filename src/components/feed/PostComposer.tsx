import { useEffect, useRef, useState, type DragEvent } from 'react';
import { ArrowLeft, Globe, ImagePlus, Loader2, Lock, Play, Users, X, type LucideIcon } from 'lucide-react';
import { LIMITS } from '../../lib/config';
import { classifyFile, prepareForChat, prepareInOrder, revokePrepared, type PreparedFile } from '../../lib/media';
import { cn, firstName, formatDuration, plural } from '../../lib/utils';
import { useAuth } from '../../stores/auth';
import { createPost, updatePost } from '../../stores/feed';
import { useTeam } from '../../stores/team';
import { toast, toastError } from '../../stores/toast';
import type { Post, Visibility } from '../../types';
import { Avatar } from '../Avatar';
import { PeoplePicker, SelectedChips } from '../PeoplePicker';
import { Button, IconButton, Segmented } from '../ui';
import { Modal } from '../ui/Modal';

export const VISIBILITY: Record<Visibility, { label: string; icon: LucideIcon; hint: string }> = {
  everyone: { label: 'Everyone', icon: Globe, hint: 'Everyone in your team can see this post' },
  selected: { label: 'Selected', icon: Users, hint: 'Only the colleagues you choose can see this post' },
  private: { label: 'Only me', icon: Lock, hint: 'Only you can see this post' },
};

const LAST_VISIBILITY_KEY = 'fc-last-visibility';
const LAST_AUDIENCE_KEY = 'fc-last-audience';

function lastVisibility(): Visibility {
  const v = localStorage.getItem(LAST_VISIBILITY_KEY);
  return v === 'selected' || v === 'private' ? v : 'everyone';
}

/** The people the previous "Selected" post went to, minus anyone no longer active. */
function lastAudience(myId: string | undefined): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(LAST_AUDIENCE_KEY) ?? '[]');
    if (!Array.isArray(ids)) return [];
    const profiles = useTeam.getState().profiles;
    return ids.filter((id): id is string => typeof id === 'string' && id !== myId && Boolean(profiles[id]?.active));
  } catch {
    return [];
  }
}

function rememberAudience(visibility: Visibility, audience: string[]) {
  try {
    localStorage.setItem(LAST_VISIBILITY_KEY, visibility);
    if (visibility === 'selected') localStorage.setItem(LAST_AUDIENCE_KEY, JSON.stringify(audience));
  } catch {
    /* storage full or blocked: not worth failing a post over */
  }
}

/** Photos/videos only: compress photos, read video size + poster. */
async function prepareFeedFile(file: File): Promise<PreparedFile> {
  const p = await prepareForChat(file, false);
  if (p.kind !== 'image' && p.kind !== 'video') {
    revokePrepared([p]);
    throw new Error(`${file.name} is not a supported photo or video format`);
  }
  return p;
}

export function PostComposer({
  open,
  onClose,
  editing,
  initialFiles,
}: {
  open: boolean;
  onClose: () => void;
  editing?: Post | null;
  /** files picked before the dialog opened (quick "Photo/video" button) */
  initialFiles?: File[] | null;
}) {
  const me = useAuth((s) => s.profile);
  const [step, setStep] = useState<'write' | 'audience'>('write');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<PreparedFile[]>([]);
  const [preparing, setPreparing] = useState(0);
  const [visibility, setVisibility] = useState<Visibility>('everyone');
  const [audience, setAudience] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef(files);
  filesRef.current = files;
  const preparingRef = useRef(0);
  const sessionRef = useRef(0);

  const addFiles = async (list: File[]) => {
    if (list.length === 0) return;
    const media = list.filter((f) => {
      const k = classifyFile(f);
      return k === 'image' || k === 'video';
    });
    if (media.length < list.length) toast('Only photos and videos can be added to a post');
    const room = LIMITS.mediaPerPost - filesRef.current.length - preparingRef.current;
    if (room <= 0) {
      if (media.length) toast(`A post can have up to ${LIMITS.mediaPerPost} photos or videos`);
      return;
    }
    const take = media.slice(0, room);
    if (media.length > room) toast(`Only ${plural(room, 'more item')} fit in this post`);
    const session = sessionRef.current;
    preparingRef.current += take.length;
    setPreparing(preparingRef.current);
    await prepareInOrder(take, prepareFeedFile, {
      onReady: (batch) => {
        if (sessionRef.current === session) setFiles((cur) => [...cur, ...batch]);
        else revokePrepared(batch);
      },
      onError: (f, e) => toastError(e, `Could not add ${f.name}`),
      onSettled: () => {
        if (sessionRef.current !== session) return;
        preparingRef.current -= 1;
        setPreparing(preparingRef.current);
      },
    });
  };

  // reset every time the dialog opens
  useEffect(() => {
    if (!open) return;
    sessionRef.current += 1;
    preparingRef.current = 0;
    setStep('write');
    setBusy(false);
    setProgress(null);
    setPreparing(0);
    setDragging(false);
    setFiles([]);
    if (editing) {
      setBody(editing.body ?? '');
      setVisibility(editing.visibility);
      setAudience(editing.audience);
    } else {
      setBody('');
      const v = lastVisibility();
      const people = v === 'selected' ? lastAudience(me?.id) : [];
      // a remembered "Selected" with nobody left to share with falls back to Everyone
      setVisibility(v === 'selected' && people.length === 0 ? 'everyone' : v);
      setAudience(people);
      if (initialFiles?.length) void addFiles(initialFiles);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // release previews of files that were never posted
  useEffect(() => {
    if (open) return;
    sessionRef.current += 1; // late results from a closed dialog are dropped
    revokePrepared(filesRef.current);
    filesRef.current = [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const removeFile = (id: string) => {
    const gone = files.filter((f) => f.id === id);
    revokePrepared(gone);
    setFiles((cur) => cur.filter((f) => f.id !== id));
  };

  const hasContent = body.trim().length > 0 || files.length > 0 || Boolean(editing?.media.length);
  const audienceMissing = visibility === 'selected' && audience.length === 0;
  const canPost = hasContent && preparing === 0 && !audienceMissing && !busy;

  const submit = async () => {
    if (audienceMissing) {
      setStep('audience');
      return;
    }
    if (!canPost) return;
    setBusy(true);
    try {
      if (editing) {
        await updatePost(editing, body.trim(), visibility, audience);
        toast('Post updated', 'success');
      } else {
        setProgress(files.length ? 0 : null);
        await createPost({ body: body.trim(), files, visibility, audience }, (p) => setProgress(p));
        rememberAudience(visibility, audience);
        // the previews now belong to the posted media
        filesRef.current = [];
        setFiles([]);
        toast(visibility === 'private' ? 'Saved — only you can see it' : 'Posted', 'success');
      }
      onClose();
    } catch (e) {
      toastError(e, editing ? 'Could not update the post' : 'Could not publish the post');
      setBusy(false);
      setProgress(null);
    }
  };

  const onDrop = (e: DragEvent) => {
    if (editing || !Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
    e.preventDefault();
    setDragging(false);
    void addFiles(Array.from(e.dataTransfer.files ?? []));
  };

  const vis = VISIBILITY[visibility];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      dismissible={!busy}
      title={
        step === 'audience' ? (
          <span className="flex items-center gap-2">
            <IconButton label="Back" size="sm" className="-ml-2" onClick={() => setStep('write')}>
              <ArrowLeft />
            </IconButton>
            Share with…
          </span>
        ) : editing ? (
          'Edit post'
        ) : (
          'Create post'
        )
      }
      footer={
        step === 'audience' ? (
          <Button onClick={() => setStep('write')} disabled={audience.length === 0}>
            Done{audience.length ? ` (${audience.length})` : ''}
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void submit()} disabled={!canPost && !audienceMissing} loading={busy}>
              {editing ? 'Save' : visibility === 'private' ? 'Save privately' : 'Post'}
            </Button>
          </>
        )
      }
    >
      {step === 'audience' ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-ink-2">Only these colleagues (and you) will see the post.</p>
          <SelectedChips ids={audience} onRemove={(id) => setAudience((a) => a.filter((x) => x !== id))} />
          <PeoplePicker
            mode="multi"
            selected={audience}
            onPick={(id) => setAudience((a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]))}
            autoFocus
          />
        </div>
      ) : (
        <div
          className="relative flex flex-col gap-4"
          onDragOver={(e) => {
            if (editing || !Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={onDrop}
        >
          <div className="flex items-center gap-3">
            <Avatar profile={me} size={44} />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-ink">{me?.full_name}</p>
              <p className="flex items-center gap-1 text-[13px] text-ink-3">
                <vis.icon className="size-3.5" aria-hidden="true" />
                {visibility === 'selected' ? (audience.length ? plural(audience.length, 'person', 'people') : 'Choose colleagues') : vis.label}
              </p>
            </div>
          </div>

          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={`What's new, ${firstName(me?.full_name) || 'there'}?`}
            aria-label="Post text"
            maxLength={5000}
            rows={4}
            data-autofocus
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit();
            }}
            className="min-h-28 w-full resize-y bg-transparent text-[17px] leading-relaxed text-ink placeholder:text-ink-3 outline-none"
          />
          {body.length > 4500 && <p className="-mt-3 text-right text-xs text-ink-3">{5000 - body.length} characters left</p>}

          {editing && editing.media.length > 0 && (
            <p className="rounded-xl bg-surface-2 px-3 py-2 text-[13px] text-ink-2">
              This post has {plural(editing.media.length, 'photo or video', 'photos or videos')}. Media can't be changed after posting — you can edit
              the text and who can see it.
            </p>
          )}

          {!editing && (files.length > 0 || preparing > 0) && (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-label="Photos and videos">
              {files.map((f) => (
                <li key={f.id} className="relative aspect-square overflow-hidden rounded-xl bg-surface-3">
                  {f.kind === 'image' && f.previewUrl ? (
                    <img src={f.previewUrl} alt={f.name} className="size-full object-cover" />
                  ) : f.posterUrl ? (
                    <img src={f.posterUrl} alt={f.name} className="size-full object-cover" />
                  ) : (
                    <span className="grid size-full place-items-center bg-[#111111] text-white/80">
                      <Play className="size-7" aria-hidden="true" />
                    </span>
                  )}
                  {f.kind === 'video' && (
                    <span className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white">
                      <Play className="size-3 fill-white" aria-hidden="true" />
                      {f.duration ? formatDuration(f.duration) : 'Video'}
                    </span>
                  )}
                  {!busy && (
                    <button
                      type="button"
                      onClick={() => removeFile(f.id)}
                      aria-label={`Remove ${f.name}`}
                      className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
              {Array.from({ length: preparing }).map((_, i) => (
                <li key={`prep-${i}`} className="grid aspect-square place-items-center rounded-xl bg-surface-2 text-ink-3">
                  <Loader2 className="size-6 animate-spin" aria-label="Preparing" />
                </li>
              ))}
            </ul>
          )}

          {!editing && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2">
              <span className="text-sm font-medium text-ink-2">Add to your post</span>
              <Button
                variant="soft"
                size="sm"
                onClick={() => fileRef.current?.click()}
                disabled={busy || files.length + preparing >= LIMITS.mediaPerPost}
              >
                <ImagePlus className="size-4 text-emerald-500" aria-hidden="true" /> Photo / video
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  void addFiles(picked);
                }}
              />
            </div>
          )}

          <div>
            <p className="mb-2 text-sm font-medium text-ink">Who can see this?</p>
            <Segmented<Visibility>
              label="Who can see this post"
              value={visibility}
              onChange={(v) => {
                setVisibility(v);
                if (v === 'selected' && audience.length === 0) setStep('audience');
              }}
              options={(Object.keys(VISIBILITY) as Visibility[]).map((v) => {
                const Icon = VISIBILITY[v].icon;
                return { value: v, label: VISIBILITY[v].label, icon: <Icon aria-hidden="true" /> };
              })}
            />
            <p className="mt-2 text-[13px] text-ink-3">{vis.hint}</p>
            {visibility === 'selected' && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <SelectedChips ids={audience} onRemove={(id) => setAudience((a) => a.filter((x) => x !== id))} />
                <Button variant="ghost" size="sm" onClick={() => setStep('audience')}>
                  <Users className="size-4" aria-hidden="true" /> {audience.length ? 'Edit colleagues' : 'Choose colleagues'}
                </Button>
              </div>
            )}
          </div>

          {progress !== null && (
            <div aria-live="polite">
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                <div className="h-full rounded-full bg-brand transition-[width] duration-200" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
              <p className="mt-1.5 text-xs text-ink-3">Uploading… {Math.round(progress * 100)}%</p>
            </div>
          )}

          {dragging && (
            <div className="pointer-events-none absolute -inset-2 z-10 grid place-items-center rounded-xl border-2 border-dashed border-brand bg-surface/95">
              <p className="flex items-center gap-2 text-base font-bold text-ink">
                <ImagePlus className="size-5 text-brand-text" aria-hidden="true" /> Drop photos or videos
              </p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function VisibilityTag({ post, mine, className }: { post: Post; mine: boolean; className?: string }) {
  const v = VISIBILITY[post.visibility];
  const label =
    post.visibility === 'selected'
      ? mine
        ? `Shared with ${plural(post.audience.length, 'person', 'people')}`
        : 'Shared with you'
      : post.visibility === 'private'
        ? 'Only you'
        : 'Everyone';
  return (
    <span className={cn('inline-flex items-center gap-1', className)} title={label}>
      <v.icon className="size-3.5" aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </span>
  );
}
