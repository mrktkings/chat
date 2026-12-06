import { create } from 'zustand';

export type ThemePref = 'light' | 'dark' | 'system';

const KEY = 'fc-theme';

/** Dark (purple & black) is the default look; light and "follow the device" are options. */
export function getThemePref(): ThemePref {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'system' ? v : 'dark';
}

export function applyTheme(pref: ThemePref = getThemePref()) {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0a0910' : '#ffffff');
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
/* Colour vibe + chat wallpaper (saved on this device)                  */
/* ------------------------------------------------------------------ */

export type Accent = 'grape' | 'bubblegum' | 'ocean' | 'sunset' | 'mint';
export type Wallpaper = 'stars' | 'aurora' | 'doodles' | 'plain';

/** name + the gradient used for the swatch in Settings */
export const ACCENTS: Array<{ value: Accent; label: string; swatch: string }> = [
  { value: 'grape', label: 'Grape', swatch: 'linear-gradient(135deg, #7656ff, #6440ff 50%, #9333ea)' },
  { value: 'bubblegum', label: 'Bubblegum', swatch: 'linear-gradient(135deg, #f0509a, #d6246e 50%, #9d3cf0)' },
  { value: 'ocean', label: 'Ocean', swatch: 'linear-gradient(135deg, #0891b2, #2563eb 50%, #4f46e5)' },
  { value: 'sunset', label: 'Sunset', swatch: 'linear-gradient(135deg, #f97316, #e11d48 50%, #c026d3)' },
  { value: 'mint', label: 'Mint', swatch: 'linear-gradient(135deg, #10b981, #0d9488 50%, #0e7490)' },
];

export const WALLPAPERS: Array<{ value: Wallpaper; label: string }> = [
  { value: 'stars', label: 'Stars' },
  { value: 'aurora', label: 'Aurora' },
  { value: 'doodles', label: 'Doodles' },
  { value: 'plain', label: 'Plain' },
];

const ACCENT_KEY = 'fc-accent';
const WALLPAPER_KEY = 'fc-wallpaper';

function readAccent(): Accent {
  const v = localStorage.getItem(ACCENT_KEY);
  return ACCENTS.some((a) => a.value === v) ? (v as Accent) : 'grape';
}

function readWallpaper(): Wallpaper {
  const v = localStorage.getItem(WALLPAPER_KEY);
  return WALLPAPERS.some((w) => w.value === v) ? (v as Wallpaper) : 'stars';
}

export const useLook = create<{ accent: Accent; wallpaper: Wallpaper }>(() => ({
  accent: readAccent(),
  wallpaper: readWallpaper(),
}));

export function applyAccent(accent: Accent = readAccent()) {
  if (accent === 'grape') delete document.documentElement.dataset.accent;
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
