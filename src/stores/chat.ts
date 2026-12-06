import { create } from 'zustand';
import { supabase, errorMessage } from '../lib/supabase';
import type { Attachment, Conversation, Member, MemberState, Message } from '../types';
import { myId, onSignOut } from './auth';
import { profileName, useTeam } from './team';
import { toast, toastError } from './toast';
import { tsKey } from '../lib/time';
import { appIsVisible, uuid } from '../lib/utils';
import { BUCKETS } from '../lib/config';
import { avatarUrl, copyObject, removeObjects, setLocalPreview, uploadMany, uploadObject, type UploadJob } from '../lib/storage';
import { prepareAvatar, type PreparedFile } from '../lib/media';
import { announceMessage, announceNotice, clearNotifications, notificationText, requestPush } from '../lib/notify';

interface ChatState {
  conversations: Record<string, Conversation>;
  loaded: boolean;
  loadError: string | null;
  messages: Record<string, Message[]>;
  hasMore: Record<string, boolean>;
  loadingOlder: Record<string, boolean>;
  members: Record<string, Member[]>;
  /** messages fetched individually (e.g. the original of an old reply) */
  extra: Record<string, Message>;
  activeId: string | null;
  typing: Record<string, Record<string, number>>;
}

const initialState = (): ChatState => ({
  conversations: {},
  loaded: false,
  loadError: null,
  messages: {},
  hasMore: {},
  loadingOlder: {},
  members: {},
  extra: {},
  activeId: null,
  typing: {},
});

export const useChat = create<ChatState>(initialState);

const set = useChat.setState;
const get = useChat.getState;

const pendingFiles = new Map<string, PreparedFile[]>();

onSignOut(() => {
  pendingFiles.clear();
  readUpTo.clear();
  readRetries.clear();
  serverLastAt.clear();
  set(initialState());
});

const PAGE = 40;

/* ------------------------------------------------------------------ */
/* helpers                                                              */
/* ------------------------------------------------------------------ */

function normalize(m: Message): Message {
  return {
    ...m,
    attachments: Array.isArray(m.attachments) ? m.attachments : [],
    reactions: m.reactions && typeof m.reactions === 'object' ? m.reactions : {},
    _t: tsKey(m.created_at),
  };
}

