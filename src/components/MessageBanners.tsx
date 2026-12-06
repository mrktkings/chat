import { useNavigate } from 'react-router';
import { X } from 'lucide-react';
import { dismissBanner, holdBanner, releaseBanner, useBanners, type Banner } from '../stores/banner';
import { UserAvatar } from './Avatar';

/** Pop-ups for messages that arrive in another chat while the app is in front. */
export function MessageBanners() {
  const list = useBanners((s) => s.list);
  if (list.length === 0) return null;
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(0.5rem+env(safe-area-inset-top))] z-[85] flex flex-col items-center gap-2 px-3 md:inset-x-auto md:right-5 md:top-5 md:items-end md:px-0"
    >
      {list.map((b) => (
        <BannerCard key={b.conv} banner={b} />
      ))}
    </div>
  );
}

function BannerCard({ banner: b }: { banner: Banner }) {
  const navigate = useNavigate();
  return (
    <div
      onMouseEnter={() => holdBanner(b.conv)}
      onMouseLeave={() => releaseBanner(b.conv)}
      className="pointer-events-auto flex w-full max-w-sm animate-pop-in items-start gap-1 rounded-2xl border border-line bg-surface p-1 shadow-pop"
    >
      <button
        type="button"
        onClick={() => {
          dismissBanner(b.conv);
          navigate(`/chats/${b.conv}`);
        }}
        className="flex min-w-0 flex-1 items-start gap-3 rounded-xl p-2 text-left transition-colors hover:bg-surface-2"
      >
        <UserAvatar userId={b.senderId} size={40} showOnline={false} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-[15px] font-semibold text-ink">{b.chat}</span>
            {b.count > 1 && <span className="shrink-0 text-xs font-semibold text-brand-text">{b.count} new</span>}
          </span>
          <span className="line-clamp-2 text-sm leading-snug text-ink-2">
            {b.group && <span className="font-medium text-ink">{b.sender}: </span>}
            {b.text}
          </span>
        </span>
      </button>
      <button
        type="button"
        onClick={() => dismissBanner(b.conv)}
        className="m-1 shrink-0 rounded-full p-1.5 text-ink-3 transition-colors hover:bg-surface-2 hover:text-ink"
        aria-label={`Dismiss message from ${b.sender}`}
      >
        <X className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
