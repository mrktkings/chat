import { create } from 'zustand';
import { beforeSignOut, myId, useAuth } from '../stores/auth';
import { dismissBanner, showBanner } from '../stores/banner';
import { supabase } from './supabase';
import { APP_NAME, PUSH_FUNCTION, VAPID_PUBLIC_KEY } from './config';
import { appIsVisible } from './utils';

/* ------------------------------------------------------------------ */
/* How notifications work                                               */
/*                                                                      */
/*  * The app is in front: a soft sound and a banner inside the app     */
/*    (for chats other than the open one).                              */
/*  * The app is open but in the background: a desktop notification,   */
/*    a flashing tab title and an unread dot on the tab icon.           */
/*  * The app is closed: the fc-push Edge Function sends a Web Push     */
/*    message and the service worker (public/sw.js) shows it.           */
/*                                                                      */
/*  Muted chats and "Do not disturb" stay silent everywhere.            */
/* ------------------------------------------------------------------ */

const DESKTOP_KEY = 'fc-pref-desktop';
const SOUND_KEY = 'fc-pref-sound';
const PREVIEW_KEY = 'fc-pref-preview';
const BANNERS_KEY = 'fc-pref-banners';
const PROMPT_KEY = 'fc-notify-prompt';
const ENDPOINT_KEY = 'fc-push-endpoint';

export type Permission = NotificationPermission | 'unsupported';
/**
 * unsupported: this browser can't receive pushes; unconfigured: push isn't set up for this app;
 * off: notifications are off; pending: being set up; on: alerts arrive even when the app is closed;
 * error: the browser refused (e.g. Brave with Google push services turned off).
 */
export type PushStatus = 'unsupported' | 'unconfigured' | 'off' | 'pending' | 'on' | 'error';

interface NotifyState {
  permission: Permission;
  /** the "Desktop notifications" setting (it only works once the browser allows it) */
  wanted: boolean;
  preview: boolean;
  sound: boolean;
  banners: boolean;
  promptDismissed: boolean;
  push: PushStatus;
}

function readPref(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === 'on';
  } catch {
    return fallback;
  }
}

function savePref(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    /* private mode */
  }
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function pushSupported(): boolean {
  return notificationsSupported() && 'serviceWorker' in navigator && 'PushManager' in window;
}

function currentPermission(): Permission {
  return notificationsSupported() ? Notification.permission : 'unsupported';
}

function idlePushStatus(): PushStatus {
  if (!pushSupported()) return 'unsupported';
  return VAPID_PUBLIC_KEY ? 'off' : 'unconfigured';
}

export const useNotify = create<NotifyState>(() => ({
  permission: currentPermission(),
  wanted: readPref(DESKTOP_KEY, true),
  preview: readPref(PREVIEW_KEY, true),
  sound: readPref(SOUND_KEY, true),
  banners: readPref(BANNERS_KEY, true),
  promptDismissed: readPref(PROMPT_KEY, false),
  push: idlePushStatus(),
}));

const setState = useNotify.setState;

/** Desktop notifications are switched on and allowed by the browser. */
export function desktopOn(s: Pick<NotifyState, 'permission' | 'wanted'> = useNotify.getState()): boolean {
  return s.permission === 'granted' && s.wanted;
}

/** "Do not disturb" silences sounds and pop-ups */
function doNotDisturb(): boolean {
  return useAuth.getState().profile?.presence === 'dnd';
}

function refreshPermission() {
  const permission = currentPermission();
  if (permission === useNotify.getState().permission) return;
  setState({ permission });
  void syncPush();
}

/* ------------------------------------------------------------------ */
/* Settings                                                             */
/* ------------------------------------------------------------------ */

/** Asks the browser for permission (call from a click). True when notifications are now on. */
export async function enableDesktop(): Promise<boolean> {
  if (!notificationsSupported()) return false;
  savePref(DESKTOP_KEY, true);
  let permission = Notification.permission;
  if (permission === 'default') {
    try {
      permission = await Notification.requestPermission();
    } catch {
      permission = Notification.permission;
    }
  }
  setState({ permission, wanted: true });
  if (permission !== 'granted') return false;
  void syncPush();
  void showSystemNotification({
    kind: 'notice',
    tag: 'fc-welcome',
    title: 'Notifications are on',
    body: `You'll get an alert here when someone messages you on ${APP_NAME}.`,
    url: '/chats',
  });
  return true;
}

export function disableDesktop() {
  savePref(DESKTOP_KEY, false);
  setState({ wanted: false });
  void unsubscribePush();
}