function sortMessages(list: Message[]): Message[] {
  return list.sort((a, b) => (a._t ?? 0) - (b._t ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function mergeInto(list: Message[] | undefined, incoming: Message[]): Message[] {
  const map = new Map((list ?? []).map((m) => [m.id, m]));
  for (const raw of incoming) {
    const m = normalize(raw);
    if (map.has(m.id)) map.set(m.id, { ...m, _status: undefined, _progress: undefined, _error: undefined });
    else map.set(m.id, m);
  }
  return sortMessages([...map.values()]);
}

function ingest(convId: string, rows: Message[]) {
  if (rows.length === 0) return;
  set((s) => ({ messages: { ...s.messages, [convId]: mergeInto(s.messages[convId], rows) } }));
}

function patchMessage(convId: string, id: string, patch: Partial<Message>) {
  set((s) => {
    const list = s.messages[convId];
    if (!list) return {};
    const i = list.findIndex((m) => m.id === id);
    if (i < 0) return {};
    const next = list.slice();
    next[i] = { ...next[i], ...patch };
    return { messages: { ...s.messages, [convId]: next } };
  });
}

function replaceMessage(m: Message) {
  patchMessage(m.conversation_id, m.id, m);
}

function removeLocal(convId: string, id: string) {
  set((s) => {
    const list = s.messages[convId];
    if (!list) return {};
    return { messages: { ...s.messages, [convId]: list.filter((m) => m.id !== id) } };
  });
}

function patchConversation(convId: string, patch: Partial<Conversation>) {
  set((s) => {
    const c = s.conversations[convId];
    if (!c) return {};
    return { conversations: { ...s.conversations, [convId]: { ...c, ...patch } } };
  });
}

export function previewOf(m: Pick<Message, 'body' | 'attachments' | 'kind' | 'deleted_at'>): { text: string; kind: string } {
  if (m.deleted_at) return { text: 'Message deleted', kind: 'deleted' };
  if (m.kind === 'system') return { text: m.body ?? '', kind: 'system' };
  const atts = m.attachments ?? [];
  const first = atts[0]?.kind ?? null;
  if (m.body) return { text: m.body.replace(/\s+/g, ' ').slice(0, 160), kind: first ?? 'text' };
  switch (first) {
    case 'image':
      return { text: atts.length > 1 ? `${atts.length} photos` : 'Photo', kind: 'image' };
    case 'video':
      return { text: 'Video', kind: 'video' };
    case 'audio':
      return { text: 'Voice message', kind: 'audio' };
    default:
      return { text: atts[0]?.name ?? 'File', kind: 'file' };
  }
}

function bumpConversation(m: Message) {
  const c = get().conversations[m.conversation_id];
  if (!c) return;
  if (tsKey(m.created_at) < tsKey(c.last_message_at)) return;
  const p = previewOf(m);
  patchConversation(c.id, {
    last_message_at: m.created_at,
    last_message_preview: p.text,
    last_message_kind: p.kind,
    last_message_sender: m.sender_id,
  });
}

/* ------------------------------------------------------------------ */
/* conversations                                                        */
/* ------------------------------------------------------------------ */

let convLoading: Promise<void> | null = null;
let convReloadAgain = false;

export function loadConversations(): Promise<void> {
  if (convLoading) {
    convReloadAgain = true;
    return convLoading;
  }
  convLoading = (async () => {
    try {
      do {
        convReloadAgain = false;
        const { data, error } = await supabase.rpc('my_conversations');
        if (error) throw error;
        const active = get().activeId;
        const visible = appIsVisible();
        const map: Record<string, Conversation> = {};
        const unsaved: string[] = [];
        for (const c of (data ?? []) as Conversation[]) {
          const request = c.my_state === 'pending';
          const onScreen = c.id === active && visible;
          noteServerTime(c.id, c.last_message_at);
          // read here, but the server hadn't saved it when it answered (or saving failed)
          const readLocally = readHere(c.id, c.last_message_at);
          if (!request && c.unread_count > 0 && (onScreen || (readLocally && !readSaving.has(c.id) && !markTimers.has(c.id)))) {
            unsaved.push(c.id);
          }
          map[c.id] = {
            ...c,
            member_ids: c.member_ids ?? [],
            pending_ids: c.pending_ids ?? [],
            my_state: c.my_state ?? 'active',
            can_send: c.can_send ?? true,
            // requests keep their count until they're answered
            unread_count: !request && (onScreen || readLocally) ? 0 : c.unread_count,
          };
        }
        set({ conversations: map, loaded: true, loadError: null });
        for (const id of unsaved) markRead(id);
        // the database only reports this column once it has delivery receipts
        const rows = Object.values(map);
        if (rows.length) deliverySupported = rows[0].last_delivered_at !== undefined;
        // anything that arrived while this app was closed or offline has now reached me
        if (rows.some((c) => c.last_delivered_at && tsKey(c.last_message_at) > tsKey(c.last_delivered_at))) markDelivered();
      } while (convReloadAgain);
    } catch (e) {
      set({ loaded: true, loadError: errorMessage(e, 'Could not load chats') });
    } finally {
      convLoading = null;
    }
  })();
  return convLoading;
}

export async function loadMembers(convId: string) {
  const { data, error } = await supabase.from('conversation_members').select('*').eq('conversation_id', convId);
  if (error) return;
  set((s) => ({ members: { ...s.members, [convId]: (data ?? []) as Member[] } }));
}

export function setActiveConversation(convId: string | null) {
  set({ activeId: convId });
}

export async function openConversation(convId: string) {
  set({ activeId: convId });
  // members carry the read/delivered positions: load them alongside the messages so ticks are right at once
  void loadMembers(convId);
  const cached = get().messages[convId];
  try {
    if (cached && cached.some((m) => !m._status)) await fetchNewer(convId);
    else await loadLatest(convId);
  } catch (e) {
    toastError(e, 'Could not load messages');
  }
  if (get().activeId === convId && appIsVisible()) markRead(convId);
}

export async function loadLatest(convId: string) {
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', convId)
    .order('created_at', { ascending: false })
    .limit(PAGE);
  if (error) throw error;
  const rows = (data ?? []) as Message[];
  set((s) => ({
    messages: { ...s.messages, [convId]: mergeInto(s.messages[convId], rows) },
    // fewer than a page => the whole conversation is loaded; otherwise keep what we knew
    hasMore: { ...s.hasMore, [convId]: rows.length < PAGE ? false : (s.hasMore[convId] ?? true) },
  }));
}

export async function fetchNewer(convId: string) {
  const list = get().messages[convId] ?? [];
  let newest: Message | undefined;
  for (let i = list.length - 1; i >= 0; i--) {
    if (!list[i]._status) {
      newest = list[i];
      break;
    }
  }
  if (!newest) return loadLatest(convId);
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', convId)
    .gt('created_at', newest.created_at)
    .order('created_at', { ascending: true })
    .limit(200);
  if (error) throw error;
  const rows = (data ?? []) as Message[];
  if (rows.length >= 200) {
    // too far behind: start fresh from the latest page
    set((s) => ({ messages: { ...s.messages, [convId]: [] }, hasMore: { ...s.hasMore, [convId]: true } }));
    return loadLatest(convId);
  }
  ingest(convId, rows);
}

export async function loadOlder(convId: string) {
  const s = get();
  if (s.loadingOlder[convId] || s.hasMore[convId] === false) return;
  const oldest = (s.messages[convId] ?? []).find((m) => !m._status);
  if (!oldest) return;
  set((st) => ({ loadingOlder: { ...st.loadingOlder, [convId]: true } }));
  try {
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', convId)
      .lt('created_at', oldest.created_at)
      .order('created_at', { ascending: false })
      .limit(PAGE);
    if (error) throw error;
    const rows = (data ?? []) as Message[];
    set((st) => ({
      messages: { ...st.messages, [convId]: mergeInto(st.messages[convId], rows) },
      hasMore: { ...st.hasMore, [convId]: rows.length === PAGE },
    }));
  } catch (e) {
    toastError(e, 'Could not load older messages');
  } finally {
    set((st) => ({ loadingOlder: { ...st.loadingOlder, [convId]: false } }));
  }
}

const fetchingExtra = new Set<string>();
/** Load a single message (used to show the original of a reply that is not loaded). */
export async function ensureMessage(id: string) {
  if (get().extra[id] || fetchingExtra.has(id)) return;
  fetchingExtra.add(id);
  const { data } = await supabase.from('messages').select('*').eq('id', id).maybeSingle();
  fetchingExtra.delete(id);
  if (data) set((s) => ({ extra: { ...s.extra, [id]: normalize(data as Message) } }));
}

/* ------------------------------------------------------------------ */
/* read state, mute, pin                                                */
/* ------------------------------------------------------------------ */

const markTimers = new Map<string, ReturnType<typeof setTimeout>>();
/**
 * Chats read on this device, up to the newest message seen (tsKey). Until the server has saved
 * the read, a chat list loaded from the server still counts those messages: this keeps them read.
 */
const readUpTo = new Map<string, number>();
const readSaving = new Set<string>();
const readRetries = new Map<string, number>();
/**
 * Newest message time per chat as the server reported it (chat list or a live message). Unlike
 * conversation.last_message_at it never holds this device's clock (a message still sending).
 */
const serverLastAt = new Map<string, number>();

function noteServerTime(convId: string, iso: string | null | undefined) {
  const t = tsKey(iso);
  if (t > (serverLastAt.get(convId) ?? 0)) serverLastAt.set(convId, t);
}

function newestKnown(convId: string): number {
  let newest = serverLastAt.get(convId) ?? 0;
  const list = get().messages[convId];
  if (list) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i]._status) continue; // not on the server yet: its time is this device's clock
      newest = Math.max(newest, tsKey(list[i].created_at));
      break;
    }
  }
  return newest;
}

