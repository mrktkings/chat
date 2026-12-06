import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';
import { IconButton } from './index';
import { FOCUSABLE, isTopLayer, popLayer, pushLayer } from './layers';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  /** false while something important is running (e.g. uploading) */
  dismissible?: boolean;
  /** remove the default padding around the body */
  bare?: boolean;
  className?: string;
  headerExtra?: ReactNode;
  /** draw no header (the content brings its own title and close button); `label` names the dialog */
  headerless?: boolean;
  label?: string;
}

const sizes = {
  sm: 'sm:max-w-sm',
  md: 'sm:max-w-md',
  lg: 'sm:max-w-lg',
  xl: 'sm:max-w-2xl',
  full: 'sm:max-w-5xl',
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  dismissible = true,
  bare,
  className,
  headerExtra,
  headerless,
  label,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const dismissRef = useRef(dismissible);
  dismissRef.current = dismissible;

  useEffect(() => {
    if (!open) return;
    const layer = pushLayer();
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const raf = requestAnimationFrame(() => {
      const target = panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel;
      target?.focus({ preventScroll: true });
    });

    const onKey = (e: KeyboardEvent) => {
      if (!isTopLayer(layer)) return;
      if (e.key === 'Escape') {
        if (dismissRef.current) {
          e.preventDefault();
          closeRef.current();
        }
        return;
      }
      if (e.key === 'Tab' && panel) {
        const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
        if (items.length === 0) {
          e.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
      popLayer(layer);
      if (previouslyFocused && document.contains(previouslyFocused)) previouslyFocused.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 animate-fade-in bg-scrim" onClick={() => dismissible && onClose()} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title && !headerless ? titleId : undefined}
        aria-label={headerless || !title ? label : undefined}
        tabIndex={-1}
        className={cn(
          'relative flex max-h-[92dvh] w-full animate-pop-in flex-col overflow-hidden rounded-t-[1.75rem] border border-line bg-surface shadow-pop outline-none sm:rounded-3xl',
          sizes[size],
          className,
        )}
      >
        {!headerless && (title || dismissible) && (
          <header className="flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-4 sm:pt-5">
            <div className="min-w-0 pt-1.5">
              {title && (
                <h2 id={titleId} className="text-lg font-semibold leading-tight text-ink">
                  {title}
                </h2>
              )}
              {description && <p className="mt-1 text-sm text-ink-2">{description}</p>}
            </div>
            <div className="flex items-center gap-1">
              {headerExtra}
              {dismissible && (
                <IconButton label="Close" onClick={onClose} className="-mr-2">
                  <X />
                </IconButton>
              )}
            </div>
          </header>
        )}
        <div className={cn('min-h-0 flex-1 overflow-y-auto scroll-thin', !bare && 'px-5 pb-5')}>{children}</div>
        {footer && <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-line px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
