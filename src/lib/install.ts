import { create } from 'zustand';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** The browser's "install this app" offer, kept so Settings can show an Install button. */
export const useInstall = create<{ event: BeforeInstallPromptEvent | null }>(() => ({ event: null }));

export function initInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Only Chrome on Android shows its own install bar, which would double up with our Install
    // button. Elsewhere there is nothing to suppress, and preventing it only makes Chrome log
    // "Banner not shown" on every load. The kept event works for prompt() either way.
    if (/android/i.test(navigator.userAgent)) e.preventDefault();
    useInstall.setState({ event: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => useInstall.setState({ event: null }));
}

export async function promptInstall(): Promise<boolean> {
  const ev = useInstall.getState().event;
  if (!ev) return false;
  await ev.prompt();
  const choice = await ev.userChoice;
  useInstall.setState({ event: null });
  return choice.outcome === 'accepted';
}

export function isStandalone(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