/** true when everything up to this message time was already read on this device */
function readHere(convId: string, ts: string | null | undefined): boolean {
  const mark = readUpTo.get(convId);
  return mark !== undefined && tsKey(ts) <= mark;
}

function saveRead(convId: string) {
  const t = markTimers.get(convId);
  if (t) clearTimeout(t);
  markTimers.set(
    convId,
    setTimeout(() => {
      markTimers.delete(convId);
      readSaving.add(convId);
      void supabase.rpc('mark_read', { p_conv: convId }).then(({ error }) => {
        readSaving.delete(convId);
        if (!error) {
          readRetries.delete(convId);
          return;
        }
        // not saved: the badge would come back on the next refresh, so try again
        console.warn('[free-chat] could not save that the chat was read:', error.message);
        const n = (readRetries.get(convId) ?? 0) + 1;
        readRetries.set(convId, n);
        if (n > 5) return;
        setTimeout(() => {
          // still signed in and still in this chat
          if (readUpTo.has(convId) && get().conversations[convId]) saveRead(convId);
        }, Math.min(30_000, 2000 * 2 ** (n - 1)));
      });
    }, 350),
  );
}

export function markRead(convId: string) {
  void clearNotifications(convId);
  const c = get().conversations[convId];
  if (c?.my_state === 'pending') return; // looking at a request sends no read receipt
  readUpTo.set(convId, Math.max(readUpTo.get(convId) ?? 0, newestKnown(convId)));
  readRetries.delete(convId);
  if (c && c.unread_count) patchConversation(convId, { unread_count: 0 });
  saveRead(convId);
}

/* delivery receipts: tell senders their messages reached my app (double ticks) */

let deliverySupported = true;
let deliverTimer: ReturnType<typeof setTimeout> | null = null;

/** Mark every chat as received up to its newest message. Batched: a burst of messages makes one call. */
function markDelivered() {
  if (!deliverySupported || deliverTimer) return;
  deliverTimer = setTimeout(() => {
    deliverTimer = null;
    void supabase.rpc('mark_delivered', { p_conv: null }).then(({ error }) => {
      if (!error) return;
      // the database has not been updated for delivery receipts yet
      if (error.code === 'PGRST202' || error.code === '42883') deliverySupported = false;
    });
  }, 300);
}

async function updateMyMembership(convId: string, patch: { muted?: boolean; pinned?: boolean }) {
  const me = myId();
  if (!me) return;
  const before = get().conversations[convId];
  patchConversation(convId, patch);
  const { error } = await supabase.from('conversation_members').update(patch).eq('conversation_id', convId).eq('user_id', me);
  if (error) {
    if (before) patchConversation(convId, { muted: before.muted, pinned: before.pinned });
    toastError(error);
  }
}

export const setMuted = (convId: string, muted: boolean) => updateMyMembership(convId, { muted });
export const setPinned = (convId: string, pinned: boolean) => updateMyMembership(convId, { pinned });

