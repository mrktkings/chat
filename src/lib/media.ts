import type { AttachmentKind } from '../types';
import { LIMITS } from './config';
import { fileExtension, formatBytes, uuid } from './utils';

/** A file the user picked, prepared and ready to upload. */
export interface PreparedFile {
  id: string;
  kind: AttachmentKind;
  name: string;
  blob: Blob;
  mime: string;
  ext: string;
  size: number;
  width?: number;
  height?: number;
  duration?: number;
  poster?: Blob | null;
  /** object URL used to preview locally before/while uploading */
  previewUrl?: string;
  posterUrl?: string;
}

const VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v', 'ogv', '3gp', 'mkv', 'avi'];
const AUDIO_EXT = ['mp3', 'wav', 'ogg', 'oga', 'm4a', 'aac', 'flac', 'opus', 'weba'];
const IMAGE_EXT = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'avif', 'bmp', 'heic', 'heif', 'svg'];

const MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  csv: 'text/csv',
  txt: 'text/plain',
  zip: 'application/zip',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
};

export function guessMime(file: File): string {
  if (file.type) return file.type;
  return MIME_BY_EXT[fileExtension(file.name)] ?? 'application/octet-stream';
}

export function classifyFile(file: File): AttachmentKind {
  const type = file.type;
  const ext = fileExtension(file.name);
  if (type.startsWith('image/') || (!type && IMAGE_EXT.includes(ext))) return 'image';
  if (type.startsWith('video/') || (!type && VIDEO_EXT.includes(ext))) return 'video';
  if (type.startsWith('audio/') || (!type && AUDIO_EXT.includes(ext))) return 'audio';
  return 'file';
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

function loadImageElement(src: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(src);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This image could not be read'));
    };
    img.src = url;
  });
}

async function decodeImage(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close?: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall back to <img> (e.g. older Safari) */
    }
  }
  const img = await loadImageElement(file);
  return { source: img, width: img.naturalWidth, height: img.naturalHeight };
}

/** Encode a canvas as WebP (keeps transparency), or JPEG where WebP encoding is unsupported. */
async function encodeCanvas(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const webp = await canvasToBlob(canvas, 'image/webp', quality);
  if (webp && webp.type === 'image/webp') return webp;
  // Safari: paint a white background so transparent PNGs don't turn black
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const jpeg = await canvasToBlob(canvas, 'image/jpeg', quality);
  if (!jpeg) throw new Error('Could not process this image');
  return jpeg;
}

const extForMime = (mime: string) => (mime === 'image/webp' ? 'webp' : mime === 'image/png' ? 'png' : mime === 'image/gif' ? 'gif' : 'jpg');

/** Resize + compress a photo for sharing (keeps GIF animations as they are). */
export async function prepareImage(file: File, maxDim = 2048, quality = 0.85): Promise<PreparedFile> {
  const mime = guessMime(file);
  const base = { id: uuid(), kind: 'image' as const, name: file.name || 'photo' };

  if (file.size > LIMITS.fileBytes) throw new Error(tooBig(file));
  if (mime === 'image/gif' || file.size > LIMITS.compressImageMaxBytes) {
    // animations (and huge photos) are shared exactly as they are; formats browsers can't
    // show (e.g. TIFF) end up as a normal file instead
    if (!['image/gif', 'image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(mime)) {
      throw new Error('This photo format cannot be previewed');
    }
    const img = await decodeImage(file).catch(() => null);
    img?.close?.();
    return {
      ...base,
      blob: file,
      mime,
      ext: extForMime(mime),
      size: file.size,
      width: img?.width,
      height: img?.height,
      previewUrl: URL.createObjectURL(file),
    };
  }

  const img = await decodeImage(file);
  try {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const simple = ['image/jpeg', 'image/png', 'image/webp'].includes(mime);
    if (scale === 1 && simple && file.size <= 350 * 1024) {
      return { ...base, blob: file, mime, ext: extForMime(mime), size: file.size, width: w, height: h, previewUrl: URL.createObjectURL(file) };
    }
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not process this image');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img.source, 0, 0, w, h);
    const blob = await encodeCanvas(canvas, quality);
    if (scale === 1 && simple && blob.size >= file.size) {
      return { ...base, blob: file, mime, ext: extForMime(mime), size: file.size, width: w, height: h, previewUrl: URL.createObjectURL(file) };
    }
    return {
      ...base,
      blob,
      mime: blob.type,
      ext: extForMime(blob.type),
      size: blob.size,
      width: w,
      height: h,
      previewUrl: URL.createObjectURL(blob),
    };
  } finally {
    img.close?.();
  }
}

/** Read video size/duration and grab a poster frame (best effort, never blocks for long). */
export function readVideo(file: Blob, timeoutMs = 3500): Promise<{ width: number; height: number; duration: number; poster: Blob | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    let done = false;

    const finish = (poster: Blob | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const result = {
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
        duration: Number.isFinite(video.duration) ? video.duration : 0,
        poster,
      };
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);

    video.onloadedmetadata = () => {
      const target = Number.isFinite(video.duration) && video.duration > 0 ? Math.min(0.6, video.duration / 3) : 0;
      try {
        video.currentTime = target;
      } catch {
        finish(null);
      }
    };
    video.onseeked = async () => {
      try {
        const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight, 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx || !video.videoWidth) return finish(null);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        finish(await canvasToBlob(canvas, 'image/jpeg', 0.72));
      } catch {
        finish(null);
      }
    };
    video.onerror = () => finish(null);
    video.src = url;
  });
}

