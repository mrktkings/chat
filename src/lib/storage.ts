import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { BUCKETS, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

type Bucket = (typeof BUCKETS)[keyof typeof BUCKETS];

/* ------------------------------------------------------------------ */
/* Uploads with progress. Small files go in one request; big ones      */
/* (up to 100 MB) use resumable uploads in 6 MB pieces, so a network   */
/* hiccup only repeats one piece instead of the whole file.            */
/* ------------------------------------------------------------------ */

/** Supabase needs exactly 6 MB pieces for resumable uploads. */
const CHUNK = 6 * 1024 * 1024;

class UploadError extends Error {
  /** true when trying again cannot help (too large, not allowed, …) */
  fatal: boolean;
  constructor(message: string, fatal: boolean) {
    super(message);
    this.fatal = fatal;
  }
}

async function accessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new UploadError('You are signed out — please sign in again', true);
  return token;
}

function request(
  method: string,
  url: string,
  headers: Record<string, string>,
  body: Blob | null,
  onProgress?: (loaded: number) => void,
  signal?: AbortSignal,
): Promise<XMLHttpRequest> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new UploadError('Upload cancelled', true));
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    if (onProgress) xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => resolve(xhr);
    xhr.onerror = () => reject(new UploadError('Network problem while uploading — please retry', false));
    xhr.onabort = () => reject(new UploadError('Upload cancelled', true));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

function alreadyThere(xhr: XMLHttpRequest): boolean {
  // 409 = the file was uploaded on an earlier attempt (e.g. retrying a failed message)
  return xhr.status === 409 || /already exists|Duplicate/i.test(xhr.responseText || '');
}

function failure(xhr: XMLHttpRequest): UploadError {
  let msg = `Upload failed (${xhr.status})`;
  try {
    const body = JSON.parse(xhr.responseText);
    msg = body.message || body.error || msg;
  } catch {
    if (xhr.responseText && xhr.responseText.length < 200) msg = xhr.responseText;
  }
  if (xhr.status === 413 || /maximum allowed size|too large|exceeds/i.test(msg)) msg = 'This file is too large to upload';
  else if (/mime type .* is not supported/i.test(msg)) msg = 'This file type is not allowed here';
  else if (xhr.status === 403 || /row-level security|unauthorized/i.test(msg)) msg = "You can't send files in this chat";
  const retryable = xhr.status === 0 || xhr.status === 408 || xhr.status === 429 || xhr.status >= 500;
  return new UploadError(msg, !retryable);
}

async function uploadSimple(
  bucket: Bucket,
  path: string,
  blob: Blob,
  contentType: string,
  onProgress?: (loaded: number) => void,
  signal?: AbortSignal,
) {
  const xhr = await request(
    'POST',
    `${SUPABASE_URL}/storage/v1/object/${bucket}/${path}`,
    {
      authorization: `Bearer ${await accessToken()}`,
      apikey: SUPABASE_ANON_KEY,
      'content-type': contentType || 'application/octet-stream',
      'cache-control': 'max-age=31536000',
      'x-upsert': 'false',
    },
    blob,
    onProgress,
    signal,
  );
  if ((xhr.status >= 200 && xhr.status < 300) || alreadyThere(xhr)) return;
  throw failure(xhr);
}