/* ------------------------------------------------------------------ */
/* sending                                                              */
/* ------------------------------------------------------------------ */

export function sendMessage(convId: string, body: string, files: PreparedFile[], replyToId: string | null) {
  const me = myId();
  if (!me) return;
  const text = body.trim();
  if (!text && files.length === 0) return;

  const attachments: Attachment[] = files.map((f) => {
    const base = `${convId}/${me}/${uuid()}`;
    const a: Attachment = { path: `${base}.${f.ext}`, name: f.name, size: f.size, mime: f.mime, kind: f.kind };
    if (f.width) a.width = f.width;
    if (f.height) a.height = f.height;
    if (f.duration) a.duration = Math.round(f.duration * 10) / 10;
    if (f.poster) a.poster = `${base}.poster.jpg`;
    if (f.previewUrl) setLocalPreview(a.path, f.previewUrl);
    if (f.posterUrl && a.poster) setLocalPreview(a.poster, f.posterUrl);
    return a;
  });

  const msg: Message = {
    ...normalize({
      id: uuid(),
      conversation_id: convId,
      sender_id: me,
      kind: 'text',
      body: text || null,
      attachments,
      reply_to_id: replyToId,
      reactions: {},
      edited_at: null,
      deleted_at: null,
      created_at: new Date().toISOString(),
    }),
    _status: 'sending',
    _progress: attachments.length ? 0 : undefined,
  };
  set((s) => ({ messages: { ...s.messages, [convId]: sortMessages([...(s.messages[convId] ?? []), msg]) } }));
  bumpConversation(msg);
  if (files.length) pendingFiles.set(msg.id, files);
  void deliver(msg);
}

async function deliver(msg: Message) {
  const files = pendingFiles.get(msg.id) ?? [];
  try {
    if (files.length) {
      const jobs: UploadJob[] = [];
      files.forEach((f, i) => {
        const a = msg.attachments[i];
        if (!a) return;
        jobs.push({ bucket: BUCKETS.chat, path: a.path, blob: f.blob, contentType: f.mime });
        if (f.poster && a.poster) jobs.push({ bucket: BUCKETS.chat, path: a.poster, blob: f.poster, contentType: 'image/jpeg' });
      });
      await uploadMany(jobs, (p) => patchMessage(msg.conversation_id, msg.id, { _progress: p }));
    }
    const { data, error } = await supabase
      .from('messages')
      .insert({
        id: msg.id,
        conversation_id: msg.conversation_id,
        sender_id: msg.sender_id,
        body: msg.body,
        attachments: msg.attachments,
        reply_to_id: msg.reply_to_id,
      })
      .select()
      .single();
    if (error) {
      if (error.code === '23505') {
        // it was saved on an earlier attempt
        const again = await supabase.from('messages').select('*').eq('id', msg.id).single();
        if (again.data) {
          pendingFiles.delete(msg.id);
          ingest(msg.conversation_id, [again.data as Message]);
          alertOthers(msg.conversation_id, msg.id); // fc-push ignores it if it went out already
          return;
        }
      }
      throw error;
    }
    pendingFiles.delete(msg.id);
    ingest(msg.conversation_id, [data as Message]);
    alertOthers(msg.conversation_id, msg.id);
  } catch (e) {
    patchMessage(msg.conversation_id, msg.id, { _status: 'failed', _error: sendError(e) });
  }
}

/** Push notifications for the others in the chat, for when their app is closed. */
function alertOthers(convId: string, messageId: string) {
  const c = get().conversations[convId];
  if (c && c.member_ids.length < 2) return; // "My files"
  requestPush(messageId);
}

/** Turn "row-level security" style errors into something people understand. */
function sendError(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  const text = errorMessage(e, 'Not sent');
  if (code === '42501' || /row-level security|can't send files/i.test(text)) {
    void loadConversations(); // the chat's state changed (request declined, blocked…)
    return "You can't send messages in this chat right now";
  }
  return text;
}

export function retryMessage(msg: Message) {
  patchMessage(msg.conversation_id, msg.id, { _status: 'sending', _error: undefined, _progress: msg.attachments.length ? 0 : undefined });
  void deliver(msg);
}

export function discardMessage(msg: Message) {
  pendingFiles.delete(msg.id);
  removeLocal(msg.conversation_id, msg.id);
}

export async function editMessage(msg: Message, body: string) {
  const text = body.trim();
  if (!text && msg.attachments.length === 0) return;
  if ((msg.body ?? '') === text) return;
  const before = { ...msg };
  patchMessage(msg.conversation_id, msg.id, { body: text || null, edited_at: new Date().toISOString() });
  const { data, error } = await supabase
    .from('messages')
    .update({ body: text || null })
    .eq('id', msg.id)
    .select()
    .single();
  if (error) {
    replaceMessage(before);
    toastError(error, 'Could not edit the message');
    return;
  }
  ingest(msg.conversation_id, [data as Message]);
}

