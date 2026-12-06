import { create } from 'zustand';

export type ThemePref = 'light' | 'dark' | 'system';

const KEY = 'fc-theme';

/** Dark is the default look; light and "follow the device" are options. */
export function getThemePref(): ThemePref {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'system' ? v : 'dark';
}

export function applyTheme(pref: ThemePref = getThemePref()) {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0f0f11' : '#ffffff');
}

export function setThemePref(pref: ThemePref) {
  localStorage.setItem(KEY, pref);
  applyTheme(pref);
}

export function watchSystemTheme() {
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (getThemePref() === 'system') applyTheme('system');
  });
}

/* ------------------------------------------------------------------ */
/* Accent colour + chat wallpaper (saved on this device)                */
/* ------------------------------------------------------------------ */

export type Accent = 'violet' | 'blue' | 'green' | 'pink' | 'orange';
export type Wallpaper = 'plain' | 'dots' | 'doodles';

export const ACCENTS: Array<{ value: Accent; label: string; color: string }> = [
  { value: 'violet', label: 'Violet', color: '#6e56cf' },
  { value: 'blue', label: 'Blue', color: '#2563eb' },
  { value: 'green', label: 'Green', color: '#15803d' },
  { value: 'pink', label: 'Pink', color: '#c2255c' },
  { value: 'orange', label: 'Orange', color: '#c2410c' },
];

export const WALLPAPERS: Array<{ value: Wallpaper; label: string }> = [
  { value: 'plain', label: 'Plain' },
  { value: 'dots', label: 'Dots' },
  { value: 'doodles', label: 'Doodles' },
];

const ACCENT_KEY = 'fc-accent';
const WALLPAPER_KEY = 'fc-wallpaper';

function readAccent(): Accent {
  const v = localStorage.getItem(ACCENT_KEY);
  return ACCENTS.some((a) => a.value === v) ? (v as Accent) : 'violet';
}

function readWallpaper(): Wallpaper {
  const v = localStorage.getItem(WALLPAPER_KEY);
  return WALLPAPERS.some((w) => w.value === v) ? (v as Wallpaper) : 'plain';
}

export const useLook = create<{ accent: Accent; wallpaper: Wallpaper }>(() => ({
  accent: readAccent(),
  wallpaper: readWallpaper(),
}));

export function applyAccent(accent: Accent = readAccent()) {
  if (accent === 'violet') delete document.documentElement.dataset.accent;
  else document.documentElement.dataset.accent = accent;
}

export function setAccent(accent: Accent) {
  localStorage.setItem(ACCENT_KEY, accent);
  applyAccent(accent);
  useLook.setState({ accent });
}

export function setWallpaper(wallpaper: Wallpaper) {
  localStorage.setItem(WALLPAPER_KEY, wallpaper);
  useLook.setState({ wallpaper });
}