function base64(text: string): string {
  let bin = '';
  new TextEncoder().encode(text).forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Resumable (TUS) upload. Returns false if the server does not offer it. */
async function uploadResumable(
  bucket: Bucket,
  path: string,
  blob: Blob,
  contentType: string,
  onProgress?: (loaded: number) => void,
  signal?: AbortSignal,
): Promise<boolean> {
  const headers = async () => ({ authorization: `Bearer ${await accessToken()}`, apikey: SUPABASE_ANON_KEY, 'tus-resumable': '1.0.0' });
  const meta = [
    ['bucketName', bucket],
    ['objectName', path],
    ['contentType', contentType || 'application/octet-stream'],
    ['cacheControl', '31536000'],
  ]
    .map(([k, v]) => `${k} ${base64(v)}`)
    .join(',');

  const created = await request(
    'POST',
    `${SUPABASE_URL}/storage/v1/upload/resumable`,
    { ...(await headers()), 'upload-length': String(blob.size), 'upload-metadata': meta, 'x-upsert': 'false' },
    null,
    undefined,
    signal,
  );
  if (created.status === 404 || created.status === 405) return false;
  if (alreadyThere(created)) return true;
  if (created.status !== 201) throw failure(created);
  const location = created.getResponseHeader('location');
  if (!location) return false;
  const url = new URL(location, SUPABASE_URL).toString();

  const serverOffset = async (): Promise<number | null> => {
    const head = await request('HEAD', url, await headers(), null, undefined, signal);
    const v = head.getResponseHeader('upload-offset');
    return head.status < 300 && v !== null ? Number(v) : null;
  };

  let offset = 0;
  let failures = 0;
  while (offset < blob.size) {
    const piece = blob.slice(offset, offset + CHUNK);
    try {
      const res = await request(
        'PATCH',
        url,
        { ...(await headers()), 'upload-offset': String(offset), 'content-type': 'application/offset+octet-stream' },
        piece,
        (n) => onProgress?.(offset + n),
        signal,
      );
      if (res.status === 204 || res.status === 200) {
        const next = Number(res.getResponseHeader('upload-offset'));
        offset = Number.isFinite(next) && next > offset ? next : offset + piece.size;
        failures = 0;
        continue;
      }
      if (res.status === 409) {
        // the server has a different position (an earlier piece did arrive) — continue from there
        offset = (await serverOffset()) ?? offset;
        continue;
      }
      throw failure(res);
    } catch (e) {
      if (signal?.aborted || (e instanceof UploadError && e.fatal)) throw e;
      failures += 1;
      if (failures > 4) throw new UploadError('Network problem while uploading — please retry', false);
      await wait(1000 * 2 ** (failures - 1)); // 1s, 2s, 4s, 8s
      offset = (await serverOffset().catch(() => null)) ?? offset;
    }
  }
  return true;
}

export async function uploadObject(
  bucket: Bucket,
  path: string,
  blob: Blob,
  contentType: string,
  onProgress?: (loaded: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  const done = blob.size > CHUNK && (await uploadResumable(bucket, path, blob, contentType, onProgress, signal));
  if (!done) await uploadSimple(bucket, path, blob, contentType, onProgress, signal);
  onProgress?.(blob.size);
}

/** Copy a file inside a bucket (used when forwarding attachments to another chat). */
export async function copyObject(bucket: Bucket, from: string, to: string): Promise<void> {
  const { error } = await supabase.storage.from(bucket).copy(from, to);
  if (error && !/already exists|Duplicate/i.test(error.message)) throw error;
  const local = localPreviews.get(from);
  if (local) localPreviews.set(to, local);
}

export interface UploadJob {
  bucket: Bucket;
  path: string;
  blob: Blob;
  contentType: string;
}

/** Upload several files (3 at a time) and report combined progress 0..1 */
export async function uploadMany(jobs: UploadJob[], onProgress?: (fraction: number) => void, signal?: AbortSignal): Promise<void> {
  const total = jobs.reduce((s, j) => s + j.blob.size, 0) || 1;
  const loaded = new Array(jobs.length).fill(0);
  const report = () => onProgress?.(Math.min(1, loaded.reduce((a, b) => a + b, 0) / total));
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      const j = jobs[i];
      await uploadObject(
        j.bucket,
        j.path,
        j.blob,
        j.contentType,
        (n) => {
          loaded[i] = n;
          report();
        },
        signal,
      );
    }
  };
  await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, worker));
  onProgress?.(1);
}

export async function removeObjects(bucket: Bucket, paths: string[]) {
  const list = paths.filter(Boolean);
  if (list.length === 0) return;
  try {
    await supabase.storage.from(bucket).remove(list);
  } catch {
    /* best effort */
  }
}

/* ------------------------------------------------------------------ */
/* Public avatar URLs                                                  */
/* ------------------------------------------------------------------ */