export async function deleteMessage(msg: Message) {
  if (msg._status) {
    discardMessage(msg);
    return;
  }
  const before = { ...msg };
  patchMessage(msg.conversation_id, msg.id, { deleted_at: new Date().toISOString(), body: null, attachments: [], reactions: {} });
  const { data, error } = await supabase.from('messages').update({ deleted_at: new Date().toISOString() }).eq('id', msg.id).select().single();
  if (error) {
    replaceMessage(before);
    toastError(error, 'Could not delete the message');
    return;
  }
  ingest(msg.conversation_id, [data as Message]);
  const paths = before.attachments.flatMap((a) => [a.path, a.poster ?? '']).filter(Boolean);
  void removeObjects(BUCKETS.chat, paths);
}

function toggled(reactions: Record<string, string[]>, emoji: string, me: string): Record<string, string[]> {
  const had = (reactions[emoji] ?? []).includes(me);
  const next: Record<string, string[]> = {};
  for (const [k, ids] of Object.entries(reactions)) {
    const rest = ids.filter((id) => id !== me);
    if (rest.length) next[k] = rest;
  }
  if (!had) next[emoji] = [...(next[emoji] ?? []), me];
  return next;
}

export async function toggleReaction(msg: Message, emoji: string) {
  const me = myId();
  if (!me || msg._status || msg.deleted_at) return;
  const before = msg.reactions;
  patchMessage(msg.conversation_id, msg.id, { reactions: toggled(msg.reactions, emoji, me) });
  const { data, error } = await supabase.rpc('toggle_reaction', { p_message: msg.id, p_emoji: emoji });
  if (error) {
    patchMessage(msg.conversation_id, msg.id, { reactions: before });
    toastError(error, 'Could not react');
    return;
  }
  if (data && typeof data === 'object') patchMessage(msg.conversation_id, msg.id, { reactions: data as Record<string, string[]> });
}

/* ------------------------------------------------------------------ */
/* message requests, pinning, forwarding                                */
/* ------------------------------------------------------------------ */

/** Chats waiting for my answer (message requests and group invites). */
export function isRequest(c: Conversation | undefined): boolean {
  return c?.my_state === 'pending';
}

/** Requests worth showing: group invites, and direct chats once the other person has written something. */
export function isVisibleRequest(c: Conversation): boolean {
  return c.my_state === 'pending' && (c.type === 'group' || c.last_message_preview !== null);
}

export function requestCount(conversations: Record<string, Conversation>): number {
  let n = 0;
  for (const c of Object.values(conversations)) if (isVisibleRequest(c)) n += 1;
  return n;
}

/** Where this person stands in our direct chat: null if we have none yet, 'pending' while my request waits for them. */
export function usePeerState(userId: string | null | undefined): MemberState | null {
  return useChat((s) => {
    if (!userId) return null;
    const c = Object.values(s.conversations).find((x) => x.type === 'direct' && x.member_ids.length === 2 && x.member_ids.includes(userId));
    return c ? (c.peer_state ?? 'active') : null;
  });
}

export async function respondToRequest(convId: string, accept: boolean) {
  const { error } = await supabase.rpc('respond_request', { p_conv: convId, p_accept: accept });
  if (error) throw error;
  if (accept) {
    patchConversation(convId, { my_state: 'active', can_send: true, unread_count: 0 });
    await loadConversations();
    void loadMembers(convId);
  } else {
    dropConversation(convId);
  }
}

export async function pinMessage(msg: Message, pin: boolean) {
  const before = get().conversations[msg.conversation_id];
  patchConversation(
    msg.conversation_id,
    pin
      ? { pinned_message_id: msg.id, pinned_by: myId(), pinned_at: new Date().toISOString() }
      : { pinned_message_id: null, pinned_by: null, pinned_at: null },
  );
  const { error } = await supabase.rpc('pin_message', { p_message: msg.id, p_pin: pin });
  if (error) {
    if (before)
      patchConversation(msg.conversation_id, {
        pinned_message_id: before.pinned_message_id,
        pinned_by: before.pinned_by,
        pinned_at: before.pinned_at,
      });
    throw error;
  }
}

/** Send a copy of a message (text and files) to other chats. */
export async function forwardMessage(msg: Message, targetIds: string[]): Promise<number> {
  const me = myId();
  if (!me) throw new Error('You are signed out');
  let sent = 0;
  for (const target of targetIds) {
    const conv = get().conversations[target];
    if (!conv?.can_send) continue;
    const attachments: Attachment[] = [];
    for (const a of msg.attachments) {
      const ext = a.path.split('.').pop() || 'bin';
      const base = `${target}/${me}/${uuid()}`;
      const copy: Attachment = { ...a, path: `${base}.${ext}` };
      await copyObject(BUCKETS.chat, a.path, copy.path);
      if (a.poster) {
        copy.poster = `${base}.poster.jpg`;
        await copyObject(BUCKETS.chat, a.poster, copy.poster).catch(() => {
          copy.poster = null;
        });
      }
      attachments.push(copy);
    }
    const { data, error } = await supabase
      .from('messages')
      .insert({ id: uuid(), conversation_id: target, sender_id: me, body: msg.body, attachments, forwarded: true })
      .select()
      .single();
    if (error) throw new Error(sendError(error));
    ingest(target, [data as Message]);
    bumpConversation(normalize(data as Message));
    alertOthers(target, (data as Message).id);
    sent += 1;
  }
  return sent;
}

