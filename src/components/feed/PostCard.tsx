import { memo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Heart, MessageSquare, MoreHorizontal, Pencil, Pin, PinOff, SendHorizontal, Trash2 } from 'lucide-react';
import { BUCKETS } from '../../lib/config';
import { formatLongDate, formatRelative } from '../../lib/time';
import { cn, firstName, plural } from '../../lib/utils';
import { useAuth } from '../../stores/auth';
import { addComment, deleteComment, deletePost, loadComments, pinPost, toggleLike, useFeed } from '../../stores/feed';
import { useTeam } from '../../stores/team';
import { toast, toastError } from '../../stores/toast';
import type { Comment, Post } from '../../types';
import { Avatar, gradientFor } from '../Avatar';
import { StarField } from '../art';
import { RichText } from '../chat/MessageBubble';
import { MediaGrid } from '../media';
import { IconButton, Spinner } from '../ui';
import { confirmDialog } from '../ui/Confirm';
import { Modal } from '../ui/Modal';
import { MenuItem, Popover, useMenu } from '../ui/Popover';
import { PostComposer, VisibilityTag } from './PostComposer';

function PostCardImpl({ post }: { post: Post }) {
  const me = useAuth((s) => s.profile);
  const author = useTeam((s) => s.profiles[post.author_id]);
  const online = useTeam((s) => Boolean(s.online[post.author_id]));
  const mine = post.author_id === me?.id;
  const canDelete = mine || Boolean(me?.is_admin);
  // admins can pin team-wide posts as announcements
  const canPin = Boolean(me?.is_admin) && post.visibility === 'everyone';
  const liked = me ? post.likes.includes(me.id) : false;
  const [showComments, setShowComments] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [likersOpen, setLikersOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [pop, setPop] = useState(false);
  const [burst, setBurst] = useState(0);
  const menu = useMenu();

  useEffect(() => {
    if (!burst) return;
    const t = setTimeout(() => setBurst(0), 950);
    return () => clearTimeout(t);
  }, [burst]);

  const body = post.body ?? '';
  const long = body.length > 480 || body.split('\n').length > 9;
  // a short text-only post gets a big colourful card (posts with links read better as normal text)
  const banner =
    post.media.length === 0 && body.trim().length > 0 && body.length <= 140 && body.split('\n').length <= 4 && !/https?:\/\//i.test(body);

  const like = () => {
    if (!liked) {
      setPop(true);
      setTimeout(() => setPop(false), 450);
    }
    void toggleLike(post);
  };

  // double-tap a photo: big heart, and like it (never un-likes)
  const likeFromPhoto = () => {
    setBurst((b) => b + 1);
    if (!liked) like();
  };

  const togglePin = async () => {
    menu.close();
    try {
      await pinPost(post, !post.pinned_at);
      toast(post.pinned_at ? 'Unpinned' : 'Pinned to the top of the feed', 'success');
    } catch (e) {
      toastError(e, 'Could not change the pin');
    }
  };

  const remove = async () => {
    menu.close();
    const ok = await confirmDialog({
      title: 'Delete this post?',
      body: 'The post, its photos and videos, likes and comments will be removed for everyone.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await deletePost(post);
      toast('Post deleted');
    } catch (e) {
      toastError(e, 'Could not delete the post');
    }
  };

  return (
    <article
      className={cn(
        'overflow-hidden rounded-3xl border bg-surface shadow-soft transition-shadow duration-200 hover:shadow-pop',
        post.pinned_at ? 'border-brand-text/40 shadow-glow' : 'border-line',
      )}
      aria-label={`Post by ${author?.full_name ?? 'someone'}`}
    >
      {post.pinned_at && (
        <div className="flex items-center gap-1.5 bg-brand-gradient px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
          <Pin className="size-3.5 rotate-45" aria-hidden="true" /> Pinned announcement
        </div>
      )}
      <header className="flex items-start gap-3 px-4 pt-4">
        <Link to={`/u/${post.author_id}`} className="shrink-0 rounded-full" aria-label={author?.full_name ?? 'Profile'}>
          <Avatar profile={author ?? { id: post.author_id, full_name: '?', avatar_path: null }} size={44} online={online} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link to={`/u/${post.author_id}`} className="block truncate text-[15px] font-semibold text-ink hover:underline">
            {author?.full_name ?? 'Unknown'}
          </Link>
          <p className="flex flex-wrap items-center gap-x-1.5 text-[13px] text-ink-3">
            {author?.role && <span className="max-w-48 truncate">{author.role}</span>}
            {author?.role && <span aria-hidden="true">·</span>}
            <time dateTime={post.created_at} title={formatLongDate(post.created_at)}>
              {formatRelative(post.created_at)}
            </time>
            <span aria-hidden="true">·</span>
            <VisibilityTag post={post} mine={mine} />
            {post.edited_at && (
              <>
                <span aria-hidden="true">·</span>
                <span>edited</span>
              </>
            )}
          </p>
        </div>
        {(canDelete || canPin) && (
          <IconButton label="Post options" size="sm" className="-mr-1.5 -mt-1" onClick={(e) => menu.toggle(e.currentTarget)}>
            <MoreHorizontal />
          </IconButton>
        )}
      </header>

      {body && banner ? (
        <div
          className="relative mx-4 mt-3 grid min-h-44 place-items-center overflow-hidden rounded-2xl px-6 py-10 text-center"
          style={gradientFor(post.id)}
        >
          <span aria-hidden="true" className="absolute inset-0 bg-black/15" />
          <StarField count={14} seed={post.id.length + 7} />
          <RichText
            text={body}
            className="relative font-display text-[1.45rem] font-semibold leading-snug text-white [text-shadow:0_2px_12px_rgb(0_0_0/0.3)] sm:text-[1.65rem]"
          />
        </div>
      ) : body ? (
        <div className="px-4 pt-3 text-[15px] leading-relaxed text-ink">
          <RichText text={body} className={cn(long && !expanded && 'line-clamp-[9]')} />
          {long && (
            <button type="button" onClick={() => setExpanded((x) => !x)} className="mt-1 block text-sm font-semibold text-ink-2 hover:text-ink">
              {expanded ? 'Show less' : 'See more'}
            </button>
          )}
        </div>
      ) : null}

      {post.media.length > 0 && (
        <div className="relative mt-3">
          <MediaGrid bucket={BUCKETS.feed} items={post.media} variant="feed" onDoubleTap={likeFromPhoto} />
          {burst > 0 && (
            <span key={burst} aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
              <span className="absolute size-28 animate-ping-soft rounded-full bg-like/30" />
              <Heart className="relative size-24 animate-heart fill-white text-white drop-shadow-[0_10px_28px_rgba(255,92,154,0.9)]" />
            </span>
          )}
        </div>
      )}

      {(post.likes.length > 0 || post.comment_count > 0) && (
        <div className="flex items-center justify-between gap-3 px-4 pt-3 text-[13px] text-ink-3">
          {post.likes.length > 0 ? (
            <button type="button" onClick={() => setLikersOpen(true)} className="flex min-w-0 items-center gap-1.5 hover:underline">
              <span className="grid size-5 place-items-center rounded-full bg-like text-white">
                <Heart className="size-3 fill-current" aria-hidden="true" />
              </span>
              <span className="truncate">
                <LikeSummary ids={post.likes} />
              </span>
            </button>
          ) : (
            <span />
          )}
          {post.comment_count > 0 && (
            <button type="button" onClick={() => setShowComments((x) => !x)} className="shrink-0 hover:underline">
              {plural(post.comment_count, 'comment')}
            </button>
          )}
        </div>
      )}

      <div className="mx-4 mt-3 flex border-t border-line py-1">
        <button
          type="button"
          onClick={like}
          aria-pressed={liked}
          className={cn(
            'flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors hover:bg-surface-2',
            liked ? 'bg-like/10 text-like hover:bg-like/15' : 'text-ink-2',
          )}
        >
          <Heart className={cn('size-[18px]', liked && 'fill-current', pop && 'animate-like-pop')} aria-hidden="true" />
          {liked ? 'Liked' : 'Like'}
        </button>
        <button
          type="button"
          onClick={() => setShowComments((x) => !x)}
          aria-expanded={showComments}
          className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-ink-2 transition-colors hover:bg-surface-2"
        >
          <MessageSquare className="size-[18px]" aria-hidden="true" />
          Comment
        </button>
      </div>

      {showComments && <Comments post={post} />}

      <Popover anchor={menu.anchor} open={menu.open} onClose={menu.close} label="Post options">
        {canPin && (
          <MenuItem icon={post.pinned_at ? <PinOff /> : <Pin />} onClick={() => void togglePin()}>
            {post.pinned_at ? 'Unpin from top' : 'Pin to top of feed'}
          </MenuItem>
        )}
        {mine && (
          <MenuItem
            icon={<Pencil />}
            onClick={() => {
              menu.close();
              setEditOpen(true);
            }}
          >
            Edit post
          </MenuItem>
        )}
        {canDelete && (
          <MenuItem danger icon={<Trash2 />} onClick={() => void remove()}>
            Delete post
          </MenuItem>
        )}
      </Popover>

      {mine && <PostComposer open={editOpen} onClose={() => setEditOpen(false)} editing={post} />}
      <LikersModal ids={post.likes} open={likersOpen} onClose={() => setLikersOpen(false)} />
    </article>
  );
}

export const PostCard = memo(PostCardImpl);

function LikeSummary({ ids }: { ids: string[] }) {
  const me = useAuth((s) => s.profile?.id);
  const profiles = useTeam((s) => s.profiles);
  const youLiked = me ? ids.includes(me) : false;
  const others = ids.filter((id) => id !== me);
  const firstOther = others[0] ? (profiles[others[0]]?.full_name ?? 'Someone') : null;
  if (youLiked && others.length === 0) return <>You</>;
  if (youLiked) return <>You and {plural(others.length, 'other')}</>;
  if (others.length === 1) return <>{firstOther}</>;
  return (
    <>
      {firstOther} and {plural(others.length - 1, 'other')}
    </>
  );
}

function LikersModal({ ids, open, onClose }: { ids: string[]; open: boolean; onClose: () => void }) {
  const profiles = useTeam((s) => s.profiles);
  return (
    <Modal open={open} onClose={onClose} title={`Liked by ${plural(ids.length, 'person', 'people')}`} size="sm">
      <ul className="-mx-2 flex flex-col">
        {ids.map((id) => {
          const p = profiles[id];
          return (
            <li key={id}>
              <Link to={`/u/${id}`} onClick={onClose} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
                <span className="relative">
                  <Avatar profile={p ?? { id, full_name: '?', avatar_path: null }} size={40} />
                  <span className="absolute -bottom-0.5 -right-0.5 grid size-4 place-items-center rounded-full bg-like text-white ring-2 ring-surface">
                    <Heart className="size-2.5 fill-current" aria-hidden="true" />
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold text-ink">{p?.full_name ?? 'Unknown'}</span>
                  <span className="block truncate text-[13px] text-ink-3">{[p?.role, p?.company].filter(Boolean).join(' · ')}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Comments                                                             */
/* ------------------------------------------------------------------ */

function Comments({ post }: { post: Post }) {
  const me = useAuth((s) => s.profile);
  const comments = useFeed((s) => s.comments[post.id]);
  const loading = useFeed((s) => s.commentsLoading[post.id]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    void loadComments(post.id);
    inputRef.current?.focus({ preventScroll: true });
  }, [post.id]);

  // auto-grow
  useEffect(() => {
    const ta = inputRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
  }, [text]);

  const submit = async () => {
    const value = text.trim();
    if (!value || busy) return;
    setBusy(true);
    try {
      await addComment(post.id, value);
      setText('');
    } catch (e) {
      toastError(e, 'Could not add the comment');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-line bg-surface-2/40 px-4 pb-4 pt-3">
      {comments === undefined && loading ? (
        <div className="flex justify-center py-3 text-ink-3">
          <Spinner label="Loading comments" />
        </div>
      ) : (
        comments &&
        comments.length > 0 && (
          <ul className="mb-3 flex flex-col gap-3">
            {comments.map((c) => (
              <CommentRow key={c.id} c={c} canDelete={c.author_id === me?.id || post.author_id === me?.id || Boolean(me?.is_admin)} />
            ))}
          </ul>
        )
      )}
      <div className="flex items-end gap-2">
        <Avatar profile={me} size={32} className="mb-1" />
        <div className="flex min-h-10 flex-1 items-end rounded-[20px] border border-line bg-surface pl-3.5 pr-1 focus-within:border-brand-text">
          <textarea
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={`Comment as ${firstName(me?.full_name) || 'you'}…`}
            aria-label="Write a comment"
            className="max-h-[140px] min-h-10 flex-1 resize-none bg-transparent py-[9px] text-base leading-[22px] text-ink placeholder:text-ink-3 outline-none md:text-[15px]"
          />
          <IconButton label="Send comment" size="sm" className="mb-0.5 text-brand-text" onClick={() => void submit()} disabled={!text.trim() || busy}>
            <SendHorizontal />
          </IconButton>
        </div>
      </div>
    </div>
  );
}

function CommentRow({ c, canDelete }: { c: Comment; canDelete: boolean }) {
  const author = useTeam((s) => s.profiles[c.author_id]);
  const remove = async () => {
    const ok = await confirmDialog({ title: 'Delete this comment?', confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    try {
      await deleteComment(c);
    } catch (e) {
      toastError(e, 'Could not delete the comment');
    }
  };
  return (
    <li className="flex gap-2">
      <Link to={`/u/${c.author_id}`} className="shrink-0 rounded-full">
        <Avatar profile={author ?? { id: c.author_id, full_name: '?', avatar_path: null }} size={32} />
      </Link>
      <div className="min-w-0">
        <div className="rounded-2xl bg-surface px-3 py-2 shadow-soft">
          <Link to={`/u/${c.author_id}`} className="block text-[13px] font-semibold text-ink hover:underline">
            {author?.full_name ?? 'Unknown'}
          </Link>
          <RichText text={c.body} className="text-[14px] leading-snug text-ink" />
        </div>
        <div className="mt-0.5 flex items-center gap-3 px-3 text-xs text-ink-3">
          <time dateTime={c.created_at} title={formatLongDate(c.created_at)}>
            {formatRelative(c.created_at)}
          </time>
          {canDelete && (
            <button type="button" onClick={() => void remove()} className="-my-1.5 rounded px-1 py-1.5 font-semibold hover:text-danger">
              Delete
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