export async function prepareVideo(file: File): Promise<PreparedFile> {
  if (file.size > LIMITS.fileBytes) throw new Error(tooBig(file));
  const mime = guessMime(file);
  const meta = await readVideo(file);
  return {
    id: uuid(),
    kind: 'video',
    name: file.name || 'video',
    blob: file,
    mime: mime.startsWith('video/') ? mime : 'video/mp4',
    ext: fileExtension(file.name) || 'mp4',
    size: file.size,
    width: meta.width || undefined,
    height: meta.height || undefined,
    duration: meta.duration || undefined,
    poster: meta.poster,
    previewUrl: URL.createObjectURL(file),
    posterUrl: meta.poster ? URL.createObjectURL(meta.poster) : undefined,
  };
}

/** "report.pdf is 120 MB — files can be up to 100 MB" */
export function tooBig(file: File): string {
  return `${file.name || 'This file'} is ${formatBytes(file.size)} — files can be up to ${formatBytes(LIMITS.fileBytes)}`;
}

export function prepareDocument(file: File): PreparedFile {
  if (file.size > LIMITS.fileBytes) throw new Error(tooBig(file));
  if (file.size === 0) throw new Error(`${file.name} is empty`);
  const kind = classifyFile(file);
  return {
    id: uuid(),
    kind: kind === 'audio' ? 'audio' : 'file',
    name: file.name || 'file',
    blob: file,
    mime: guessMime(file),
    ext: fileExtension(file.name) || 'bin',
    size: file.size,
  };
}

/**
 * Prepare a picked file for chat. `asDocument` keeps the original file untouched
 * (e.g. the "Document" picker), otherwise photos are compressed and videos get a poster.
 */
export async function prepareForChat(file: File, asDocument = false): Promise<PreparedFile> {
  const kind = classifyFile(file);
  if (!asDocument && kind === 'image' && !['image/svg+xml', 'image/heic', 'image/heif'].includes(guessMime(file))) {
    try {
      return await prepareImage(file);
    } catch (err) {
      if (err instanceof Error && /files can be up to/.test(err.message)) throw err;
      return prepareDocument(file); // could not decode (e.g. HEIC on desktop) -> send as file
    }
  }
  if (!asDocument && kind === 'video') return prepareVideo(file);
  return prepareDocument(file);
}

/** Square, center-cropped profile photo. */
export async function prepareAvatar(file: File, size = 512): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image');
  if (file.size > LIMITS.fileBytes) throw new Error(tooBig(file));
  const img = await decodeImage(file);
  try {
    const side = Math.min(img.width, img.height);
    const sx = (img.width - side) / 2;
    const sy = (img.height - side) / 2;
    const out = Math.min(size, side);
    const canvas = document.createElement('canvas');
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not process this image');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img.source, sx, sy, side, side, 0, 0, out, out);
    return await encodeCanvas(canvas, 0.86);
  } finally {
    img.close?.();
  }
}

export function revokePrepared(files: PreparedFile[]) {
  for (const f of files) {
    if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
    if (f.posterUrl) URL.revokeObjectURL(f.posterUrl);
  }
}

/**
 * Prepare several files a few at a time. `onReady` receives the results in the order
 * the files were picked; `onSettled` runs once per file (success or failure).
 */
export async function prepareInOrder(
  files: File[],
  prepare: (file: File) => Promise<PreparedFile>,
  handlers: { onReady: (batch: PreparedFile[]) => void; onError: (file: File, err: unknown) => void; onSettled?: () => void },
  concurrency = 3,
): Promise<void> {
  const results: Array<PreparedFile | null | undefined> = new Array(files.length);
  let flushed = 0;
  let next = 0;
  const flush = () => {
    const batch: PreparedFile[] = [];
    while (flushed < files.length && results[flushed] !== undefined) {
      const r = results[flushed++];
      if (r) batch.push(r);
    }
    if (batch.length) handlers.onReady(batch);
  };
  const worker = async () => {
    while (next < files.length) {
      const i = next++;
      try {
        results[i] = await prepare(files[i]);
      } catch (e) {
        results[i] = null;
        handlers.onError(files[i], e);
      }
      handlers.onSettled?.();
      flush();
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
}