/* ------------------------------------------------------------------ */
/* creating chats & groups                                              */
/* ------------------------------------------------------------------ */

export function findDirectWith(userId: string): Conversation | undefined {
  return Object.values(get().conversations).find((c) => c.type === 'direct' && c.member_ids.length === 2 && c.member_ids.includes(userId));
}

export async function openDirectWith(userId: string): Promise<string> {
  const existing = findDirectWith(userId);
  if (existing) return existing.id;
  const { data, error } = await supabase.rpc('get_or_create_direct', { p_other: userId });
  if (error) throw error;
  await loadConversations();
  return data as string;
}

/* "My files": a group with only you in it, for moving files between your phone and laptop */

export const MY_FILES_TITLE = 'My files';
const MY_FILES_NOTE = 'Only you can see this. Send files here from your phone and open them on your laptop, or the other way round.';

/** Your own space ("You" in the chat list): a group with only you in it. */
export function isSelfSpace(c: Conversation | undefined, me: string | null = myId()): boolean {
  return Boolean(
    c &&
      me &&
      c.type === 'group' &&
      c.created_by === me &&
      c.my_state === 'active' &&
      c.member_ids.length === 1 &&
      c.member_ids[0] === me &&
      (c.description === MY_FILES_NOTE || c.title === MY_FILES_TITLE),
  );
}

export function findMyFiles(): Conversation | undefined {
  const me = myId();
  if (!me) return undefined;
  return Object.values(get().conversations).find((c) => isSelfSpace(c, me));
}

let myFilesOpening: Promise<string> | null = null;

/** Open your "My files" space, creating it the first time (on whichever device you use first). */
export function openMyFiles(): Promise<string> {
  myFilesOpening ??= (async () => {
    try {
      let existing = get().loaded && !get().loadError ? findMyFiles() : undefined;
      if (!existing) {
        // the list may be the copy saved on this device: ask the server before creating a second one
        await loadConversations();
        if (get().loadError) throw new Error(get().loadError ?? 'Could not load chats');
        existing = findMyFiles();
      }
      if (existing) return existing.id;
      const { data, error } = await supabase.rpc('create_group', {
        p_title: MY_FILES_TITLE,
        p_member_ids: [],
        p_description: MY_FILES_NOTE,
        p_avatar_path: null,
      });
      if (error) throw error;
      await loadConversations();
      return data as string;
    } finally {
      myFilesOpening = null;
    }
  })();
  return myFilesOpening;
}

export async function uploadGroupPhoto(file: File): Promise<string> {
  const me = myId();
  if (!me) throw new Error('Not signed in');
  const blob = await prepareAvatar(file);
  const path = `${me}/group-${uuid()}.${blob.type === 'image/webp' ? 'webp' : 'jpg'}`;
  await uploadObject(BUCKETS.avatars, path, blob, blob.type);
  return path;
}

export async function createGroup(title: string, memberIds: string[], photo?: File | null): Promise<string> {
  const avatarPath = photo ? await uploadGroupPhoto(photo) : null;
  const { data, error } = await supabase.rpc('create_group', {
    p_title: title,
    p_member_ids: memberIds,
    p_description: null,
    p_avatar_path: avatarPath,
  });
  if (error) throw error;
  await loadConversations();
  return data as string;
}

export async function updateGroup(convId: string, title: string, description: string | null, avatarPath: string | null) {
  const { error } = await supabase.rpc('update_group', {
    p_conv: convId,
    p_title: title,
    p_description: description,
    p_avatar_path: avatarPath,
  });
  if (error) throw error;
  patchConversation(convId, { title: title.trim(), description: description?.trim() || null, avatar_path: avatarPath });
}

export async function addGroupMembers(convId: string, ids: string[]) {
  const { error } = await supabase.rpc('add_group_members', { p_conv: convId, p_member_ids: ids });
  if (error) throw error;
  await Promise.all([loadMembers(convId), loadConversations()]);
}

export async function removeGroupMember(convId: string, userId: string) {
  const { error } = await supabase.rpc('remove_group_member', { p_conv: convId, p_user: userId });
  if (error) throw error;
  if (userId === myId()) dropConversation(convId);
  else await Promise.all([loadMembers(convId), loadConversations()]);
}

export async function setGroupRole(convId: string, userId: string, role: 'admin' | 'member') {
  const { error } = await supabase.rpc('set_group_role', { p_conv: convId, p_user: userId, p_role: role });
  if (error) throw error;
  await loadMembers(convId);
}

function dropConversation(convId: string) {
  set((s) => {
    const conversations = { ...s.conversations };
    const messages = { ...s.messages };
    const members = { ...s.members };
    delete conversations[convId];
    delete messages[convId];
    delete members[convId];
    return { conversations, messages, members };
  });
}

