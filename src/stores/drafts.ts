import { create } from 'zustand';
import { onSignOut } from './auth';

/** Unsent message text per chat, kept on this device (so it survives a reload). */
const PREFIX = 'fc-draft:';

function readAll(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      const value = localStorage.getItem(key);
      if (value) out[key.slice(PREFIX.length)] = value;
    }
  } catch {
    /* storage blocked: drafts just aren't kept */
  }
  return out;
}

export const useDrafts = create<Record<string, string>>(() => readAll());

export function getDraft(convId: string): string {
  return useDrafts.getState()[convId] ?? '';
}

export function saveDraft(convId: string, text: string) {
  const value = text.trim() ? text : '';
  try {
    if (value) localStorage.setItem(PREFIX + convId, value);
    else localStorage.removeItem(PREFIX + convId);
  } catch {
    /* ignore */
  }
  const current = useDrafts.getState();
  if ((current[convId] ?? '') === value) return;
  const next = { ...current };
  if (value) next[convId] = value;
  else delete next[convId];
  useDrafts.setState(next, true);
}

// drafts are private: forget them when signing out (shared computers)
onSignOut(() => {
  for (const id of Object.keys(useDrafts.getState())) saveDraft(id, '');
});
