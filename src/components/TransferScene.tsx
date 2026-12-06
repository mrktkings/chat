import type { CSSProperties } from 'react';
import { CircleCheck, FileSpreadsheet, FileText, FolderOpen, Image, Paperclip, SendHorizontal, type LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';

/*
 * The home page picture: files fly from a phone to a laptop, one after another, and land
 * in "My files". Pure HTML/CSS (keyframes live in index.css under "Home"). Every size is
 * in cqw, so the whole scene scales with its box. Decorative: hidden from screen readers.
 * With "reduce motion" on it is a still picture with the files already on the laptop.
 */

const FILES: Array<{ name: string; size: string; icon: LucideIcon; tone: string }> = [
  { name: 'Notes.pdf', size: '284 KB', icon: FileText, tone: 'bg-danger-soft text-danger' },
  { name: 'Team-lunch.jpg', size: '3.1 MB', icon: Image, tone: 'bg-away/15 text-away' },
  { name: 'Trip-plan.xlsx', size: '96 KB', icon: FileSpreadsheet, tone: 'bg-online/15 text-online' },
];

/** The site's own address, without "www.", for "open … on your phone" hints. */
export function siteHost(): string {
  if (typeof window === 'undefined') return '';
  return window.location.hostname.replace(/^www\./, '');
}

function FileBadge({ icon: Icon, tone }: { icon: LucideIcon; tone: string }) {
  return (
    <span className={cn('grid size-[3.6cqw] shrink-0 place-items-center rounded-[0.9cqw]', tone)}>
      <Icon className="size-[2.2cqw]" strokeWidth={2.2} />
    </span>
  );
}

const delay = (s: number): CSSProperties => ({ animationDelay: `${s}s` });

export function TransferScene({ className }: { className?: string }) {
  const host = siteHost();
  return (
    <div aria-hidden="true" className={cn('@container relative aspect-[16/10] w-full select-none', className)}>
      {/* the path the files take */}
      <svg viewBox="0 0 160 100" className="absolute inset-0 size-full overflow-visible">
        <path
          d="M28 46 Q 64 -28 100 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="0.7"
          strokeLinecap="round"
          strokeDasharray="2 2.4"
          className="home-dash text-brand-text opacity-50"
        />
      </svg>

      {/* laptop */}
      <div className="absolute left-[38%] top-[8%] w-[58%]">
        <div className="relative rounded-t-[2.4cqw] bg-[#1c1c20] p-[1cqw] pb-[1.4cqw] ring-1 ring-black/5 dark:ring-white/10">
          <span className="home-land pointer-events-none absolute inset-0 rounded-t-[2.4cqw]" />
          <div className="aspect-[16/10.4] overflow-hidden rounded-[1.2cqw] bg-surface">
            <div className="flex items-center gap-[0.7cqw] border-b border-line bg-surface-2 px-[1.6cqw] py-[1cqw]">
              <span className="size-[1.1cqw] rounded-full bg-[#e5484d]/70" />
              <span className="size-[1.1cqw] rounded-full bg-[#e8a317]/70" />
              <span className="size-[1.1cqw] rounded-full bg-[#22a559]/70" />
              <span className="ml-[1cqw] min-w-0 flex-1 truncate rounded-full bg-surface px-[1.4cqw] py-[0.25cqw] text-[1.8cqw] leading-tight text-ink-3">
                {host || 'your-app'}
              </span>
            </div>
            <div className="p-[2cqw]">
              <div className="flex items-center gap-[1cqw] text-[2.4cqw] font-semibold leading-none text-ink">
                <FolderOpen className="size-[2.8cqw] text-brand-text" /> My files
              </div>
              <ul className="mt-[1.6cqw] space-y-[1cqw]">
                {FILES.map((f, i) => (
                  <li
                    key={f.name}
                    className={cn(
                      `home-row-${i + 1}`,
                      'flex items-center gap-[1.2cqw] rounded-[1.2cqw] border border-line bg-surface px-[1.2cqw] py-[0.8cqw]',
                    )}
                  >
                    <FileBadge icon={f.icon} tone={f.tone} />
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-[2cqw] font-semibold text-ink">{f.name}</span>
                      <span className="block text-[1.6cqw] text-ink-3">{f.size}</span>
                    </span>
                    <CircleCheck className="size-[2.4cqw] text-online" />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <div className="relative -mx-[4%] h-[2.2cqw] rounded-b-[1.6cqw] bg-[#2a2a30] ring-1 ring-black/5 dark:bg-[#34343b] dark:ring-white/10">
          <span className="absolute left-1/2 top-0 h-[0.7cqw] w-[9cqw] -translate-x-1/2 rounded-b-[0.8cqw] bg-black/30" />
        </div>
      </div>

      {/* phone */}
      <div className="absolute left-[5%] top-[12%] h-[78%] w-[25%] rounded-[4.2cqw] bg-[#1c1c20] p-[1.1cqw] shadow-pop ring-1 ring-black/5 dark:ring-white/10">
        <div className="relative flex size-full flex-col overflow-hidden rounded-[3.3cqw] bg-surface">
          <span className="mx-auto mt-[1cqw] h-[1.2cqw] w-[8cqw] shrink-0 rounded-full bg-[#1c1c20]" />
          <div className="flex items-center gap-[1.2cqw] border-b border-line px-[1.8cqw] py-[1.3cqw]">
            <span className="grid size-[3.2cqw] place-items-center rounded-full bg-brand-soft text-brand-text">
              <FolderOpen className="size-[1.9cqw]" />
            </span>
            <span className="text-[1.9cqw] font-semibold leading-none text-ink">My files</span>
          </div>
          <div className="flex flex-1 flex-col justify-end gap-[1.1cqw] p-[1.8cqw]">
            <span className="h-[3.2cqw] w-[11cqw] rounded-[1.4cqw] rounded-bl-[0.4cqw] bg-surface-2" />
            <span className="ml-auto h-[3.2cqw] w-[9cqw] rounded-[1.4cqw] rounded-br-[0.4cqw] bg-brand/80" />
          </div>
          <div className="flex items-center gap-[1cqw] border-t border-line p-[1.3cqw]">
            <Paperclip className="size-[2.4cqw] shrink-0 text-ink-3" />
            <span className="h-[3cqw] min-w-0 flex-1 rounded-full bg-surface-2" />
            <span className="home-tap grid size-[3.6cqw] shrink-0 place-items-center rounded-full bg-brand text-on-brand">
              <SendHorizontal className="size-[2cqw]" />
            </span>
          </div>
        </div>
      </div>

      {/* the files in flight (start over the phone, land on the laptop) */}
      {FILES.map((f, i) => (
        <div key={f.name} className="absolute left-[17.5%] top-[46%] z-10">
          <div className="home-fly" style={delay(i * 2.2)}>
            <div className="home-fly-lift" style={delay(i * 2.2)}>
              <div className="flex -translate-x-1/2 -translate-y-1/2 items-center gap-[1cqw] whitespace-nowrap rounded-[1.6cqw] border border-line bg-surface px-[1.4cqw] py-[1cqw] shadow-pop">
                <FileBadge icon={f.icon} tone={f.tone} />
                <span className="text-[2cqw] font-semibold leading-none text-ink">{f.name}</span>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