/** Messages that have photos/videos/files, newest first (for the chat info panel). */
export async function fetchSharedAttachments(convId: string): Promise<Message[]> {
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', convId)
    .eq('has_attachments', true)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(120);
  if (error) throw error;
  return ((data ?? []) as Message[]).map(normalize);
}

/* ------------------------------------------------------------------ */
/* realtime                                                             */
/* ------------------------------------------------------------------ */

/** One gentle heads-up per new request (no sound for every message in it). */
const announcedRequests = new Set<string>();
function notifyRequest(conv: Conversation) {
  if (announcedRequests.has(conv.id)) return;
  announcedRequests.add(conv.id);
  const from = profileName(conv.invited_by);
  const text = conv.type === 'group' ? `${from} invited you to ${conv.title ?? 'a group'}` : `${from} sent you a message request`;
  toast(text);
  announceNotice({
    tag: `req-${conv.id}`,
    title: conv.type === 'group' ? 'Group invite' : 'Message request',
    body: text,
    url: `/chats/${conv.id}`,
    icon: avatarUrl(useTeam.getState().profiles[conv.invited_by ?? '']?.avatar_path),
  });
}

function notifyIncoming(row: Message, conv: Conversation | undefined) {
  if (row.kind === 'system' || row.deleted_at) return;
  const sender = useTeam.getState().profiles[row.sender_id ?? ''];
  const senderName = sender?.full_name ?? profileName(row.sender_id);
  const group = conv?.type === 'group';
  announceMessage({
    conv: row.conversation_id,
    id: row.id,
    chat: group ? conv?.title || 'Group' : senderName,
    sender: senderName,
    senderId: row.sender_id,
    group,
    text: notificationText(row),
    icon: avatarUrl(sender?.avatar_path),
  });
}

export function handleMessageInsert(raw: Message) {
  const row = normalize(raw);
  const me = myId();
  const s = get();
  const convId = row.conversation_id;
  if (s.messages[convId]) ingest(convId, [row]);
  clearTyping(convId, row.sender_id ?? '');

  const conv = s.conversations[convId];
  const mine = row.sender_id === me;
  if (!conv) {
    void loadConversations();
    if (!mine) notifyIncoming(row, undefined);
    return;
  }
  // already in the chat list (the server counted it) or already read on this device
  const known = tsKey(row.created_at) <= (serverLastAt.get(convId) ?? 0) || readHere(convId, row.created_at);
  noteServerTime(convId, row.created_at);
  bumpConversation(row);
  if (mine || row.kind === 'system' || known) return;
  if (conv.my_state === 'pending') {
    // a message request: counted, but no sound and no read receipt (it did reach me, though)
    patchConversation(convId, { unread_count: (get().conversations[convId]?.unread_count ?? 0) + 1 });
    markDelivered();
    notifyRequest(conv);
    return;
  }
  const viewing = s.activeId === convId && appIsVisible();
  if (viewing) {
    markRead(convId); // also counts as delivered
  } else {
    markDelivered();
    patchConversation(convId, { unread_count: (get().conversations[convId]?.unread_count ?? 0) + 1 });
    if (!conv.muted) notifyIncoming(row, conv);
  }
}

export function handleMessageUpdate(raw: Message) {
  const row = normalize(raw);
  const s = get();
  if (s.messages[row.conversation_id]) ingest(row.conversation_id, [row]);
  if (s.extra[row.id]) set((st) => ({ extra: { ...st.extra, [row.id]: row } }));
  const c = s.conversations[row.conversation_id];
  if (c && tsKey(c.last_message_at) === row._t) {
    const p = previewOf(row);
    patchConversation(c.id, { last_message_preview: p.text, last_message_kind: p.kind });
  }
}

