import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';
import { isTopLayer, popLayer, pushLayer } from './layers';

type Placement = 'bottom-start' | 'bottom-end' | 'top-start' | 'top-end';

export function Popover({
  anchor,
  open,
  onClose,
  children,
  placement = 'bottom-end',
  className,
  label,
  role = 'menu',
}: {
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  placement?: Placement;
  className?: string;
  label?: string;
  role?: 'menu' | 'dialog';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useLayoutEffect(() => {
    if (!open || !anchor || !ref.current) {
      setPos(null);
      return;
    }
    const a = anchor.getBoundingClientRect();
    const p = ref.current.getBoundingClientRect();
    const gap = 6;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let top = placement.startsWith('top') ? a.top - p.height - gap : a.bottom + gap;
    if (top + p.height > vh - 8) top = a.top - p.height - gap;
    if (top < 8) top = Math.min(a.bottom + gap, vh - p.height - 8);
    let left = placement.endsWith('end') ? a.right - p.width : a.left;
    left = Math.max(8, Math.min(left, vw - p.width - 8));
    setPos({ top: Math.max(8, top), left });
  }, [open, anchor, placement]);

  useEffect(() => {
    if (!open) return;
    const layer = pushLayer();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isTopLayer(layer)) {
        e.preventDefault();
        closeRef.current();
        anchor?.focus();
      }
    };
    const onResize = () => closeRef.current();
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      popLayer(layer);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open, anchor]);

  if (!open) return null;
  return createPortal(
    <div
      ref={ref}
      role={role}
      aria-label={label}
      style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      className={cn('z-[70] min-w-48 rounded-2xl border border-line bg-surface p-1.5 shadow-pop', pos ? 'animate-pop-in' : 'opacity-0', className)}
    >
      {children}
    </div>,
    document.body,
  );
}

export function MenuItem({
  icon,
  children,
  onClick,
  danger,
  disabled,
}: {
  icon?: ReactNode;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[15px] font-medium transition-colors duration-100 disabled:opacity-50 [&_svg]:size-[18px] [&_svg]:shrink-0',
        danger ? 'text-danger hover:bg-danger-soft' : 'text-ink hover:bg-surface-2',
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
    </button>
  );
}

/** Convenience: a button + menu pair. */
export function useMenu() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return {
    anchor,
    open: Boolean(anchor),
    toggle: (el: HTMLElement) => setAnchor((cur) => (cur ? null : el)),
    close: () => setAnchor(null),
  };
}
