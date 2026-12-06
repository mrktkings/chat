import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { dismissToast, useToasts } from '../../stores/toast';
import { cn } from '../../lib/utils';

export function Toaster() {
  const toasts = useToasts((s) => s.toasts);
  return (
    <div
      aria-live="polite"
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[90] flex flex-col items-center gap-2 px-3 md:bottom-6 md:items-end md:px-6"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            'glass pointer-events-auto flex w-full max-w-sm animate-pop-in items-center gap-3 rounded-2xl border py-2.5 pl-2.5 pr-3 text-sm text-ink shadow-pop',
            t.kind === 'error' ? 'border-danger/40' : 'border-line',
          )}
        >
          <span
            className={cn(
              'grid size-8 shrink-0 place-items-center rounded-xl',
              t.kind === 'success'
                ? 'bg-brand-gradient text-white'
                : t.kind === 'error'
                  ? 'bg-danger-soft text-danger'
                  : 'bg-brand-soft text-brand-text',
            )}
            aria-hidden="true"
          >
            {t.kind === 'success' ? (
              <CheckCircle2 className="size-[18px]" />
            ) : t.kind === 'error' ? (
              <XCircle className="size-[18px]" />
            ) : (
              <Info className="size-[18px]" />
            )}
          </span>
          <p className="min-w-0 flex-1 leading-snug">{t.text}</p>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            className="-m-1 rounded-full p-1 text-ink-3 hover:bg-surface-2 hover:text-ink"
            aria-label="Dismiss"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  );
}
