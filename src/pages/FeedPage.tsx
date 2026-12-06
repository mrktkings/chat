import { useEffect, useRef, useState } from 'react';
import { ArrowUp, ImagePlus, PenLine, Plus } from 'lucide-react';
import { firstName, plural } from '../lib/utils';
import { useAuth } from '../stores/auth';
import { loadPinned, loadPosts, useFeed } from '../stores/feed';
import type { Post } from '../types';
import { Avatar } from '../components/Avatar';
import { PostComposer } from '../components/feed/PostComposer';
import { PostList } from '../components/feed/PostList';
import { PostCard } from '../components/feed/PostCard';
import { FeedArt } from '../components/art';
import { TeamHighlights, TeamHighlightsStrip } from '../components/feed/TeamHighlights';
import { Button, EmptyState } from '../components/ui';

export default function FeedPage() {
  const me = useAuth((s) => s.profile);
  const fresh = useFeed((s) => s.fresh);
  const loaded = useFeed((s) => Boolean(s.lists.all?.loaded));
  const [composer, setComposer] = useState<{ open: boolean; files: File[] | null }>({ open: false, files: null });
  const quickInput = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedIds = useFeed((s) => s.pinned);
  const byId = useFeed((s) => s.byId);
  const pinned = pinnedIds.map((id) => byId[id]).filter((p): p is Post => Boolean(p));

  useEffect(() => {
    void loadPinned();
  }, []);

  const openComposer = (files: File[] | null = null) => setComposer({ open: true, files });

  const showNew = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    void loadPosts('all', true);
    void loadPinned();
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-line bg-surface pt-safe md:border-transparent md:bg-transparent">
        <div className="mx-auto flex h-16 max-w-[664px] items-center justify-between gap-3 px-3 sm:px-4 xl:max-w-[1016px]">
          <h1 className="font-display text-[1.75rem] font-bold tracking-tight text-ink">Feed</h1>
          <Button size="sm" onClick={() => openComposer()}>
            <Plus className="size-4" aria-hidden="true" /> New post
          </Button>
        </div>
      </header>

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        {fresh > 0 && loaded && (
          <div className="sticky top-3 z-10 flex h-0 justify-center">
            <button
              type="button"
              onClick={showNew}
              className="flex h-10 animate-pop-in items-center gap-2 rounded-full bg-brand-gradient px-4 text-sm font-semibold text-on-brand shadow-glow hover:brightness-110"
            >
              <ArrowUp className="size-4" aria-hidden="true" />
              {plural(fresh, 'new post')}
            </button>
          </div>
        )}

        <div className="mx-auto flex max-w-[664px] justify-center gap-6 px-3 pb-8 pt-3 sm:px-4 md:pt-1 xl:max-w-[1016px]">
          <div className="flex w-full min-w-0 max-w-[640px] flex-col gap-4">
            <div className="animate-rise rounded-3xl border border-line bg-surface p-3 shadow-soft sm:p-4">
              <div className="flex items-center gap-3">
                <Avatar profile={me} size={42} ring />
                <button
                  type="button"
                  onClick={() => openComposer()}
                  className="h-11 min-w-0 flex-1 truncate rounded-full bg-surface-2 px-4 text-left text-[15px] text-ink-3 transition-colors hover:bg-surface-3"
                >
                  What's new, {firstName(me?.full_name) || 'there'}?
                </button>
              </div>
              <div className="mt-3 flex gap-1 border-t border-line pt-2">
                <Button variant="ghost" size="sm" className="flex-1" onClick={() => quickInput.current?.click()}>
                  <span className="grid size-7 place-items-center rounded-full bg-[linear-gradient(135deg,#22d3ee,#3b82f6)] text-white">
                    <ImagePlus className="size-4" aria-hidden="true" />
                  </span>
                  Photo / video
                </Button>
                <Button variant="ghost" size="sm" className="flex-1" onClick={() => openComposer()}>
                  <span className="grid size-7 place-items-center rounded-full bg-[linear-gradient(135deg,#fb7185,#f97316)] text-white">
                    <PenLine className="size-4" aria-hidden="true" />
                  </span>
                  Write a post
                </Button>
              </div>
              <input
                ref={quickInput}
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = '';
                  if (files.length) openComposer(files);
                }}
              />
            </div>

            <div className="xl:hidden">
              <TeamHighlightsStrip />
            </div>

            {pinned.length > 0 && (
              <section aria-label="Pinned announcements" className="flex flex-col gap-3">
                {pinned.map((p) => (
                  <div key={p.id} className="animate-rise">
                    <PostCard post={p} />
                  </div>
                ))}
              </section>
            )}

            <PostList
              listKey="all"
              exclude={pinnedIds}
              empty={
                pinned.length > 0 ? (
                  <p className="py-6 text-center text-sm text-ink-3">No other posts yet.</p>
                ) : (
                  <EmptyState
                    art={<FeedArt />}
                    title="No posts yet"
                    body="Share an update, a photo from the office or a quick win — you choose who can see it."
                    action={
                      <Button onClick={() => openComposer()}>
                        <Plus className="size-4" aria-hidden="true" /> Create the first post
                      </Button>
                    }
                  />
                )
              }
            />
          </div>

          <aside className="hidden w-80 shrink-0 xl:block" aria-label="Team">
            <div className="sticky top-1">
              <TeamHighlights />
            </div>
          </aside>
        </div>
      </div>

      <PostComposer open={composer.open} initialFiles={composer.files} onClose={() => setComposer({ open: false, files: null })} />
    </div>
  );
}
