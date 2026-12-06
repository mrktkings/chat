import { create } from 'zustand';
import { onSignOut } from './auth';

/** A pop-up inside the app for a message that arrived in another chat. One per chat. */
export interface Banner {
  conv: string;
  chat: string;
  sender: string;
  senderId: string | null;
  group: boolean;
  text: string;
  /** messages from this chat since the banner appeared */
  count: number;
}

interface BannerState {
  list: Banner[];
}

export const useBanners = create<BannerState>(() => ({ list: [] }));

const LIFETIME = 6000;
const MAX = 3;
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function schedule(conv: string, ms: number) {
  const old = timers.get(conv);
  if (old) clearTimeout(old);
  timers.set(
    conv,
    setTimeout(() => dismissBanner(conv), ms),
  );
}

export function showBanner(b: Omit<Banner, 'count'>) {
  useBanners.setState((s) => {
    const prev = s.list.find((x) => x.conv === b.conv);
    const next: Banner = { ...b, count: (prev?.count ?? 0) + 1 };
    const list = [next, ...s.list.filter((x) => x.conv !== b.conv)];
    list.slice(MAX).forEach((x) => {
      clearTimeout(timers.get(x.conv));
      timers.delete(x.conv);
    });
    return { list: list.slice(0, MAX) };
  });
  schedule(b.conv, LIFETIME);
}

/** Keep it on screen while the pointer is over it. */
export function holdBanner(conv: string) {
  clearTimeout(timers.get(conv));
  timers.delete(conv);
}

export function releaseBanner(conv: string) {
  schedule(conv, 2500);
}

export function dismissBanner(conv: string) {
  clearTimeout(timers.get(conv));
  timers.delete(conv);
  if (!useBanners.getState().list.some((x) => x.conv === conv)) return;
  useBanners.setState((s) => ({ list: s.list.filter((x) => x.conv !== conv) }));
}

onSignOut(() => {
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  useBanners.setState({ list: [] });
});
