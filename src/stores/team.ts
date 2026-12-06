import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import type { Profile } from '../types';

/** what the coloured dot on an avatar means */
export type PresenceState = 'online' | 'away' | 'dnd' | 'offline';

export const PRESENCE_LABEL: Record<PresenceState, string> = {
  online: 'Online',
  away: 'Away',
  dnd: 'Do not disturb',
  offline: 'Offline',
};
import { onSignOut, setMyProfile, useAuth } from './auth';

interface TeamState {
  profiles: Record<string, Profile>;
  loaded: boolean;
  online: Record<string, true>;
}

export const useTeam = create<TeamState>(() => ({ profiles: {}, loaded: false, online: {} }));

onSignOut(() => useTeam.setState({ profiles: {}, loaded: false, online: {} }));

export async function loadTeam() {
  const all: Profile[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from('fc_profiles')
      .select('*')
      .order('full_name', { ascending: true })
      .range(from, from + page - 1);
    if (error) throw error;
    all.push(...((data ?? []) as Profile[]));
    if (!data || data.length < page) break;
  }
  const profiles: Record<string, Profile> = {};
  for (const p of all) profiles[p.id] = p;
  useTeam.setState({ profiles, loaded: true });
  const me = useAuth.getState().profile;
  if (me && profiles[me.id]) setMyProfile(profiles[me.id]);
}

export function upsertProfile(p: Profile) {
  useTeam.setState((s) => ({ profiles: { ...s.profiles, [p.id]: { ...s.profiles[p.id], ...p } } }));
  const me = useAuth.getState().profile;
  if (me && me.id === p.id) setMyProfile({ ...me, ...p });
}

export function removeProfile(id: string) {
  useTeam.setState((s) => {
    const next = { ...s.profiles };
    delete next[id];
    return { profiles: next };
  });
}

export function setOnline(ids: string[]) {
  const online: Record<string, true> = {};
  for (const id of ids) online[id] = true;
  useTeam.setState({ online });
}

export function useProfile(id: string | null | undefined): Profile | undefined {
  return useTeam((s) => (id ? s.profiles[id] : undefined));
}

export function useIsOnline(id: string | null | undefined): boolean {
  return useTeam((s) => (id ? Boolean(s.online[id]) : false));
}

export function presenceOf(p: Profile | undefined | null, online: boolean): PresenceState {
  if (!p || !online) return 'offline';
  if (p.presence === 'dnd') return 'dnd';
  if (p.presence === 'away') return 'away';
  return 'online';
}

export function usePresence(id: string | null | undefined): PresenceState {
  const online = useIsOnline(id);
  const p = useProfile(id);
  return presenceOf(p, online);
}

export function profileName(id: string | null | undefined): string {
  if (!id) return 'Someone';
  return useTeam.getState().profiles[id]?.full_name ?? 'Someone';
}

/** Active members sorted by name (excluding deactivated accounts). */
export function activeProfiles(profiles: Record<string, Profile>): Profile[] {
  return Object.values(profiles)
    .filter((p) => p.active)
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
}

export function matchesQuery(p: Profile, q: string): boolean {
  if (!q) return true;
  const needle = q.trim().toLowerCase();
  return [p.full_name, p.username, p.role, p.company].some((v) => (v ?? '').toLowerCase().includes(needle));
}
