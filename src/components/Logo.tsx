import { APP_NAME } from '../lib/config';
import { cn } from '../lib/utils';

/** The app mark: a speech bubble on a tile in the accent colour. */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={cn('shrink-0', className)} aria-hidden="true">
      <rect width="64" height="64" rx="15" style={{ fill: 'var(--fc-brand)' }} />
      <path d="M22 16h18a10 10 0 0 1 10 10v8a10 10 0 0 1-10 10H30l-8 7v-7a10 10 0 0 1-10-10v-8a10 10 0 0 1 10-10z" fill="#fff" />
      <circle cx="22" cy="30" r="2.8" style={{ fill: 'var(--fc-brand)' }} />
      <circle cx="31" cy="30" r="2.8" style={{ fill: 'var(--fc-brand)' }} />
      <circle cx="40" cy="30" r="2.8" style={{ fill: 'var(--fc-brand)' }} />
    </svg>
  );
}

/** Mark + app name, for the welcome screen. */
export function LogoWord({ className, size = 40 }: { className?: string; size?: number }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={size} />
      <span className="text-[1.35rem] font-bold leading-none tracking-tight">{APP_NAME}</span>
    </span>
  );
}
