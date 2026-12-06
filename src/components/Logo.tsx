import { APP_NAME } from '../lib/config';
import { cn } from '../lib/utils';

/** the speech bubble and the "hlo" inside it, in the icon's 512 × 512 space */
const BUBBLE =
  'M256 104C352 104 420 158 420 236S352 368 256 368C236 368 217 366 199 361C176 384 142 402 104 406C124 386 136 362 138 336C110 312 92 277 92 236C92 158 160 104 256 104Z';
const HLO = 'M141 170V302M141 264A30 30 0 0 1 201 264V302M252 170V302';

/**
 * The app mark: a speech bubble saying "hlo" on a rounded tile, in black and white. It inverts
 * with the theme (black tile on light screens, white tile on dark ones) so it never disappears
 * into the background. Same drawing as public/icon.svg.
 */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" className={cn('shrink-0', className)} aria-hidden="true">
      <rect width="512" height="512" rx="114" style={{ fill: 'var(--fc-brand)' }} />
      <path d={BUBBLE} style={{ fill: 'var(--fc-on-brand)' }} />
      <g fill="none" strokeWidth="30" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: 'var(--fc-brand)' }}>
        <path d={HLO} />
        <circle cx="337" cy="268" r="34" />
      </g>
    </svg>
  );
}

/** The app name; a two-part name like "SayHlo" gets its second half in the accent gradient. */
export function AppName({ className }: { className?: string }) {
  const parts = /^([A-Z][a-z]+)([A-Z]\w*)$/.exec(APP_NAME);
  return (
    <span className={cn('font-bold tracking-tight', className)}>
      {parts ? (
        <>
          {parts[1]}
          <span className="text-gradient">{parts[2]}</span>
        </>
      ) : (
        APP_NAME
      )}
    </span>
  );
}

/** Mark + app name. */
export function LogoWord({ className, size = 40 }: { className?: string; size?: number }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark size={size} />
      <AppName className="text-[1.35rem] leading-none" />
    </span>
  );
}
