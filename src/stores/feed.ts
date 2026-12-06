import { create } from 'zustand';
import { supabase, errorMessage } from '../lib/supabase';
import type { Comment, MediaItem, Post, Visibility } from '../types';
import { myId, onSignOut } from './auth';
import { toastError } from './toast';
import { uuid } from '../lib/utils';
import { BUCKETS } from '../lib/config';
import { removeObjects, setLocalPreview, uploadMany, type UploadJob } from '../lib/storage';
import type { PreparedFile } from '../lib/media';

interface ListState {
  ids: string[];
  hasMore: boolean;
  loading: boolean;
  loaded: boolean;
  error: string | null;
}

interface FeedState {
  byId: Record<string, Post>;
  /** "all" = the team feed, "user:<id>" = someone's profile */
  lists: Record<string, ListState>;
  /** posts by others that arrived since the feed was loaded */
  fresh: number;
  comments: Record<string, Comment[]>;
  commentsLoading: Record<string, boolean>;
  /** announcements pinned to the top of the feed by an admin (newest pin first) */
  pinned: string[];
}

const initialState = (): FeedState => ({ byId: {}, lists: {}, fresh: 0, comments: {}, commentsLoading: {}, pinned: [] });

export const useFeed = create<FeedState>(initialState);
const set = useFeed.setState;
const get = useFeed.getState;

onSignOut(() => set(initialState()));

const PAGE = 10;
const SELECT =
  'id, author_id, body, media, visibility, created_at, edited_at, pinned_at, likes:fc_post_likes(user_id), comment_count:fc_post_comments(count), audience:fc_post_audience(user_id)';

type Row = Omit<Post, 'likes' | 'comment_count' | 'audience'> & {
  likes?: { user_id: string }[] | null;
  comment_count?: { count: number }[] | null;
  audience?: { user_id: string }[] | null;
};

function normalizePost(row: Row): Post {
  return {
    id: row.id,
    author_id: row.author_id,
    body: row.body,
    media: Array.isArray(row.media) ? row.media : [],
    visibility: row.visibility,
    created_at: row.created_at,
    edited_at: row.edited_at,
    likes: (row.likes ?? []).map((l) => l.user_id),
    comment_count: row.comment_count?.[0]?.count ?? 0,
    audience: (row.audience ?? []).map((a) => a.user_id),
    pinned_at: row.pinned_at ?? null,
  };
}

function setList(key: string, patch: Partial<ListState>) {
  set((s) => {
    const cur = s.lists[key] ?? { ids: [], hasMore: true, loading: false, loaded: false, error: null };
    return { lists: { ...s.lists, [key]: { ...cur, ...patch } } };
  });
}

function patchPost(id: string, patch: Partial<Post>) {
  set((s) => (s.byId[id] ? { byId: { ...s.byId, [id]: { ...s.byId[id], ...patch } } } : {}));
}

function removeFromLists(id: string) {
  set((s) => {
    const lists: Record<string, ListState> = {};
    for (const [k, l] of Object.entries(s.lists)) lists[k] = { ...l, ids: l.ids.filter((x) => x !== id) };
    const byId = { ...s.byId };
    delete byId[id];
    return { lists, byId };
  });
}

function prepend(key: string, id: string) {
  set((s) => {
    const l = s.lists[key];
    if (!l || l.ids.includes(id)) return {};
    return { lists: { ...s.lists, [key]: { ...l, ids: [id, ...l.ids] } } };
  });
}

export async function loadPosts(key: string, reset = false) {
  const list = get().lists[key];
  if (list?.loading) return;
  if (!reset && list?.loaded && !list.hasMore) return;
  setList(key, { loading: true, error: null });
  try {
    let q = supabase.from('fc_posts').select(SELECT).order('created_at', { ascending: false }).limit(PAGE);
    if (key.startsWith('user:')) q = q.eq('author_id', key.slice(5));
    const lastId = !reset && list?.ids.length ? list.ids[list.ids.length - 1] : null;
    const last = lastId ? get().byId[lastId] : null;
    if (last) q = q.lt('created_at', last.created_at);
    const { data, error } = await q;
    if (error) throw error;
    const posts = ((data ?? []) as unknown as Row[]).map(normalizePost);
    set((s) => {
      const byId = { ...s.byId };
      for (const p of posts) byId[p.id] = p;
      const prevIds = reset ? [] : (s.lists[key]?.ids ?? []);
      const ids = [...prevIds, ...posts.map((p) => p.id).filter((id) => !prevIds.includes(id))];
      return {
        byId,
        lists: { ...s.lists, [key]: { ids, hasMore: posts.length === PAGE, loading: false, loaded: true, error: null } },
        fresh: key === 'all' && reset ? 0 : s.fresh,
      };
    });
  } catch (e) {
    setList(key, { loading: false, loaded: true, error: errorMessage(e, 'Could not load posts') });
  }
}

