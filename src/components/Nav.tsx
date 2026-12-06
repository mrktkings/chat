import { NavLink } from 'react-router';
import { House, MessageCircle, Newspaper, Settings, Users, type LucideIcon } from 'lucide-react';
import { APP_NAME } from '../lib/config';
import { cn } from '../lib/utils';
import { useAuth } from '../stores/auth';
import { requestCount, totalUnread, useChat } from '../stores/chat';
import { useFeed } from '../stores/feed';
import { Avatar } from './Avatar';
import { LogoMark } from './Logo';

function useBadges() {
  const unread = useChat((s) => totalUnread(s.conversations));
  const requests = useChat((s) => requestCount(s.conversations));
  const fresh = useFeed((s) => s.fresh);
  return { unread, requests, fresh };
}

const items: Array<{
  to: string;
  label: string;
  icon: LucideIcon;
  badge?: 'chats' | 'fresh';
}> = [
  { to: '/home', label: 'Home', icon: House },
  { to: '/chats', label: 'Chats', icon: MessageCircle, badge: 'chats' },
  { to: '/feed', label: 'Feed', icon: Newspaper, badge: 'fresh' },
  { to: '/colleagues', label: 'Colleagues', icon: Users },
];

function NavBadge({ kind, unread, requests, fresh }: { kind?: 'chats' | 'fresh'; unread: number; requests: number; fresh: number }) {
  if (kind === 'chats' && unread + requests > 0) {
    const n = unread + requests;
    return (
      <span className="absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold text-on-accent ring-2 ring-surface">
        {n > 99 ? '99+' : n}
        <span className="sr-only">
          {' '}
          {unread > 0 && `unread messages`}
          {unread > 0 && requests > 0 && ' and '}
          {requests > 0 && `message requests`}
        </span>
      </span>
    );
  }
  if (kind === 'fresh' && fresh > 0) {
    return (
      <span className="absolute -right-1 -top-0.5 size-2 rounded-full bg-accent ring-2 ring-surface">
        <span className="sr-only">new posts</span>
      </span>
    );
  }
  return null;
}

export function SideNav() {
  const { unread, requests, fresh } = useBadges();
  const me = useAuth((s) => s.profile);
  // short screens (phones on their side): icons only, so everything fits without scrolling
  const railItem = (isActive: boolean) =>
    cn(
      'group flex w-[64px] flex-col items-center gap-1 whitespace-nowrap rounded-xl py-2 text-[11px] font-medium tracking-tight transition-colors duration-150 short:py-2.5',
      isActive ? 'bg-brand-soft text-brand-text' : 'text-ink-3 hover:bg-surface-2 hover:text-ink',
    );
  return (
    <nav
      aria-label="Main"
      className="no-scrollbar hidden w-[76px] shrink-0 flex-col items-center overflow-y-auto border-r border-line bg-surface py-3 short:py-2 md:flex"
    >
      <NavLink to="/home" className="mb-5 shrink-0 rounded-xl short:mb-2" aria-label={`${APP_NAME} home`}>
        <LogoMark size={36} className="short:size-8" />
      </NavLink>
      <ul className="flex flex-1 flex-col items-center gap-1">
        {items.map(({ to, label, icon: Icon, badge }) => (
          <li key={to}>
            <NavLink to={to} className={({ isActive }) => railItem(isActive)}>
              {({ isActive }) => (
                <>
                  <span className="relative">
                    <Icon className="size-[22px]" aria-hidden="true" strokeWidth={isActive ? 2.2 : 1.8} />
                    <NavBadge kind={badge} unread={unread} requests={requests} fresh={fresh} />
                  </span>
                  <span className="short:sr-only">{label}</span>
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      <NavLink to="/settings" className={({ isActive }) => cn(railItem(isActive), 'shrink-0')}>
        {({ isActive }) => (
          <>
            <Settings className="size-[22px]" aria-hidden="true" strokeWidth={isActive ? 2.2 : 1.8} />
            <span className="short:sr-only">Settings</span>
          </>
        )}
      </NavLink>
      <NavLink to={me ? `/u/${me.id}` : '/settings'} className="mt-3 shrink-0 rounded-full short:mt-2" aria-label="My profile">
        <Avatar profile={me} size={34} online presence={me?.presence === 'dnd' ? 'dnd' : me?.presence === 'away' ? 'away' : 'online'} />
      </NavLink>
    </nav>
  );
}

export function BottomNav() {
  const { unread, requests, fresh } = useBadges();
  const me = useAuth((s) => s.profile);
  const tab = (isActive: boolean) =>
    cn('flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', isActive ? 'text-brand-text' : 'text-ink-3');
  return (
    <nav aria-label="Main" className="shrink-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-5">
        {items.map(({ to, label, icon: Icon, badge }) => (
          <li key={to}>
            <NavLink to={to} className={({ isActive }) => tab(isActive)}>
              {({ isActive }) => (
                <>
                  <span className={cn('rounded-full px-4 py-1 transition-colors duration-150', isActive && 'bg-brand-soft')}>
                    <span className="relative block">
                      <Icon className="size-[22px]" aria-hidden="true" strokeWidth={isActive ? 2.2 : 1.8} />
                      <NavBadge kind={badge} unread={unread} requests={requests} fresh={fresh} />
                    </span>
                  </span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
        <li>
          <NavLink to="/settings" className={({ isActive }) => tab(isActive)}>
            {({ isActive }) => (
              <>
                <span className={cn('rounded-full', isActive && 'ring-2 ring-brand ring-offset-1 ring-offset-surface')}>
                  <Avatar profile={me} size={22} />
                </span>
                You
              </>
            )}
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}
