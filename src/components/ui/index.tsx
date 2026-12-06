import type { ComponentProps, ReactNode } from 'react';
import { useId } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { cn } from '../../lib/utils';

/* ------------------------------------------------------------------ */
/* Spinner                                                              */
/* ------------------------------------------------------------------ */

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span role={label ? 'status' : undefined} className="inline-flex items-center">
      <Loader2 className={cn('size-5 animate-spin', className)} aria-hidden="true" />
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}

export function PageSpinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex h-full min-h-40 w-full items-center justify-center text-ink-3">
      <Spinner className="size-6" label={label} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Buttons                                                              */
/* ------------------------------------------------------------------ */

type Variant = 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'danger-soft';
type Size = 'sm' | 'md' | 'lg';

const variantClass: Record<Variant, string> = {
  primary: 'bg-brand-gradient text-on-brand shadow-glow hover:brightness-110 active:brightness-95',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface-2 active:bg-surface-3',
  soft: 'bg-brand-soft text-brand-text hover:brightness-95 active:brightness-90',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink active:bg-surface-3',
  danger: 'bg-danger-fill text-white hover:bg-danger-fill-strong active:bg-danger-fill-strong',
  'danger-soft': 'bg-danger-soft text-danger hover:brightness-95 active:brightness-90',
};

/**
 * On touch screens, invisibly extend a small control's tap area to ~44px without changing how it looks.
 * Needs a positioned element; `relative` is added unless the caller already positions it.
 */
const HIT_Y = 'pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1';
const HIT_ALL = 'pointer-coarse:after:absolute pointer-coarse:after:-inset-1';
function positioned(className?: string) {
  return /(^|\s)(absolute|fixed|sticky)(\s|$)/.test(className ?? '') ? '' : 'relative';
}

const sizeClass: Record<Size, string> = {
  sm: `h-9 px-3 text-sm rounded-lg gap-1.5 ${HIT_Y}`,
  md: 'h-11 px-4 text-[15px] rounded-xl gap-2',
  lg: 'h-12 px-5 text-base rounded-xl gap-2',
};

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  block?: boolean;
}

export function Button({ variant = 'primary', size = 'md', loading, block, className, children, disabled, type = 'button', ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-[background-color,color,filter,opacity,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
        size === 'sm' && positioned(className),
        variantClass[variant],
        sizeClass[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {children}
    </button>
  );
}

export interface IconButtonProps extends ComponentProps<'button'> {
  label: string;
  size?: 'sm' | 'md' | 'lg';
  variant?: 'ghost' | 'soft' | 'primary' | 'secondary';
  active?: boolean;
}

const iconSize = {
  sm: `size-9 ${HIT_ALL}`,
  md: 'size-10 pointer-coarse:after:absolute pointer-coarse:after:-inset-0.5',
  lg: 'size-11',
};
const iconVariant = {
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink active:bg-surface-3',
  soft: 'bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink',
  primary: 'bg-brand-gradient text-on-brand shadow-glow hover:brightness-110',
  secondary: 'bg-surface text-ink-2 border border-line hover:bg-surface-2 hover:text-ink',
};

export function IconButton({ label, size = 'md', variant = 'ghost', active, className, children, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full transition-[background-color,color,filter,transform] duration-150 active:scale-95 disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-5',
        size !== 'lg' && positioned(className),
        iconSize[size],
        iconVariant[variant],
        active && 'bg-brand-soft text-brand-text hover:bg-brand-soft',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Form fields                                                          */
/* ------------------------------------------------------------------ */

const fieldBase =
  'w-full rounded-xl border bg-surface text-ink placeholder:text-ink-3 outline-none transition-[border-color,box-shadow] duration-150 focus:border-brand-text focus:ring-3 focus:ring-brand/20 disabled:opacity-60';

export function Input({ className, invalid, ...rest }: ComponentProps<'input'> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(fieldBase, 'h-11 px-3.5 text-base md:text-[15px]', invalid ? 'border-danger' : 'border-line', className)}
      {...rest}
    />
  );
}

export function Textarea({ className, invalid, ...rest }: ComponentProps<'textarea'> & { invalid?: boolean }) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={cn(
        fieldBase,
        'min-h-24 px-3.5 py-2.5 text-base md:text-[15px] leading-relaxed',
        invalid ? 'border-danger' : 'border-line',
        className,
      )}
      {...rest}
    />
  );
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  error?: string | null;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
        {required && (
          <span className="text-danger" aria-hidden="true">
            {' '}
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} className="flex items-start gap-1.5 text-[13px] text-danger" role="alert">
          <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : hint ? (
        <p className="text-[13px] text-ink-3">{hint}</p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Switch + segmented control                                           */
/* ------------------------------------------------------------------ */

export function Switch({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-[15px] font-medium text-ink">
          {label}
        </label>
        {description && <p className="text-[13px] text-ink-3">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2',
          checked ? 'bg-brand-gradient' : 'bg-surface-3',
        )}
      >
        <span
          className={cn(
            'inline-block size-5 rounded-full bg-white shadow transition-transform duration-200',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </button>
    </div>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
  invalid,
}: {
  value: T | null;
  onChange: (v: T) => void;
  options: SegmentOption<T>[];
  label: string;
  className?: string;
  invalid?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-invalid={invalid || undefined}
      className={cn('grid gap-1 rounded-xl border bg-surface-2 p-1', invalid ? 'border-danger' : 'border-line', className)}
      style={{
        gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
      }}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors duration-150 [&_svg]:size-4 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-1',
              selected ? 'bg-surface text-brand-text shadow-sm ring-1 ring-brand/35' : 'text-ink-2 hover:text-ink',
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Misc                                                                 */
/* ------------------------------------------------------------------ */

export function Badge({
  children,
  tone = 'brand',
  className,
}: {
  children: ReactNode;
  tone?: 'brand' | 'muted' | 'danger' | 'gradient';
  className?: string;
}) {
  const tones = {
    brand: 'bg-brand-soft text-brand-text',
    muted: 'bg-surface-2 text-ink-2',
    danger: 'bg-danger-soft text-danger',
    gradient: 'bg-brand-gradient text-white',
  };
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold [&_svg]:size-3', tones[tone], className)}>
      {children}
    </span>
  );
}

export function CountBadge({ count, muted, label = 'unread', className }: { count: number; muted?: boolean; label?: string; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-5 animate-pop-in items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums',
        muted ? 'bg-surface-3 text-ink-2' : 'bg-brand-gradient text-on-brand shadow-glow',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

export function EmptyState({
  icon,
  art,
  title,
  body,
  action,
  className,
}: {
  icon?: ReactNode;
  /** a larger illustration (wins over `icon`) */
  art?: ReactNode;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex animate-rise flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {art ? (
        <div className="mb-5">{art}</div>
      ) : (
        icon && <div className="mb-4 grid size-14 place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow [&_svg]:size-7">{icon}</div>
      )}
      <h3 className="font-display text-lg font-semibold text-ink">{title}</h3>
      {body && <p className="mt-1 max-w-sm text-sm text-ink-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('skeleton rounded-lg', className)} aria-hidden="true" />;
}
