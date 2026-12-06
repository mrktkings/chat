import { useMemo, useState } from 'react';
import { Check, ChevronRight, Lock, Search, X } from 'lucide-react';
import { cn } from '../lib/utils';
import { myId } from '../stores/auth';
import { activeProfiles, matchesQuery, useTeam } from '../stores/team';
import { useBlocks } from '../stores/blocks';
import { Avatar } from './Avatar';

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search',
  autoFocus,
  className,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
  label?: string;
}) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-ink-3" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        autoFocus={autoFocus}
        data-autofocus={autoFocus || undefined}
        className="h-11 w-full rounded-xl border border-transparent bg-surface-2 pl-10 pr-10 text-base text-ink placeholder:text-ink-3 outline-none transition focus:border-brand-text focus:bg-surface md:text-[15px] [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function PeoplePicker({
  mode,
  selected = [],
  onPick,
  exclude = [],
  autoFocus,
  className,
  privateHint,
}: {
  mode: 'single' | 'multi';
  selected?: string[];
  onPick: (id: string) => void;
  exclude?: string[];
  autoFocus?: boolean;
  className?: string;
  /** shown under people with a private account, e.g. "They'll get a message request" */
  privateHint?: string;
}) {
  const profiles = useTeam((s) => s.profiles);
  const online = useTeam((s) => s.online);
  const blocked = useBlocks((s) => s.ids);
  const [q, setQ] = useState('');
  const me = myId();

  const list = useMemo(
    () =>
      activeProfiles(profiles)
        .filter((p) => p.id !== me && !exclude.includes(p.id) && !blocked[p.id] && matchesQuery(p, q))
        .sort((a, b) => Number(Boolean(online[b.id])) - Number(Boolean(online[a.id])) || a.full_name.localeCompare(b.full_name)),
    [profiles, online, q, me, exclude, blocked],
  );

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <SearchInput value={q} onChange={setQ} placeholder="Search by name, role or company" autoFocus={autoFocus} />
      <ul role="listbox" aria-multiselectable={mode === 'multi'} aria-label="People" className="-mx-2 mt-2 flex flex-col">
        {list.map((p) => {
          const isSelected = selected.includes(p.id);
          return (
            <li key={p.id}>
              <button
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => onPick(p.id)}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-surface-2"
              >
                <Avatar profile={p} size={42} online={Boolean(online[p.id])} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[15px] font-semibold text-ink">{p.full_name}</span>
                    {p.is_private && <Lock className="size-3.5 shrink-0 text-ink-3" aria-label="Private account" />}
                  </span>
                  <span className="block truncate text-[13px] text-ink-3">{[p.role, p.company].filter(Boolean).join(' · ') || `@${p.username}`}</span>
                  {p.is_private && privateHint && <span className="block truncate text-[12px] font-medium text-brand-text">{privateHint}</span>}
                </span>
                {mode === 'multi' ? (
                  <span
                    className={cn(
                      'grid size-6 shrink-0 place-items-center rounded-full border-2 transition-colors',
                      isSelected ? 'animate-pop-in border-transparent bg-brand-gradient text-on-brand' : 'border-line',
                    )}
                    aria-hidden="true"
                  >
                    {isSelected && <Check className="size-3.5" strokeWidth={3} />}
                  </span>
                ) : (
                  <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden="true" />
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {list.length === 0 && (
        <p className="py-10 text-center text-sm text-ink-3">
          {q ? 'No one matches your search' : 'No other members yet — invite your team to sign up!'}
        </p>
      )}
    </div>
  );
}

export function SelectedChips({ ids, onRemove }: { ids: string[]; onRemove: (id: string) => void }) {
  const profiles = useTeam((s) => s.profiles);
  if (ids.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {ids.map((id) => {
        const p = profiles[id];
        return (
          <span
            key={id}
            className="inline-flex animate-pop-in items-center gap-1.5 rounded-full bg-brand-soft py-1 pl-1 pr-1 text-sm font-medium text-brand-text"
          >
            <Avatar profile={p} size={22} />
            <span className="max-w-32 truncate">{p?.full_name ?? 'Unknown'}</span>
            <button
              type="button"
              onClick={() => onRemove(id)}
              aria-label={`Remove ${p?.full_name ?? ''}`}
              className="grid size-6 place-items-center rounded-full hover:bg-black/10"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          </span>
        );
      })}
    </div>
  );
}
