import { create } from 'zustand';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { DB_SCHEMA } from '../lib/config';
import { supabase } from '../lib/supabase';
import { uuid } from '../lib/utils';
import type { Comment, Conversation, Member, Message, Profile } from '../types';
import { myId, onSignOut } from './auth';
import { removeProfile, setOnline, upsertProfile } from './team';
import { clearTyping, handleConversationUpdate, handleMemberEvent, handleMessageInsert, handleMessageUpdate, handleTyping, resyncChat } from './chat';
import { handleCommentDelete, handleCommentInsert, handleLikeEvent, handlePostDelete, handlePostInsert, handlePostUpdate } from './feed';

interface ConnState {
  /** false while the realtime connection is down */
  connected: boolean;
}
export const useConnection = create<ConnState>(() => ({ connected: true }));

let startedFor: string | null = null;
let dbChannel: RealtimeChannel | null = null;
let presenceChannel: RealtimeChannel | null = null;
const typingChannels = new Map<string, RealtimeChannel>();
let stopping: Promise<unknown> | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let hiddenAt = 0;
let fallbackPoll: ReturnType<typeof setInterval> | null = null;

/** If live database updates are unavailable, keep chats fresh by polling. */
function startFallbackPoll() {
  if (fallbackPoll) return;
  fallbackPoll = setInterval(() => {
    if (document.visibilityState === 'visible') void resyncChat();
  }, 20_000);
}

function stopFallbackPoll() {
  if (fallbackPoll) clearInterval(fallbackPoll);
  fallbackPoll = null;
}

function onVisibility() {
  if (document.visibilityState === 'hidden') {
    hiddenAt = Date.now();
    void supabase.rpc('heartbeat');
  } else if (hiddenAt && Date.now() - hiddenAt > 30_000) {
    hiddenAt = 0;
    void resyncChat();
    void supabase.rpc('heartbeat');
  } else {
    hiddenAt = 0;
  }
}

function onOnline() {
  void resyncChat();
}

