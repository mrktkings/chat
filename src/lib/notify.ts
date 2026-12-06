import { useAuth } from '../stores/auth';

const SOUND_KEY = 'fc-pref-sound';

/** "Do not disturb" silences sounds and pop-up notifications */
function doNotDisturb(): boolean {
  return useAuth.getState().profile?.presence === 'dnd';
}
const DESKTOP_KEY = 'fc-pref-desktop';

export function soundEnabled(): boolean {
  return localStorage.getItem(SOUND_KEY) !== 'off';
}
export function setSoundEnabled(on: boolean) {
  localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
}

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function desktopEnabled(): boolean {
  return notificationsSupported() && localStorage.getItem(DESKTOP_KEY) === 'on' && Notification.permission === 'granted';
}

export async function setDesktopEnabled(on: boolean): Promise<boolean> {
  if (!on) {
    localStorage.setItem(DESKTOP_KEY, 'off');
    return false;
  }
  if (!notificationsSupported()) return false;
  let permission = Notification.permission;
  if (permission === 'default') permission = await Notification.requestPermission();
  const ok = permission === 'granted';
  localStorage.setItem(DESKTOP_KEY, ok ? 'on' : 'off');
  return ok;
}

let audioCtx: AudioContext | null = null;
let lastPing = 0;

/** Short, soft two-tone "pop" (generated, no audio file needed). */
export function playPing() {
  if (!soundEnabled() || doNotDisturb()) return;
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

type Navigate = (url: string) => void;
let navigateFn: Navigate | null = null;
export function registerNavigator(fn: Navigate) {
  navigateFn = fn;
}
export function navigateTo(url: string) {
  if (navigateFn) navigateFn(url);
  else window.location.href = url;
}

export async function showDesktopNotification(opts: { title: string; body: string; url: string; tag: string; icon?: string | null }) {
  if (!desktopEnabled() || doNotDisturb()) return;
  const icon = opts.icon || '/icon-192.png';
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg) {
      await reg.showNotification(opts.title, { body: opts.body, tag: opts.tag, icon, badge: '/icon-192.png', data: { url: opts.url } });
      return;
    }
    const n = new Notification(opts.title, { body: opts.body, tag: opts.tag, icon });
    n.onclick = () => {
      window.focus();
      navigateTo(opts.url);
      n.close();
    };
  } catch {
    /* notifications blocked */
  }
}

export function setAppBadge(count: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
  try {
    if (count > 0) void nav.setAppBadge?.(count);
    else void nav.clearAppBadge?.();
  } catch {
    /* not supported */
  }
}