export function setPreviewEnabled(on: boolean) {
  savePref(PREVIEW_KEY, on);
  setState({ preview: on });
  void syncPush(); // the server needs to know whether to send the text
}

export function setSoundEnabled(on: boolean) {
  savePref(SOUND_KEY, on);
  setState({ sound: on });
}

export function setBannersEnabled(on: boolean) {
  savePref(BANNERS_KEY, on);
  setState({ banners: on });
}

export function dismissNotificationPrompt() {
  savePref(PROMPT_KEY, true);
  setState({ promptDismissed: true });
}

/** Shows a sample notification. False if the browser doesn't allow notifications. */
export async function sendTestNotification(): Promise<boolean> {
  if (currentPermission() !== 'granted') return false;
  await showSystemNotification({
    kind: 'notice',
    tag: 'fc-test',
    title: `${APP_NAME} · Test`,
    body: 'This is how new messages will appear on this device.',
    url: '/settings',
  });
  return true;
}

/* ------------------------------------------------------------------ */
/* Showing notifications                                                */
/* ------------------------------------------------------------------ */

type SystemNotification =
  | {
      kind: 'message';
      conv: string;
      id: string;
      chat: string;
      sender: string;
      group: boolean;
      /** null hides the text ("New message") */
      text: string | null;
      icon: string | null;
      url: string;
      ts: number;
      markRead?: boolean;
    }
  | { kind: 'notice'; tag: string; title: string; body: string; url: string; icon?: string | null; ts?: number };

async function showSystemNotification(n: SystemNotification) {
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg?.active) {
      // the service worker groups messages per chat and avoids double alerts (see public/sw.js)
      reg.active.postMessage({ type: 'fc-show', n });
      return;
    }
    const title = n.kind === 'message' ? (n.group ? `${n.sender} · ${n.chat}` : n.chat) : n.title;
    const body = n.kind === 'message' ? (n.text ?? 'New message') : n.body;
    const tag = n.kind === 'message' ? n.conv : n.tag;
    const note = new Notification(title, { body, tag, icon: n.icon || '/icon-192.png' });
    note.onclick = () => {
      window.focus();
      navigateTo(n.url);
      note.close();
    };
  } catch {
    /* notifications blocked */
  }
}

/** Notification text for a message, e.g. "📷 Photo". Matches previewText() in supabase/functions/fc-push. */
export function notificationText(m: { body: string | null; attachments?: { kind?: string; name?: string }[] | null }): string {
  const atts = m.attachments ?? [];
  if (m.body) return m.body.replace(/\s+/g, ' ').slice(0, 160);
  switch (atts[0]?.kind) {
    case 'image':
      return atts.length > 1 ? `📷 ${atts.length} photos` : '📷 Photo';
    case 'video':
      return '🎥 Video';
    case 'audio':
      return '🎤 Voice message';
    default:
      return `📄 ${atts[0]?.name ?? 'File'}`;
  }
}

export interface IncomingMessage {
  conv: string;
  id: string;
  /** chat name: the group's title, or the sender in a direct chat */
  chat: string;
  sender: string;
  senderId: string | null;
  group: boolean;
  text: string;
  icon: string | null;
}

/** A new message in a chat I'm not looking at right now (not muted). */
export function announceMessage(m: IncomingMessage) {
  if (doNotDisturb()) return;
  const s = useNotify.getState();
  if (appIsVisible()) {
    playPing();
    // the chat list already shows it when it's the only thing on screen
    const onChatList = window.location.pathname === '/chats';
    if (s.banners && !onChatList) {
      showBanner({ conv: m.conv, chat: m.chat, sender: m.sender, senderId: m.senderId, group: m.group, text: m.text });
    }
    return;
  }
  flashTitle(m.group ? `${m.sender} in ${m.chat}` : `${m.sender} messaged you`);
  // a desktop notification makes its own sound
  if (!desktopOn(s)) return playPing();
  void showSystemNotification({
    kind: 'message',
    conv: m.conv,
    id: m.id,
    chat: m.chat,
    sender: m.sender,
    group: m.group,
    text: s.preview ? m.text : null,
    icon: m.icon,
    url: `/chats/${m.conv}`,
    ts: Date.now(),
    markRead: true,
  });
}

/** Message requests and group invites. */
export function announceNotice(n: { tag: string; title: string; body: string; url: string; icon?: string | null }) {
  if (doNotDisturb() || appIsVisible()) return;
  flashTitle(n.title);
  if (desktopOn()) void showSystemNotification({ kind: 'notice', ...n });
}