export async function startRealtime() {
  const me = myId();
  if (!me || startedFor === me) return;
  if (stopping) await stopping;
  if (startedFor === me) return;
  startedFor = me;

  // postgres changes: a private topic per session (RLS decides what we receive)
  dbChannel = supabase
    .channel(`fc-db-${uuid()}`)
    // the server confirms (or refuses) the database subscription a moment after joining
    .on('system', {}, (payload: { extension?: string; status?: string; message?: string }) => {
      if (payload?.extension !== 'postgres_changes') return;
      if (payload.status === 'ok') {
        stopFallbackPoll();
        // catch up on anything that happened before live updates were ready (start-up, reconnects)
        void resyncChat();
      } else {
        console.warn('[free-chat] live updates are unavailable, refreshing every 20s instead:', payload.message);
        startFallbackPoll();
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: DB_SCHEMA, table: 'messages' }, (p) => handleMessageInsert(p.new as Message))
    .on('postgres_changes', { event: 'UPDATE', schema: DB_SCHEMA, table: 'messages' }, (p) => handleMessageUpdate(p.new as Message))
    .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'conversation_members' }, (p) => {
      const row = (p.eventType === 'DELETE' ? p.old : p.new) as Partial<Member>;
      handleMemberEvent(p.eventType as 'INSERT' | 'UPDATE' | 'DELETE', row);
    })
    .on('postgres_changes', { event: 'UPDATE', schema: DB_SCHEMA, table: 'conversations' }, (p) => handleConversationUpdate(p.new as Conversation))
    .on('postgres_changes', { event: '*', schema: DB_SCHEMA, table: 'profiles' }, (p) => {
      if (p.eventType === 'DELETE') {
        const id = (p.old as { id?: string }).id;
        if (id) removeProfile(id);
      } else {
        upsertProfile(p.new as Profile);
      }
    })
    .on('postgres_changes', { event: 'INSERT', schema: DB_SCHEMA, table: 'posts' }, (p) =>
      handlePostInsert(p.new as { id: string; author_id: string }),
    )
    .on('postgres_changes', { event: 'UPDATE', schema: DB_SCHEMA, table: 'posts' }, (p) =>
      handlePostUpdate(p.new as { id: string; pinned_at?: string | null }),
    )
    .on('postgres_changes', { event: 'DELETE', schema: DB_SCHEMA, table: 'posts' }, (p) => handlePostDelete(p.old as { id?: string }))
    .on('postgres_changes', { event: 'INSERT', schema: DB_SCHEMA, table: 'post_likes' }, (p) =>
      handleLikeEvent('INSERT', p.new as { post_id?: string; user_id?: string }),
    )
    .on('postgres_changes', { event: 'DELETE', schema: DB_SCHEMA, table: 'post_likes' }, (p) =>
      handleLikeEvent('DELETE', p.old as { post_id?: string; user_id?: string }),
    )
    .on('postgres_changes', { event: 'INSERT', schema: DB_SCHEMA, table: 'post_comments' }, (p) => handleCommentInsert(p.new as Comment))
    .on('postgres_changes', { event: 'DELETE', schema: DB_SCHEMA, table: 'post_comments' }, (p) => handleCommentDelete(p.old as { id?: string }))
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        useConnection.setState({ connected: true });
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        if (startedFor) useConnection.setState({ connected: false });
      }
    });

  // who is online (shared topic)
  const presence = supabase.channel('fc-presence', { config: { presence: { key: me } } });
  presenceChannel = presence;
  presence
    .on('presence', { event: 'sync' }, () => setOnline(Object.keys(presence.presenceState())))
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') void presence.track({ at: new Date().toISOString() });
    });

  void supabase.rpc('heartbeat');
  heartbeat = setInterval(() => {
    if (document.visibilityState === 'visible') void supabase.rpc('heartbeat');
  }, 4 * 60_000);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);
}

export function stopRealtime() {
  startedFor = null;
  const channels = [dbChannel, presenceChannel, ...typingChannels.values()].filter(Boolean) as RealtimeChannel[];
  dbChannel = null;
  presenceChannel = null;
  typingChannels.clear();
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  stopFallbackPoll();
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('online', onOnline);
  useConnection.setState({ connected: true });
  if (channels.length) {
    stopping = Promise.allSettled(channels.map((c) => supabase.removeChannel(c))).finally(() => {
      stopping = null;
    });
  }
}

onSignOut(stopRealtime);

/* ------------------------------------------------------------------ */
/* typing indicator — one cached channel per opened conversation        */
/* ------------------------------------------------------------------ */

function typingChannel(convId: string): RealtimeChannel {
  const existing = typingChannels.get(convId);
  if (existing) return existing;
  const channel = supabase.channel(`fc-typing-${convId}`, { config: { broadcast: { self: false } } });
  channel
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      const userId = (payload as { user_id?: string } | undefined)?.user_id;
      if (userId) handleTyping(convId, userId);
    })
    .on('broadcast', { event: 'stop' }, ({ payload }) => {
      const userId = (payload as { user_id?: string } | undefined)?.user_id;
      if (userId) clearTyping(convId, userId);
    })
    .subscribe();
  typingChannels.set(convId, channel);
  return channel;
}

export function createTypingSender(convId: string) {
  let lastSent = 0;
  return {
    join() {
      if (startedFor) typingChannel(convId);
    },
    typing() {
      const now = Date.now();
      if (now - lastSent < 2500 || !startedFor) return;
      lastSent = now;
      void typingChannel(convId).send({ type: 'broadcast', event: 'typing', payload: { user_id: myId() } });
    },
    stop() {
      if (!lastSent || !startedFor) return;
      lastSent = 0;
      void typingChannel(convId).send({ type: 'broadcast', event: 'stop', payload: { user_id: myId() } });
    },
  };
}
