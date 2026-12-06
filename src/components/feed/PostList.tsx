import { useEffect, useRef, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { loadPosts, useFeed } from '../../stores/feed';
import type { Post } from '../../types';
import { Button, EmptyState, Skeleton, Spinner } from '../ui';
import { PostCard } from './PostCard';

/** A list of posts ("all" = team feed, "user:<id>" = someone's posts) with infinite scroll. */
export function PostList({ listKey, empty, exclude }: { listKey: string; empty: ReactNode; exclude?: string[] }) {
  const list = useFeed((s) => s.lists[listKey]);
  const byId = useFeed((s) => s.byId);
  const sentinel = useRef<HTMLDivElement>(null);
  const count = list?.ids.length ?? 0;

  useEffect(() => {
    const l = useFeed.getState().lists[listKey];
    if (!l?.loaded) void loadPosts(listKey, true);
  }, [listKey]);

  // load the next page when the end of the list comes close
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        const l = useFeed.getState().lists[listKey];
        if (l?.loaded && l.hasMore && !l.loading && !l.error) void loadPosts(listKey);
      },
      { rootMargin: '800px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [listKey, count, list?.hasMore, list?.loaded]);

  if (!list || (!list.loaded && list.loading) || (!list.loaded && !list.error)) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-3xl border border-line bg-surface p-4 shadow-soft">
            <div className="flex items-center gap-3">
              <Skeleton className="size-11 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
            <Skeleton className="mt-4 h-3.5 w-full" />
            <Skeleton className="mt-2 h-3.5 w-2/3" />
            <Skeleton className="mt-4 h-56 w-full rounded-2xl" />
          </div>
        ))}
      </div>
    );
  }

  const posts = list.ids.map((id) => byId[id]).filter((p): p is Post => Boolean(p) && !exclude?.includes(p.id));

  if (list.error && posts.length === 0) {
    return (
      <EmptyState
        icon={<RefreshCw />}
        title="Couldn't load posts"
        body={list.error}
        action={
          <Button variant="secondary" onClick={() => void loadPosts(listKey, true)}>
            Try again
          </Button>
        }
      />
    );
  }

  if (posts.length === 0) return <>{empty}</>;

  return (
    <div className="flex flex-col gap-4">
      {posts.map((p, i) => (
        <div key={p.id} className="animate-rise" style={{ animationDelay: `${Math.min(i, 4) * 60}ms` }}>
          <PostCard post={p} />
        </div>
      ))}
      <div ref={sentinel} aria-hidden="true" className="h-px" />
      {list.loading && (
        <div className="flex justify-center py-4 text-ink-3">
          <Spinner label="Loading more posts" />
        </div>
      )}
      {list.error && posts.length > 0 && (
        <div className="flex justify-center py-2">
          <Button variant="secondary" size="sm" onClick={() => void loadPosts(listKey)}>
            <RefreshCw className="size-4" aria-hidden="true" /> Load more
          </Button>
        </div>
      )}
      {!list.hasMore && !list.loading && (
        <p className="flex items-center justify-center gap-2 py-4 text-center text-sm text-ink-3">
          <span className="h-px w-10 bg-line" aria-hidden="true" />
          You're all caught up
          <span className="h-px w-10 bg-line" aria-hidden="true" />
        </p>
      )}
    </div>
  );
}
