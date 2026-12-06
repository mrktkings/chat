import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react';
import {
  Download,
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Pause,
  Play,
  Presentation,
  type LucideIcon,
} from 'lucide-react';
import { downloadObject, openObject, useSignedUrl } from '../lib/storage';
import { cn, fileExtension, formatBytes, formatDuration, middleTruncate } from '../lib/utils';
import { toastError } from '../stores/toast';
import { openLightbox, type LightboxItem } from './Lightbox';
import { Spinner } from './ui';

type Bucket = 'fc-chat' | 'fc-feed';

export interface MediaLike {
  path: string;
  kind: 'image' | 'video';
  poster?: string | null;
  width?: number;
  height?: number;
  duration?: number;
  name?: string;
}

/* ------------------------------------------------------------------ */

export function SignedImage({
  bucket,
  path,
  alt = '',
  className,
  fit = 'cover',
}: {
  bucket: Bucket;
  path: string;
  alt?: string;
  className?: string;
  fit?: 'cover' | 'contain';
}) {
  const url = useSignedUrl(bucket, path);
  const [loaded, setLoaded] = useState(false);
  return (
    <span className={cn('relative block overflow-hidden bg-surface-3', className)}>
      {url && (
        <img
          src={url}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          className={cn(
            'size-full transition-opacity duration-200',
            fit === 'cover' ? 'object-cover' : 'object-contain',
            loaded ? 'opacity-100' : 'opacity-0',
          )}
        />
      )}
    </span>
  );
}

function VideoThumb({ bucket, item, className }: { bucket: Bucket; item: MediaLike; className?: string }) {
  const videoUrl = useSignedUrl(bucket, item.poster ? null : item.path);
  return (
    <span className={cn('relative block overflow-hidden bg-[#111111]', className)}>
      {item.poster ? (
        <SignedImage bucket={bucket} path={item.poster} className="size-full" />
      ) : videoUrl ? (
        <video src={`${videoUrl}#t=0.1`} preload="metadata" muted playsInline className="size-full object-cover" />
      ) : null}
      <span className="absolute inset-0 grid place-items-center">
        <span className="grid size-12 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm">
          <Play className="ml-0.5 size-6 fill-current" aria-hidden="true" />
        </span>
      </span>
      {item.duration ? (
        <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white tabular-nums">
          {formatDuration(item.duration)}
        </span>
      ) : null}
    </span>
  );
}

function InlineVideo({ bucket, item, className, style }: { bucket: Bucket; item: MediaLike; className?: string; style?: CSSProperties }) {
  const url = useSignedUrl(bucket, item.path);
  const poster = useSignedUrl(bucket, item.poster ?? null);
  return (
    <span className={cn('relative block overflow-hidden bg-[#111111]', className)} style={style}>
      {url ? (
        <video src={url} poster={poster ?? undefined} controls preload="metadata" playsInline className="size-full object-contain" />
      ) : (
        <span className="grid size-full place-items-center text-white/70">
          <Spinner />
        </span>
      )}
    </span>
  );
}

function ratioOf(item: MediaLike): number {
  if (item.width && item.height) return Math.min(1.8, Math.max(0.6, item.width / item.height));
  return item.kind === 'video' ? 16 / 9 : 4 / 3;
}

/**
 * Photos & videos laid out like a chat/social app:
 * 1 = natural ratio, 2 = side by side, 3 = one big + two, 4+ = 2x2 with "+N".
 */