export async function loadPinned() {
  const { data, error } = await supabase
    .from('fc_posts')
    .select(SELECT)
    .not('pinned_at', 'is', null)
    .order('pinned_at', { ascending: false })
    .limit(5);
  if (error) return;
  const posts = ((data ?? []) as unknown as Row[]).map(normalizePost);
  set((s) => {
    const byId = { ...s.byId };
    for (const p of posts) byId[p.id] = p;
    return { byId, pinned: posts.map((p) => p.id) };
  });
}

/** Admins: pin an announcement (posts shared with everyone) to the top of the feed. */
export async function pinPost(post: Post, pin: boolean) {
  const { error } = await supabase.rpc('fc_pin_post', { p_post: post.id, p_pin: pin });
  if (error) throw error;
  patchPost(post.id, { pinned_at: pin ? new Date().toISOString() : null });
  await loadPinned();
}

export async function fetchPost(id: string): Promise<Post | null> {
  const { data, error } = await supabase.from('fc_posts').select(SELECT).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) {
    removeFromLists(id);
    return null;
  }
  const post = normalizePost(data as unknown as Row);
  set((s) => ({ byId: { ...s.byId, [post.id]: post } }));
  return post;
}

export interface NewPostInput {
  body: string;
  files: PreparedFile[];
  visibility: Visibility;
  audience: string[];
}

export async function createPost(input: NewPostInput, onProgress?: (p: number) => void): Promise<void> {
  const me = myId();
  if (!me) throw new Error('Not signed in');
  const postId = uuid();
  const jobs: UploadJob[] = [];
  const media: MediaItem[] = input.files.map((f) => {
    const base = `${me}/${postId}/${uuid()}`;
    const item: MediaItem = {
      path: `${base}.${f.ext}`,
      kind: f.kind === 'video' ? 'video' : 'image',
      mime: f.mime,
      size: f.size,
      name: f.name,
    };
    if (f.width) item.width = f.width;
    if (f.height) item.height = f.height;
    if (f.duration) item.duration = Math.round(f.duration * 10) / 10;
    jobs.push({ bucket: BUCKETS.feed, path: item.path, blob: f.blob, contentType: f.mime });
    if (f.previewUrl) setLocalPreview(item.path, f.previewUrl);
    if (f.poster) {
      item.poster = `${base}.poster.jpg`;
      jobs.push({ bucket: BUCKETS.feed, path: item.poster, blob: f.poster, contentType: 'image/jpeg' });
      if (f.posterUrl) setLocalPreview(item.poster, f.posterUrl);
    }
    return item;
  });

  if (jobs.length) await uploadMany(jobs, onProgress);

  const { error } = await supabase.rpc('fc_create_post', {
    p_id: postId,
    p_body: input.body,
    p_media: media,
    p_visibility: input.visibility,
    p_audience: input.visibility === 'selected' ? input.audience : [],
  });
  if (error) {
    void removeObjects(
      BUCKETS.feed,
      jobs.map((j) => j.path),
    );
    throw error;
  }
  const post = await fetchPost(postId).catch(() => null);
  if (post) {
    prepend('all', post.id);
    prepend(`user:${me}`, post.id);
  }
}

export async function updatePost(post: Post, body: string, visibility: Visibility, audience: string[]) {
  const { error } = await supabase.rpc('fc_update_post', {
    p_id: post.id,
    p_body: body,
    p_visibility: visibility,
    p_audience: visibility === 'selected' ? audience : [],
  });
  if (error) throw error;
  await fetchPost(post.id);
}

