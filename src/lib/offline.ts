import type { Conversation, Message, Post, Profile } from '../types';
import { onSignOut, useAuth } from '../stores/auth';
import { loadLatest, useChat } from '../stores/chat';
import { loadPosts, useFeed } from '../stores/feed';
import { useTeam } from '../stores/team';
import { clearStorageCaches } from './storage';

/*
 * A copy of recent data kept on this device, so the app opens instantly instead of
 * loading everything again: your profile, the team list, your chats, the latest
 * messages of your recent chats and the first page of the feed.
 *
 * On start the copy is shown at once, then everything is refreshed from the server in
 * the background (the app already reloads chats and the team when it starts; this file
 * refreshes the feed, and the latest messages of a chat the first time it is opened).
 * The copy is per user and is deleted on sign-out. Files themselves are never stored
 * here: the browser caches those (see the saved signed links in storage.ts).
 */

const VERSION = 1;
const PREFIX = 'sayhlo-cache:';
const keyFor = (uid: string) => `${PREFIX}v${VERSION}:${uid}`;
const MAX_AGE_MS = 14 * 86_400_000; // older copies are ignored
const CHATS_WITH_MESSAGES = 15;
const MESSAGES_PER_CHAT = 40; // one page, so the first refresh replaces all of them

interface Snapshot {
  v: number;
  at: number;
  me: Profile;
  profiles: Profile[];
  conversations: Conversation[];
  messages: Record<string, Message[]>;
  posts: Post[];
  feedIds: string[];
  pinned: string[];
}

let started = false;
let hydratedFor: string | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** chats whose messages came from the copy: refreshed the first time they are opened */
const staleChats = new Set<string>();

function read(uid: string): Snapshot | null {
  try {
    const raw = localStorage.getItem(keyFor(uid));
    if (!raw) return null;
    const snap = JSON.parse(raw) as Snapshot;
    if (snap.v !== VERSION || Date.now() - snap.at > MAX_AGE_MS || snap.me?.id !== uid) return null;
    return snap;
  } catch {
    return null;
  }
}

/** Fill the stores from the copy, then show the app (before the server has answered). */
function hydrate(uid: string) {
  const snap = read(uid);
  if (!snap) return;

  if (!useTeam.getState().loaded) {
    useTeam.setState({ profiles: Object.fromEntries(snap.profiles.map((p) => [p.id, p])), loaded: true });
  }

  if (!useChat.getState().loaded) {
    useChat.setState((s) => ({
      conversations: Object.fromEntries(snap.conversations.map((c) => [c.id, c])),
      loaded: true,
      loadError: null,
      messages: { ...snap.messages, ...s.messages },
    }));
    for (const id of Object.keys(snap.messages)) staleChats.add(id);
  }

  if (!useFeed.getState().lists.all) {
    useFeed.setState((s) => ({
      byId: { ...Object.fromEntries(snap.posts.map((p) => [p.id, p])), ...s.byId },
      lists: { ...s.lists, all: { ids: snap.feedIds, hasMore: true, loading: false, loaded: true, error: null } },
      pinned: s.pinned.length ? s.pinned : snap.pinned,
    }));
    // the feed only loads when it has nothing, so refresh the copy now
    setTimeout(() => void loadPosts('all', true), 0);
  }

  if (!useAuth.getState().profile) {
    useAuth.setState({ status: 'signedIn', profile: snap.me, problem: snap.me.active ? null : 'inactive' });
  }
}

/** Drop local-only fields (sending state, upload progress …) before saving a message. */
function clean(m: Message): Message {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(m)) if (!k.startsWith('_')) out[k] = v;
  return out as unknown as Message;
}

function build(me: Profile): Snapshot {
  const chat = useChat.getState();
  const feed = useFeed.getState();
  const conversations = Object.values(chat.conversations);

  const messages: Record<string, Message[]> = {};
  conversations
    .filter((c) => (chat.messages[c.id]?.length ?? 0) > 0)
    .sort((a, b) => (a.last_message_at < b.last_message_at ? 1 : -1))
    .slice(0, CHATS_WITH_MESSAGES)
    .forEach((c) => {
      const list = chat.messages[c.id].filter((m) => !m._status).slice(-MESSAGES_PER_CHAT).map(clean);
      if (list.length) messages[c.id] = list;
    });

  const feedIds = (feed.lists.all?.ids ?? []).slice(0, 10);
  const posts = [...new Set([...feedIds, ...feed.pinned])].map((id) => feed.byId[id]).filter((p): p is Post => Boolean(p));

  return {
    v: VERSION,
    at: Date.now(),
    me,
    profiles: Object.values(useTeam.getState().profiles),
    conversations,
    messages,
    posts,
    feedIds: feedIds.filter((id) => feed.byId[id]),
    pinned: feed.pinned.filter((id) => feed.byId[id]),
  };
}

function save() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  const me = useAuth.getState().profile;
  // nothing worth saving until the chats and the team have loaded (from the server or the copy)
  if (!me || !useChat.getState().loaded || !useTeam.getState().loaded) return;
  const snap = build(me);
  try {
    localStorage.setItem(keyFor(me.id), JSON.stringify(snap));
  } catch {
    try {
      // storage full: keep the light parts
      localStorage.setItem(keyFor(me.id), JSON.stringify({ ...snap, messages: {} }));
    } catch {
      /* blocked: the app simply loads from the server */
    }
  }
}

function saveSoon() {
  if (!saveTimer) saveTimer = setTimeout(save, 2000);
}

function forgetAll() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  hydratedFor = null;
  staleChats.clear();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch {
    /* ignore */
  }
  clearStorageCaches();
}

/** Call once, before initAuth(). */
export function initOfflineCache() {
  if (started) return;
  started = true;

  // show the saved copy as soon as we know who is signed in (before their profile loads)
  useAuth.subscribe((s) => {
    const uid = s.session?.user.id;
    if (!uid || uid === hydratedFor) return;
    hydratedFor = uid;
    if (s.profile?.id !== uid) hydrate(uid);
  });

  // a chat shown from the copy: refresh its latest messages (edits, deletions, reactions) on first open
  useChat.subscribe((s, prev) => {
    const id = s.activeId;
    if (id && id !== prev.activeId && staleChats.delete(id)) void loadLatest(id).catch(() => undefined);
  });

  // keep the copy up to date
  useChat.subscribe((s, prev) => {
    if (s.conversations !== prev.conversations || s.messages !== prev.messages) saveSoon();
  });
  useFeed.subscribe((s, prev) => {
    if (s.byId !== prev.byId || s.lists !== prev.lists || s.pinned !== prev.pinned) saveSoon();
  });
  useTeam.subscribe((s, prev) => {
    if (s.profiles !== prev.profiles) saveSoon();
  });
  useAuth.subscribe((s, prev) => {
    if (s.profile !== prev.profile && s.profile) saveSoon();
  });

  // write right away when the app is hidden or closed (phones may kill it after that)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save();
  });
  window.addEventListener('pagehide', save);

  onSignOut(forgetAll);
}
