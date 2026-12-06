import { create } from 'zustand';

export type ThemePref = 'light' | 'dark' | 'system';

const KEY = 'fc-theme';

/** Light is the default look; dark and "follow the device" are options. */
export function getThemePref(): ThemePref {
  const v = localStorage.getItem(KEY);
  return v === 'dark' || v === 'system' ? v : 'light';
}

export function applyTheme(pref: ThemePref = getThemePref()) {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#131624' : '#ffffff');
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

// Black is SayHlo's colour and the default (white in the dark theme). Colours no longer
// listed (indigo/iris, purple, blue, violet, orange) fall back to it on devices that saved them.
export type Accent = 'black' | 'teal' | 'green' | 'coral' | 'pink';
export type Wallpaper = 'plain' | 'dots' | 'doodles';

/** `swatch` matches each accent's --fc-grad-a / --fc-grad-b in index.css */
export const ACCENTS: Array<{ value: Accent; label: string; swatch: string }> = [
  { value: 'black', label: 'Black', swatch: 'linear-gradient(135deg, #3a3a44, #0b0b0f)' },
  { value: 'teal', label: 'Teal', swatch: 'linear-gradient(135deg, #0f8577, #0d6f8c)' },
  { value: 'green', label: 'Green', swatch: 'linear-gradient(135deg, #13853f, #0f7a5a)' },
  { value: 'coral', label: 'Coral', swatch: 'linear-gradient(135deg, #cf4520, #d6334f)' },
  { value: 'pink', label: 'Pink', swatch: 'linear-gradient(135deg, #d6336c, #b02a8a)' },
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
  return ACCENTS.some((a) => a.value === v) ? (v as Accent) : 'black';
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
  if (accent === 'black') delete document.documentElement.dataset.accent;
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