/** The chat was read (here or on another device): take its notifications and banner away. */
export async function clearNotifications(convId: string) {
  dismissBanner(convId);
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return;
    const [chat, request] = await Promise.all([reg.getNotifications({ tag: convId }), reg.getNotifications({ tag: `req-${convId}` })]);
    [...chat, ...request].forEach((n) => n.close());
  } catch {
    /* not supported */
  }
}

/* ------------------------------------------------------------------ */
/* Sound                                                                */
/* ------------------------------------------------------------------ */

let audioCtx: AudioContext | null = null;
let lastPing = 0;

/** Short, soft two-tone "pop" (generated, no audio file needed). */
export function playPing() {
  if (!useNotify.getState().sound || doNotDisturb()) return;
  const now = Date.now();
  if (now - lastPing < 1200) return;
  lastPing = now;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audioCtx ??= new Ctx();
    const ctx = audioCtx;
    if (ctx.state === 'suspended') void ctx.resume();
    const t = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    gain.connect(ctx.destination);
    [784, 1175].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.09);
      osc.connect(gain);
      osc.start(t + i * 0.09);
      osc.stop(t + 0.4);
    });
  } catch {
    /* audio not available */
  }
}

/* ------------------------------------------------------------------ */
/* Unread count on the tab: title, flashing title, icon dot, app badge  */
/* ------------------------------------------------------------------ */

let baseTitle = APP_NAME;
let flashTimer: ReturnType<typeof setInterval> | null = null;
let flashStop: ReturnType<typeof setTimeout> | null = null;

export function setUnreadIndicator(count: number) {
  baseTitle = count > 0 ? `(${count}) ${APP_NAME}` : APP_NAME;
  if (!flashTimer) document.title = baseTitle;
  setAppBadge(count);
  void setFaviconDot(count > 0);
}

function flashTitle(text: string) {
  stopFlash();
  let on = true;
  document.title = text;
  flashTimer = setInterval(() => {
    on = !on;
    document.title = on ? text : baseTitle;
  }, 1200);
  flashStop = setTimeout(stopFlash, 30_000);
}

function stopFlash() {
  if (flashTimer) clearInterval(flashTimer);
  if (flashStop) clearTimeout(flashStop);
  flashTimer = null;
  flashStop = null;
  document.title = baseTitle;
}

function setAppBadge(count: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    if (count > 0) void nav.setAppBadge?.(count)?.catch(() => undefined);
    else void nav.clearAppBadge?.()?.catch(() => undefined);
  } catch {
    /* not supported */
  }
}

/** The tab icons as they were before the dot was added (whatever set them: index.html or anything else). */
let iconOriginals: { link: HTMLLinkElement; href: string; type: string }[] = [];
let dotted: { from: string; url: Promise<string | null> } | null = null;
let dotUrl: string | null = null;
let wantDot = false;

function drawDottedIcon(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, size, size);
        ctx.beginPath();
        ctx.arc(size - 15, 15, 13, 0, Math.PI * 2);
        ctx.fillStyle = '#ef4444';
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function setFaviconDot(on: boolean) {
  wantDot = on;
  const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')];
  if (!on) {
    // put back only what this code changed
    iconOriginals.forEach(({ link, href, type }) => {
      if (link.href === dotUrl) {
        link.type = type;
        link.href = href;
      }
    });
    iconOriginals = [];
    return;
  }
  if (!links.some((l) => l.href !== dotUrl)) return; // already showing the dot
  iconOriginals = links.map((link) => ({ link, href: link.href, type: link.type }));
  // draw the dot on the icon the tab shows now (the SVG one scales best)
  const from = (links.find((l) => l.type === 'image/svg+xml') ?? links[0])?.href || '/favicon.svg';
  if (dotted?.from !== from) dotted = { from, url: drawDottedIcon(from) };
  const url = await dotted.url;
  if (!url || !wantDot) return;
  dotUrl = url;
  iconOriginals.forEach(({ link }) => {
    link.type = 'image/png';
    link.href = url;
  });
}

/* ------------------------------------------------------------------ */
/* Web Push: alerts while the app is closed                             */
/* ------------------------------------------------------------------ */

/** the database hasn't been updated for push yet (re-run schema.sql) */
let databaseMissing = false;
/** fc-push isn't deployed or set up: stop calling it for this visit */
let functionFailures = 0;

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const b64 = base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (base64url.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const x = new Uint8Array(a);
  return x.every((v, i) => v === b[i]);
}