export function avatarUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKETS.avatars}/${path}`;
}

/* ------------------------------------------------------------------ */
/* Signed URLs for private files, batched + cached                     */
/* ------------------------------------------------------------------ */

// Files are uploaded with a 1-year cache header, so the browser keeps them as long as the
// link stays the same. Links therefore last a day and are saved on this device: reopening
// the app reuses them and photos come straight from the browser cache instead of downloading again.
const TTL_SECONDS = 60 * 60 * 24;
const URLS_KEY = 'sayhlo-urls:v1';
const KEEP_MS = 30 * 60_000; // don't reuse a saved link with less than this left
const cache = new Map<string, { url: string; expires: number }>();

function restoreUrls() {
  try {
    const raw = localStorage.getItem(URLS_KEY);
    if (!raw) return;
    const now = Date.now();
    for (const [key, url, expires] of JSON.parse(raw) as Array<[string, string, number]>) {
      if (typeof url === 'string' && expires - now > KEEP_MS) cache.set(key, { url, expires });
    }
  } catch {
    /* storage blocked or corrupt: start empty */
  }
}
restoreUrls();

let saveUrlsTimer: ReturnType<typeof setTimeout> | null = null;
function saveUrlsSoon() {
  if (saveUrlsTimer) return;
  saveUrlsTimer = setTimeout(() => {
    saveUrlsTimer = null;
    try {
      const now = Date.now();
      const rows = [...cache.entries()]
        .filter(([, v]) => v.expires - now > KEEP_MS)
        .slice(-2000)
        .map(([k, v]) => [k, v.url, v.expires]);
      localStorage.setItem(URLS_KEY, JSON.stringify(rows));
    } catch {
      /* full or blocked: the in-memory cache still works */
    }
  }, 1500);
}
const waiting = new Map<string, Array<(url: string | null) => void>>();
let queue = new Map<Bucket, Set<string>>();
let timer: ReturnType<typeof setTimeout> | null = null;
const localPreviews = new Map<string, string>();

/** Show the local copy of a file we just uploaded (no flicker, no extra download). */
export function setLocalPreview(path: string, objectUrl: string) {
  localPreviews.set(path, objectUrl);
}

export function getLocalPreview(path: string): string | undefined {
  return localPreviews.get(path);
}

export function peekSignedUrl(bucket: Bucket, path: string): string | null {
  const local = localPreviews.get(path);
  if (local) return local;
  const hit = cache.get(`${bucket}/${path}`);
  return hit && hit.expires - Date.now() > 5 * 60_000 ? hit.url : null;
}

export function getSignedUrl(bucket: Bucket, path: string): Promise<string | null> {
  const ready = peekSignedUrl(bucket, path);
  if (ready) return Promise.resolve(ready);
  const key = `${bucket}/${path}`;
  return new Promise((resolve) => {
    const list = waiting.get(key);
    if (list) {
      list.push(resolve);
      return;
    }
    waiting.set(key, [resolve]);
    if (!queue.has(bucket)) queue.set(bucket, new Set());
    queue.get(bucket)!.add(path);
    if (!timer) timer = setTimeout(flush, 16);
  });
}

async function flush() {
  timer = null;
  const batch = queue;
  queue = new Map();
  for (const [bucket, set] of batch) {
    const paths = [...set];
    for (let i = 0; i < paths.length; i += 100) {
      const chunk = paths.slice(i, i + 100);
      const urls = new Map<string, string | null>();
      try {
        const { data, error } = await supabase.storage.from(bucket).createSignedUrls(chunk, TTL_SECONDS);
        if (!error && data) {
          for (const item of data) {
            if (item.path) urls.set(item.path, item.signedUrl || null);
          }
        }
      } catch {
        /* network error -> resolve null below */
      }
      for (const p of chunk) {
        const key = `${bucket}/${p}`;
        const url = urls.get(p) ?? null;
        if (url) cache.set(key, { url, expires: Date.now() + TTL_SECONDS * 1000 });
        const list = waiting.get(key) ?? [];
        waiting.delete(key);
        list.forEach((r) => r(url));
      }
    }
  }
  saveUrlsSoon();
}

/** React hook: signed URL for a private file (null while loading / if not allowed). */
export function useSignedUrl(bucket: Bucket, path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (path ? peekSignedUrl(bucket, path) : null));
  useEffect(() => {
    if (!path) {
      setUrl(null);
      return;
    }
    const ready = peekSignedUrl(bucket, path);
    if (ready) {
      setUrl(ready);
      return;
    }
    let alive = true;
    getSignedUrl(bucket, path).then((u) => {
      if (alive) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [bucket, path]);
  return url;
}

/** Download a private file with its original name. */
export async function downloadObject(bucket: Bucket, path: string, filename: string) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 120, { download: filename || true });
  if (error || !data?.signedUrl) throw error ?? new Error('Could not download this file');
  const a = document.createElement('a');
  a.href = data.signedUrl;
  a.rel = 'noopener';
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Open a private file in a new tab (PDFs, images, text…) */
export async function openObject(bucket: Bucket, path: string) {
  // open the tab synchronously (inside the click) so popup blockers allow it
  const win = window.open('about:blank', '_blank');
  if (win) win.opener = null;
  const url = await getSignedUrl(bucket, path);
  if (!url) {
    win?.close();
    throw new Error('Could not open this file');
  }
  if (win) win.location.href = url;
  else window.open(url, '_blank', 'noopener');
}

export function clearStorageCaches() {
  cache.clear();
  localPreviews.clear();
  if (saveUrlsTimer) clearTimeout(saveUrlsTimer);
  saveUrlsTimer = null;
  try {
    localStorage.removeItem(URLS_KEY);
  } catch {
    /* ignore */
  }
}
