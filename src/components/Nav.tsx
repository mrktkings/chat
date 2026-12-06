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
  { to: '/people', label: 'People', icon: Users },
];

function NavBadge({ kind, unread, requests, fresh }: { kind?: 'chats' | 'fresh'; unread: number; requests: number; fresh: number }) {
  if (kind === 'chats' && unread + requests > 0) {
    const n = unread + requests;
    return (
      <span className="absolute -right-2 -top-1.5 flex h-[18px] min-w-[18px] animate-pop-in items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-on-accent ring-2 ring-surface">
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
      <span className="absolute -right-1 -top-0.5 size-2.5 rounded-full bg-accent ring-2 ring-surface">
        <span className="absolute inset-0 animate-ping-soft rounded-full bg-accent" aria-hidden="true" />
        <span className="sr-only">new posts</span>
      </span>
    );
  }
  return null;
}

/** The icon "pill": a purple gradient with a glow when the tab is open. */
function Pill({ active, className, children }: { active: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        'relative grid place-items-center transition-[background-color,box-shadow,transform] duration-200',
        active ? 'bg-brand-gradient text-white shadow-glow' : 'group-hover:bg-surface-2',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function SideNav() {
  const { unread, requests, fresh } = useBadges();
  const me = useAuth((s) => s.profile);
  return (
    <nav
      aria-label="Main"
      className="relative hidden w-[88px] shrink-0 flex-col items-center overflow-hidden border-r border-line bg-surface py-4 md:flex"
    >
      {/* a soft purple glow behind the logo */}
      <span aria-hidden="true" className="pointer-events-none absolute -top-16 left-1/2 size-40 -translate-x-1/2 rounded-full bg-brand/25 blur-3xl" />
      <NavLink to="/home" className="relative mb-6 rounded-2xl transition-transform duration-200 hover:rotate-[-6deg] hover:scale-110" aria-label={`${APP_NAME} home`}>
        <LogoMark size={44} />
      </NavLink>
      <ul className="relative flex flex-1 flex-col items-center gap-2">
        {items.map(({ to, label, icon: Icon, badge }) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                cn(
                  'group flex w-[72px] flex-col items-center gap-1 rounded-2xl py-1.5 text-[11px] font-semibold transition-colors duration-150',
                  isActive ? 'text-ink' : 'text-ink-2 hover:text-ink',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Pill active={isActive} className="h-10 w-12 rounded-2xl">
                    <Icon className="size-[22px]" aria-hidden="true" strokeWidth={isActive ? 2.3 : 2} />
                    <NavBadge kind={badge} unread={unread} requests={requests} fresh={fresh} />
                  </Pill>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      <NavLink
        to="/settings"
        className={({ isActive }) =>
          cn(
            'group relative flex w-[72px] flex-col items-center gap-1 rounded-2xl py-1.5 text-[11px] font-semibold transition-colors',
            isActive ? 'text-ink' : 'text-ink-2 hover:text-ink',
          )
        }
      >
        {({ isActive }) => (
          <>
            <Pill active={isActive} className="h-10 w-12 rounded-2xl">
              <Settings className="size-5" aria-hidden="true" />
            </Pill>
            Settings
          </>
        )}
      </NavLink>
      <NavLink
        to={me ? `/u/${me.id}` : '/settings'}
        className="relative mt-3 rounded-full transition-transform duration-200 hover:scale-105"
        aria-label="My profile"
      >
        <Avatar profile={me} size={40} ring online presence={me?.presence === 'dnd' ? 'dnd' : me?.presence === 'away' ? 'away' : 'online'} />
      </NavLink>
    </nav>
  );
}

export function BottomNav() {
  const { unread, requests, fresh } = useBadges();
  const me = useAuth((s) => s.profile);
  return (
    <nav aria-label="Main" className="shrink-0 px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 md:hidden">
      <ul className="glass grid h-16 grid-cols-5 rounded-[1.4rem] border border-line shadow-pop">
        {items.map(({ to, label, icon: Icon, badge }) => (
          <li key={to}>
            <NavLink
              to={to}
              className={({ isActive }) =>
                cn('group flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', isActive ? 'text-ink' : 'text-ink-2')
              }
            >
              {({ isActive }) => (
                <>
                  <Pill active={isActive} className="h-8 w-12 rounded-full">
                    <Icon className="size-[21px]" aria-hidden="true" strokeWidth={isActive ? 2.3 : 2} />
                    <NavBadge kind={badge} unread={unread} requests={requests} fresh={fresh} />
                  </Pill>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
        <li>
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              cn('group flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', isActive ? 'text-ink' : 'text-ink-2')
            }
          >
            {({ isActive }) => (
              <>
                <Pill active={isActive} className="h-8 w-12 rounded-full">
                  <Avatar profile={me} size={24} />
                </Pill>
                You
              </>
            )}
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}