export function handleMemberEvent(type: 'INSERT' | 'UPDATE' | 'DELETE', row: Partial<Member>) {
  const me = myId();
  const convId = row.conversation_id;
  if (!convId) return;
  const s = get();
  const conv = s.conversations[convId];

  if (type === 'DELETE') {
    if (!conv) return;
    if (row.user_id === me) {
      dropConversation(convId);
      return;
    }
    patchConversation(convId, { member_ids: conv.member_ids.filter((id) => id !== row.user_id) });
    if (s.members[convId]) {
      set((st) => ({ members: { ...st.members, [convId]: (st.members[convId] ?? []).filter((m) => m.user_id !== row.user_id) } }));
    }
    return;
  }

  if (type === 'INSERT') {
    if (row.user_id === me || !conv) {
      void loadConversations().then(() => {
        const added = get().conversations[convId];
        if (row.user_id === me && added && isVisibleRequest(added)) notifyRequest(added);
      });
      return;
    }
    if (row.user_id && !conv.member_ids.includes(row.user_id)) {
      patchConversation(convId, { member_ids: [...conv.member_ids, row.user_id] });
    }
    // someone was invited (private account) — show them as "Invited" until they accept
    if (row.user_id && row.state === 'pending' && !conv.pending_ids.includes(row.user_id)) {
      patchConversation(convId, { pending_ids: [...get().conversations[convId].pending_ids, row.user_id] });
    }
  }

  if (s.members[convId] && row.user_id) {
    set((st) => {
      const list = (st.members[convId] ?? []).filter((m) => m.user_id !== row.user_id);
      return { members: { ...st.members, [convId]: [...list, row as Member] } };
    });
  }

  // someone else answered a request / invite (read receipts also arrive here, so only react to state changes)
  if (type === 'UPDATE' && row.user_id !== me && conv && row.state) {
    if (conv.type === 'direct' && row.state !== conv.peer_state) {
      void loadConversations();
    } else if (conv.type === 'group' && row.state === 'active' && row.user_id && conv.pending_ids.includes(row.user_id)) {
      patchConversation(convId, { pending_ids: conv.pending_ids.filter((id) => id !== row.user_id) });
    }
  }

  if (type === 'UPDATE' && row.user_id === me && conv) {
    if (row.state === 'declined') {
      dropConversation(convId);
      return;
    }
    if (row.state && row.state !== conv.my_state) {
      void loadConversations(); // answered on another device
      return;
    }
    const patch: Partial<Conversation> = {};
    if (row.muted !== undefined) patch.muted = row.muted;
    if (row.pinned !== undefined) patch.pinned = row.pinned;
    if (row.role) patch.my_role = row.role;
    if (row.last_delivered_at) patch.last_delivered_at = row.last_delivered_at;
    if (row.last_read_at) {
      patch.last_read_at = row.last_read_at;
      // read on another device
      if (tsKey(row.last_read_at) >= tsKey(conv.last_message_at)) {
        patch.unread_count = 0;
        void clearNotifications(convId);
      }
    }
    patchConversation(convId, patch);
  }
}

export function handleConversationUpdate(row: Partial<Conversation> & { id: string }) {
  const c = get().conversations[row.id];
  if (!c) return;
  const blockKey = (v: string | null | undefined) => (v ? tsKey(v) : 0);
  if (row.block_changed_at !== undefined && blockKey(row.block_changed_at) !== blockKey(c.block_changed_at)) {
    // someone blocked or unblocked: who may send changed
    patchConversation(row.id, { block_changed_at: row.block_changed_at ?? null });
    void loadConversations();
  }
  const patch: Partial<Conversation> = {
    title: row.title ?? null,
    description: row.description ?? null,
    avatar_path: row.avatar_path ?? null,
    pinned_message_id: row.pinned_message_id ?? null,
    pinned_by: row.pinned_by ?? null,
    pinned_at: row.pinned_at ?? null,
  };
  if (row.last_message_at && tsKey(row.last_message_at) >= tsKey(c.last_message_at)) {
    patch.last_message_at = row.last_message_at;
    patch.last_message_preview = row.last_message_preview ?? null;
    patch.last_message_kind = row.last_message_kind ?? null;
    patch.last_message_sender = row.last_message_sender ?? null;
  }
  patchConversation(row.id, patch);
}

const typingTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function handleTyping(convId: string, userId: string) {
  if (!userId || userId === myId()) return;
  set((s) => ({ typing: { ...s.typing, [convId]: { ...(s.typing[convId] ?? {}), [userId]: Date.now() + 4500 } } }));
  const key = `${convId}:${userId}`;
  const old = typingTimers.get(key);
  if (old) clearTimeout(old);
  typingTimers.set(
    key,
    setTimeout(() => {
      typingTimers.delete(key);
      clearTyping(convId, userId);
    }, 4600),
  );
}

/** ids of people typing right now in a conversation */
export function typingUserIds(map: Record<string, number> | undefined): string[] {
  if (!map) return [];
  const now = Date.now();
  return Object.entries(map)
    .filter(([, until]) => until > now)
    .map(([id]) => id);
}

export function clearTyping(convId: string, userId: string) {
  const t = get().typing[convId];
  if (!t || !t[userId]) return;
  set((s) => {
    const next = { ...(s.typing[convId] ?? {}) };
    delete next[userId];
    return { typing: { ...s.typing, [convId]: next } };
  });
}

/** After the connection was lost (or the tab slept): bring everything up to date. */
export async function resyncChat() {
  await loadConversations();
  const active = get().activeId;
  set((s) => ({
    messages: active && s.messages[active] ? { [active]: s.messages[active] } : {},
    hasMore: active && s.hasMore[active] !== undefined ? { [active]: s.hasMore[active] } : {},
  }));
  if (active) {
    try {
      await fetchNewer(active);
      await loadLatest(active);
    } catch {
      /* next resync will retry */
    }
    void loadMembers(active);
    if (appIsVisible()) markRead(active);
  }
}

export function totalUnread(conversations: Record<string, Conversation>): number {
  let n = 0;
  for (const c of Object.values(conversations)) if (!c.muted && c.my_state !== 'pending') n += c.unread_count;
  return n;
}