export function MediaGrid({
  bucket,
  items,
  variant = 'chat',
  className,
  onDoubleTap,
}: {
  bucket: Bucket;
  items: MediaLike[];
  variant?: 'chat' | 'feed';
  className?: string;
  /** double-tap / double-click a photo (e.g. to like a post); a single tap still opens it */
  onDoubleTap?: () => void;
}) {
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (tapTimer.current) clearTimeout(tapTimer.current);
    },
    [],
  );
  if (items.length === 0) return null;
  const lightboxItems: LightboxItem[] = items.map((m) => ({ bucket, path: m.path, kind: m.kind, poster: m.poster, name: m.name }));
  const open = (i: number) => {
    if (!onDoubleTap) {
      openLightbox(lightboxItems, i);
      return;
    }
    // wait a moment: a second tap means "double-tap", not "open"
    if (tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
      onDoubleTap();
      return;
    }
    tapTimer.current = setTimeout(() => {
      tapTimer.current = null;
      openLightbox(lightboxItems, i);
    }, 260);
  };

  const tile = (m: MediaLike, i: number, extraClass = '', overlay?: number) => (
    <button
      key={m.path}
      type="button"
      onClick={() => open(i)}
      className={cn('relative block overflow-hidden focus-visible:outline-offset-[-2px]', extraClass)}
      aria-label={m.kind === 'video' ? 'Play video' : 'Open photo'}
    >
      {m.kind === 'video' ? (
        <VideoThumb bucket={bucket} item={m} className="size-full" />
      ) : (
        <SignedImage bucket={bucket} path={m.path} className="size-full" />
      )}
      {overlay ? <span className="absolute inset-0 grid place-items-center bg-black/50 text-2xl font-bold text-white">+{overlay}</span> : null}
    </button>
  );

  if (items.length === 1) {
    const m = items[0];
    const ratio = ratioOf(m);
    if (m.kind === 'video') {
      return (
        <InlineVideo
          bucket={bucket}
          item={m}
          className={cn(variant === 'chat' ? 'w-[min(300px,70vw)]' : 'w-full', className)}
          style={{ aspectRatio: String(ratio), maxHeight: variant === 'chat' ? 380 : 560 }}
        />
      );
    }
    return (
      <button
        type="button"
        onClick={() => open(0)}
        aria-label="Open photo"
        className={cn('block overflow-hidden', variant === 'chat' ? 'w-[min(300px,70vw)]' : 'w-full', className)}
        style={{ aspectRatio: String(ratio), maxHeight: variant === 'chat' ? 380 : 620 }}
      >
        <SignedImage bucket={bucket} path={m.path} className="size-full" />
      </button>
    );
  }

  const width = variant === 'chat' ? 'w-[min(300px,70vw)]' : 'w-full';
  if (items.length === 2) {
    return (
      <div className={cn('grid grid-cols-2 gap-0.5', width, className)} style={{ aspectRatio: variant === 'chat' ? '2 / 1' : '16 / 9' }}>
        {items.map((m, i) => tile(m, i, 'h-full'))}
      </div>
    );
  }
  if (items.length === 3) {
    return (
      <div className={cn('grid grid-cols-2 grid-rows-2 gap-0.5', width, className)} style={{ aspectRatio: variant === 'chat' ? '1 / 1' : '4 / 3' }}>
        {tile(items[0], 0, 'row-span-2 h-full')}
        {tile(items[1], 1, 'h-full')}
        {tile(items[2], 2, 'h-full')}
      </div>
    );
  }
  const extra = items.length - 4;
  return (
    <div className={cn('grid grid-cols-2 grid-rows-2 gap-0.5', width, className)} style={{ aspectRatio: '1 / 1' }}>
      {items.slice(0, 4).map((m, i) => tile(m, i, 'h-full', i === 3 && extra > 0 ? extra : undefined))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Voice notes / audio                                                  */
/* ------------------------------------------------------------------ */

let currentAudio: HTMLAudioElement | null = null;

export function AudioPlayer({ bucket, path, duration, mine }: { bucket: Bucket; path: string; duration?: number; mine?: boolean }) {
  const url = useSignedUrl(bucket, path);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [total, setTotal] = useState(duration ?? 0);

  useEffect(() => {
    return () => {
      const a = audioRef.current;
      if (a) {
        a.pause();
        if (currentAudio === a) currentAudio = null;
      }
    };
  }, []);

  const ensure = () => {
    if (audioRef.current || !url) return audioRef.current;
    const a = new Audio(url);
    a.preload = 'metadata';
    a.addEventListener('timeupdate', () => setTime(a.currentTime));
    a.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(a.duration) && a.duration > 0) setTotal(a.duration);
    });
    a.addEventListener('play', () => setPlaying(true));
    a.addEventListener('pause', () => setPlaying(false));
    a.addEventListener('ended', () => {
      setPlaying(false);
      setTime(0);
    });
    audioRef.current = a;
    return a;
  };

  const toggle = () => {
    const a = ensure();
    if (!a) return;
    if (a.paused) {
      if (currentAudio && currentAudio !== a) currentAudio.pause();
      currentAudio = a;
      a.play().catch(() => toastError('This audio cannot be played on this device'));
    } else {
      a.pause();
    }
  };

  const seek = (e: ReactMouseEvent<HTMLDivElement>) => {
    const a = ensure();
    if (!a || !total) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    a.currentTime = frac * total;
    setTime(a.currentTime);
  };

  const pct = total ? Math.min(100, (time / total) * 100) : 0;
  return (
    <div className="flex w-[min(260px,62vw)] items-center gap-3 py-1">
      <button
        type="button"
        onClick={toggle}
        disabled={!url}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-full transition-colors disabled:opacity-50',
          mine ? 'bg-on-brand/15 text-on-brand hover:bg-on-brand/25' : 'bg-brand text-on-brand hover:bg-brand-strong',
        )}
      >
        {playing ? <Pause className="size-5 fill-current" aria-hidden="true" /> : <Play className="ml-0.5 size-5 fill-current" aria-hidden="true" />}
      </button>
      <div className="min-w-0 flex-1">
        <div
          role="slider"
          aria-label="Playback position"
          aria-valuemin={0}
          aria-valuemax={Math.round(total)}
          aria-valuenow={Math.round(time)}
          tabIndex={-1}
          onClick={seek}
          className={cn('relative h-1.5 cursor-pointer rounded-full', mine ? 'bg-on-brand/25' : 'bg-surface-3')}
        >
          <span className={cn('absolute inset-y-0 left-0 rounded-full', mine ? 'bg-on-brand' : 'bg-brand-text')} style={{ width: `${pct}%` }} />
        </div>
        <p className={cn('mt-1.5 text-xs tabular-nums', mine ? 'text-on-brand/65' : 'text-ink-3')}>{formatDuration(playing || time ? time : total)}</p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Documents                                                            */
