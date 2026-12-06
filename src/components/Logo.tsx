import { useId } from 'react';
import { APP_NAME } from '../lib/config';
import { cn } from '../lib/utils';

/** The app mark: a tile in the theme gradient with a chat bubble, typing dots and a little sparkle. */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={cn('shrink-0', className)} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: 'var(--fc-grad-a)' }} />
          <stop offset="0.55" style={{ stopColor: 'var(--fc-grad-b)' }} />
          <stop offset="1" style={{ stopColor: 'var(--fc-grad-c)' }} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="18" fill={`url(#${id}-bg)`} />
      <path d="M35 14h10a8 8 0 0 1 8 8v5a8 8 0 0 1-8 8h-1v5l-5.5-5H35a8 8 0 0 1-8-8v-5a8 8 0 0 1 8-8z" fill="#fff" fillOpacity="0.3" />
      <path d="M18 23h17a10 10 0 0 1 10 10v5a10 10 0 0 1-10 10h-8.5l-7.5 6.5V48h-1a10 10 0 0 1-10-10v-5a10 10 0 0 1 10-10z" fill="#fff" />
      <circle cx="19.5" cy="35.5" r="2.6" style={{ fill: 'var(--fc-grad-a)' }} />
      <circle cx="26.5" cy="35.5" r="2.6" style={{ fill: 'var(--fc-grad-b)' }} />
      <circle cx="33.5" cy="35.5" r="2.6" style={{ fill: 'var(--fc-grad-c)' }} />
      <path d="M53 6Q54 11.2 59 12Q54 12.8 53 18Q52 12.8 47 12Q52 11.2 53 6Z" fill="#fff" />
    </svg>
  );
}

/** Mark + app name, for the welcome screen. */
export function LogoWord({ className, size = 40 }: { className?: string; size?: number }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={size} />
      <span className="font-display text-[1.6rem] font-semibold leading-none tracking-tight">{APP_NAME}</span>
    </span>
  );
}
