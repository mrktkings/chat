import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { onSignOut } from './auth';
import { loadConversations } from './chat';

interface BlocksState {
  /** people I have blocked */
  ids: Record<string, true>;
  loaded: boolean;
}

export const useBlocks = create<BlocksState>(() => ({ ids: {}, loaded: false }));

onSignOut(() => useBlocks.setState({ ids: {}, loaded: false }));

export async function loadBlocks() {
  const { data, error } = await supabase.from('fc_blocks').select('blocked_id');
  if (error) return;
  const ids: Record<string, true> = {};
  for (const row of (data ?? []) as Array<{ blocked_id: string }>) ids[row.blocked_id] = true;
  useBlocks.setState({ ids, loaded: true });
}

export async function setBlocked(userId: string, block: boolean) {
  const { error } = await supabase.rpc('fc_set_block', { p_user: userId, p_block: block });
  if (error) throw error;
  useBlocks.setState((s) => {
    const ids = { ...s.ids };
    if (block) ids[userId] = true;
    else delete ids[userId];
    return { ids };
  });
  await loadConversations();
}

export function useIsBlocked(userId: string | null | undefined): boolean {
  return useBlocks((s) => (userId ? Boolean(s.ids[userId]) : false));
}