export async function deletePost(post: Post) {
  const { data, error } = await supabase.from('fc_posts').delete().eq('id', post.id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('You cannot delete this post');
  removeFromLists(post.id);
  set((s) => ({ pinned: s.pinned.filter((x) => x !== post.id) }));
  const paths = post.media.flatMap((m) => [m.path, m.poster ?? '']).filter(Boolean);
  void removeObjects(BUCKETS.feed, paths);
}

export async function toggleLike(post: Post) {
  const me = myId();
  if (!me) return;
  const liked = post.likes.includes(me);
  patchPost(post.id, { likes: liked ? post.likes.filter((id) => id !== me) : [...post.likes, me] });
  const { error } = liked
    ? await supabase.from('fc_post_likes').delete().eq('post_id', post.id).eq('user_id', me)
    : await supabase.from('fc_post_likes').insert({ post_id: post.id, user_id: me });
  if (error && error.code !== '23505') {
    patchPost(post.id, { likes: post.likes });
    toastError(error);
  }
}

export async function loadComments(postId: string) {
  if (get().commentsLoading[postId]) return;
  set((s) => ({ commentsLoading: { ...s.commentsLoading, [postId]: true } }));
  try {
    const { data, error } = await supabase
      .from('fc_post_comments')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: true })
      .limit(500);
    if (error) throw error;
    const list = (data ?? []) as Comment[];
    set((s) => ({ comments: { ...s.comments, [postId]: list } }));
    patchPost(postId, { comment_count: list.length });
  } catch (e) {
    toastError(e, 'Could not load comments');
  } finally {
    set((s) => ({ commentsLoading: { ...s.commentsLoading, [postId]: false } }));
  }
}

export async function addComment(postId: string, body: string) {
  const me = myId();
  const text = body.trim();
  if (!me || !text) return;
  const { data, error } = await supabase
    .from('fc_post_comments')
    .insert({ id: uuid(), post_id: postId, author_id: me, body: text })
    .select()
    .single();
  if (error) throw error;
  appendComment(data as Comment);
}

function appendComment(c: Comment) {
  const existing = get().comments[c.post_id];
  if (existing?.some((x) => x.id === c.id)) return;
  set((s) => ({ comments: { ...s.comments, [c.post_id]: [...(s.comments[c.post_id] ?? []), c] } }));
  const post = get().byId[c.post_id];
  if (post) patchPost(c.post_id, { comment_count: post.comment_count + 1 });
}

export async function deleteComment(c: Comment) {
  const { data, error } = await supabase.from('fc_post_comments').delete().eq('id', c.id).select('id');
  if (error) throw error;
  if (!data || data.length === 0) throw new Error('You cannot delete this comment');
  dropComment(c.id, c.post_id);
}

function dropComment(id: string, postId?: string) {
  const s = get();
  const pid = postId ?? Object.keys(s.comments).find((k) => s.comments[k].some((c) => c.id === id));
  if (!pid) return;
  const list = s.comments[pid];
  if (list && !list.some((c) => c.id === id)) return;
  set((st) => ({ comments: { ...st.comments, [pid]: (st.comments[pid] ?? []).filter((c) => c.id !== id) } }));
  const post = get().byId[pid];
  if (post) patchPost(pid, { comment_count: Math.max(0, post.comment_count - 1) });
}

/* realtime ---------------------------------------------------------- */

export function handlePostInsert(row: { id: string; author_id: string }) {
  if (row.author_id === myId() || get().byId[row.id]) return;
  set((s) => ({ fresh: s.fresh + 1 }));
}

export function handlePostUpdate(row: { id: string; pinned_at?: string | null }) {
  const s = get();
  const wasPinned = s.pinned.includes(row.id);
  if (row.pinned_at !== undefined && Boolean(row.pinned_at) !== wasPinned) {
    void loadPinned();
    return;
  }
  if (s.byId[row.id]) void fetchPost(row.id).catch(() => undefined);
}

export function handlePostDelete(row: { id?: string }) {
  if (row.id && get().byId[row.id]) removeFromLists(row.id);
  if (row.id && get().pinned.includes(row.id)) set((s) => ({ pinned: s.pinned.filter((x) => x !== row.id) }));
}

export function handleLikeEvent(type: 'INSERT' | 'DELETE', row: { post_id?: string; user_id?: string }) {
  if (!row.post_id || !row.user_id || row.user_id === myId()) return;
  const post = get().byId[row.post_id];
  if (!post) return;
  if (type === 'INSERT' && !post.likes.includes(row.user_id)) patchPost(post.id, { likes: [...post.likes, row.user_id] });
  if (type === 'DELETE' && post.likes.includes(row.user_id)) patchPost(post.id, { likes: post.likes.filter((id) => id !== row.user_id) });
}

export function handleCommentInsert(row: Comment) {
  if (get().comments[row.post_id]) appendComment(row);
  else {
    const post = get().byId[row.post_id];
    if (post) patchPost(row.post_id, { comment_count: post.comment_count + 1 });
  }
}

export function handleCommentDelete(row: { id?: string }) {
  if (row.id) dropComment(row.id);
}