/* ------------------------------------------------------------------ */

export function fileIconFor(name: string, mime = ''): LucideIcon {
  const ext = fileExtension(name);
  if (mime.startsWith('image/')) return FileImage;
  if (mime.startsWith('video/')) return FileVideo;
  if (mime.startsWith('audio/')) return FileAudio;
  if (['xls', 'xlsx', 'csv', 'ods', 'numbers'].includes(ext)) return FileSpreadsheet;
  if (['ppt', 'pptx', 'key', 'odp'].includes(ext)) return Presentation;
  if (['zip', 'rar', '7z', 'tar', 'gz', 'tgz'].includes(ext)) return FileArchive;
  if (['js', 'ts', 'tsx', 'jsx', 'json', 'html', 'css', 'py', 'java', 'go', 'rb', 'php', 'sql', 'xml', 'yml', 'yaml', 'sh'].includes(ext))
    return FileCode;
  if (['pdf', 'doc', 'docx', 'txt', 'rtf', 'odt', 'md', 'pages'].includes(ext)) return FileText;
  return FileIcon;
}

const PREVIEWABLE = /^(image\/|video\/|audio\/|text\/plain|application\/pdf)/;

export function FileCard({
  bucket,
  path,
  name,
  size,
  mime,
  mine,
  className,
}: {
  bucket: Bucket;
  path: string;
  name: string;
  size: number;
  mime: string;
  mine?: boolean;
  className?: string;
}) {
  const Icon = fileIconFor(name, mime);
  const ext = fileExtension(name).toUpperCase();
  const canPreview = PREVIEWABLE.test(mime);

  const open = async () => {
    try {
      if (canPreview) await openObject(bucket, path);
      else await downloadObject(bucket, path, name);
    } catch (e) {
      toastError(e, 'Could not open the file');
    }
  };
  const download = async (e: ReactMouseEvent) => {
    e.stopPropagation();
    try {
      await downloadObject(bucket, path, name);
    } catch (err) {
      toastError(err, 'Could not download the file');
    }
  };

  return (
    <div className={cn('flex w-[min(300px,70vw)] items-center gap-3 rounded-xl p-2.5', mine ? 'bg-on-brand/10' : 'bg-surface-2', className)}>
      <button type="button" onClick={open} className="flex min-w-0 flex-1 items-center gap-3 text-left" title={name}>
        <span
          className={cn('grid size-11 shrink-0 place-items-center rounded-xl', mine ? 'bg-on-brand/15 text-on-brand' : 'bg-brand-soft text-brand-text')}
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-sm font-semibold', mine ? 'text-on-brand' : 'text-ink')}>{middleTruncate(name, 34)}</span>
          <span className={cn('block text-xs', mine ? 'text-on-brand/65' : 'text-ink-3')}>
            {formatBytes(size)}
            {ext ? ` · ${ext}` : ''}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={download}
        aria-label={`Download ${name}`}
        title="Download"
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-full transition-colors',
          mine ? 'text-on-brand hover:bg-on-brand/15' : 'text-ink-2 hover:bg-surface-3',
        )}
      >
        <Download className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