function serviceWorkerReady(): Promise<ServiceWorkerRegistration | null> {
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000))]);
}

let syncing: Promise<void> | null = null;

/** Makes sure this browser is (or is no longer) subscribed for the signed-in person. Safe to call often. */
export function syncPush(): Promise<void> {
  syncing ??= doSyncPush().finally(() => {
    syncing = null;
  });
  return syncing;
}

async function doSyncPush() {
  const idle = idlePushStatus();
  if (idle !== 'off' || databaseMissing) {
    setState({ push: databaseMissing ? 'unconfigured' : idle });
    return;
  }
  const s = useNotify.getState();
  if (!desktopOn(s) || !myId()) {
    setState({ push: 'off' });
    return;
  }
  if (s.push !== 'on') setState({ push: 'pending' });
  try {
    const reg = await serviceWorkerReady();
    if (!reg) throw new Error('the service worker is not running');
    const key = keyBytes(VAPID_PUBLIC_KEY);
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub.options.applicationServerKey, key)) {
      // the app's keys changed: subscribe again with the new ones
      await sub.unsubscribe().catch(() => false);
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const keys = sub.toJSON().keys ?? {};
    const { error } = await supabase.rpc('save_push_subscription', {
      p_endpoint: sub.endpoint,
      p_p256dh: keys.p256dh,
      p_auth: keys.auth,
      p_show_preview: useNotify.getState().preview,
      p_user_agent: navigator.userAgent,
    });
    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') {
        databaseMissing = true;
        setState({ push: 'unconfigured' });
        return;
      }
      throw error;
    }
    try {
      localStorage.setItem(ENDPOINT_KEY, sub.endpoint);
    } catch {
      /* private mode */
    }
    // turned off while this was running
    if (!desktopOn()) return void unsubscribePush();
    setState({ push: 'on' });
  } catch (e) {
    console.warn('[sayhlo] alerts while the app is closed are unavailable in this browser:', e);
    setState({ push: 'error' });
  }
}

/** Stop push notifications to this browser (turned off, or signing out). */
async function unsubscribePush() {
  let endpoint: string | null = null;
  try {
    endpoint = localStorage.getItem(ENDPOINT_KEY);
    localStorage.removeItem(ENDPOINT_KEY);
  } catch {
    /* private mode */
  }
  try {
    const reg = pushSupported() ? await navigator.serviceWorker.getRegistration() : undefined;
    const sub = await reg?.pushManager.getSubscription();
    endpoint = sub?.endpoint ?? endpoint;
    if (endpoint && myId() && !databaseMissing) await supabase.rpc('delete_push_subscription', { p_endpoint: endpoint });
    await sub?.unsubscribe();
  } catch {
    /* already gone */
  }
  setState({ push: databaseMissing ? 'unconfigured' : idlePushStatus() });
}

beforeSignOut(unsubscribePush);

/** Ask the server to alert the other people in the chat (called after my message is saved). */
export function requestPush(messageId: string) {
  if (!VAPID_PUBLIC_KEY || functionFailures >= 3) return;
  void supabase.functions
    .invoke(PUSH_FUNCTION, { body: { message_id: messageId } })
    .then(({ error }) => {
      if (!error) {
        functionFailures = 0;
        return;
      }
      const status = (error as { context?: { status?: number } }).context?.status;
      // not deployed (404) or missing its secrets (503): no point trying again this visit
      functionFailures = status === 404 || status === 503 ? 3 : functionFailures + 1;
    })
    .catch(() => {
      functionFailures += 1;
    });
}

/* ------------------------------------------------------------------ */
/* Start-up and opening chats from a notification                       */
/* ------------------------------------------------------------------ */

type Navigate = (url: string) => void;
let navigateFn: Navigate | null = null;
export function registerNavigator(fn: Navigate) {
  navigateFn = fn;
}
export function navigateTo(url: string) {
  if (navigateFn) navigateFn(url);
  else window.location.href = url;
}

let started = false;

/** Call once after signing in. */
export function startNotifications() {
  void syncPush();
  if (started) return;
  started = true;
  const onFocus = () => {
    stopFlash();
    refreshPermission(); // allowed or blocked from the browser's site settings
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') onFocus();
  });
  try {
    void navigator.permissions
      ?.query({ name: 'notifications' })
      .then((status) => {
        status.onchange = refreshPermission;
      })
      .catch(() => undefined);
  } catch {
    /* not supported */
  }
}
