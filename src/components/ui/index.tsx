import type { ComponentProps, ReactNode } from "react";
import { useId } from "react";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { cn } from "../../lib/utils";

/** Soft coloured tiles for icons: the brand stays black, the colour lives in the icons. */
export const TONES = {
  blue: "bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300",
  green:
    "bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300",
  amber:
    "bg-amber-500/15 text-amber-600 dark:bg-amber-400/15 dark:text-amber-300",
  pink: "bg-pink-500/12 text-pink-600 dark:bg-pink-400/15 dark:text-pink-300",
  violet:
    "bg-violet-500/12 text-violet-600 dark:bg-violet-400/15 dark:text-violet-300",
} as const;
export type Tone = keyof typeof TONES;

/* ------------------------------------------------------------------ */
/* Page layout                                                          */
/* ------------------------------------------------------------------ */

/** The one card look: white (or near-black) panel with a hairline border. */
export const CARD = "rounded-2xl border border-line bg-surface";

/**
 * The bar at the top of every page: the same height, title size and padding everywhere. `width`
 * lines the title up with the page's content column; `children` go under the title row (search,
 * filters).
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  onBack,
  backLabel = "Back",
  children,
  width = "max-w-3xl",
  small,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  /** shows a back arrow before the title */
  onBack?: () => void;
  backLabel?: string;
  children?: ReactNode;
  width?: string;
  /** a sub-page (e.g. someone's profile): smaller title */
  small?: boolean;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "shrink-0 border-b border-line bg-surface pt-safe",
        className,
      )}
    >
      <div className={cn("mx-auto w-full px-4 sm:px-6", width)}>
        <div className="flex h-14 items-center gap-2 md:h-16">
          {onBack && (
            <IconButton label={backLabel} onClick={onBack} className="-ml-2">
              <ArrowLeft />
            </IconButton>
          )}
          <div className="min-w-0 flex-1">
            <h1
              className={cn(
                "truncate font-bold tracking-tight text-ink",
                small ? "text-[17px]" : "text-[22px] leading-7 md:text-2xl",
              )}
            >
              {title}
            </h1>
            {subtitle && (
              <p className="truncate text-[13px] leading-4 text-ink-3">
                {subtitle}
              </p>
            )}
          </div>
          {actions && (
            <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
          )}
        </div>
        {children && <div className="pb-3">{children}</div>}
      </div>
    </header>
  );
}

/** Pill-shaped filter tabs (All / Unread / Groups …). Scrolls sideways if it ever runs out of room. */
export function ChipTabs<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  label: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn("no-scrollbar flex gap-1.5 overflow-x-auto", className)}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            className={cn(
              "relative h-8 shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition-colors duration-150 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1.5",
              on
                ? "bg-brand text-on-brand"
                : "bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Spinner                                                              */
/* ------------------------------------------------------------------ */

export function Spinner({
  className,
  label,
}: {
  className?: string;
  label?: string;
}) {
  return (
    <span
      role={label ? "status" : undefined}
      className="inline-flex items-center"
    >
      <Loader2
        className={cn("size-5 animate-spin", className)}
        aria-hidden="true"
      />
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}

export function PageSpinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex h-full min-h-40 w-full items-center justify-center text-ink-3">
      <Spinner className="size-6" label={label} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Buttons                                                              */
/* ------------------------------------------------------------------ */

type Variant =
  "primary" | "secondary" | "soft" | "ghost" | "danger" | "danger-soft";
type Size = "sm" | "md" | "lg";

const variantClass: Record<Variant, string> = {
  primary:
    "bg-brand-gradient text-on-brand shadow-glow hover:brightness-[1.07] active:brightness-95",
  secondary:
    "bg-surface text-ink border border-line hover:bg-surface-2 active:bg-surface-3",
  soft: "bg-brand-soft text-brand-text hover:bg-brand-soft/70",
  ghost: "text-ink-2 hover:bg-surface-2 hover:text-ink active:bg-surface-3",
  danger:
    "bg-danger-fill text-white hover:bg-danger-fill-strong active:bg-danger-fill-strong",
  "danger-soft":
    "bg-danger-soft text-danger hover:brightness-95 active:brightness-90",
};

/**
 * On touch screens, invisibly extend a small control's tap area to ~44px without changing how it looks.
 * Needs a positioned element; `relative` is added unless the caller already positions it.
 */
const HIT_Y =
  "pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1";
const HIT_ALL = "pointer-coarse:after:absolute pointer-coarse:after:-inset-1";
function positioned(className?: string) {
  return /(^|\s)(absolute|fixed|sticky)(\s|$)/.test(className ?? "")
    ? ""
    : "relative";
}

const sizeClass: Record<Size, string> = {
  sm: `h-9 px-3 text-sm rounded-lg gap-1.5 ${HIT_Y}`,
  md: "h-10 px-4 text-[15px] rounded-xl gap-2",
  lg: "h-11 px-5 text-[15px] rounded-xl gap-2",
};

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  block?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading,
  block,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap font-semibold transition-[background-color,color,opacity,filter] duration-150 disabled:pointer-events-none disabled:opacity-50",
        size === "sm" && positioned(className),
        variantClass[variant],
        sizeClass[size],
        block && "w-full",
        className,
      )}
      {...rest}
    >
      {loading && (
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
      )}
      {children}
    </button>
  );
}

export interface IconButtonProps extends ComponentProps<"button"> {
  label: string;
  size?: "sm" | "md" | "lg";
  variant?: "ghost" | "soft" | "primary" | "secondary";
  active?: boolean;
}

const iconSize = {
  sm: `size-9 ${HIT_ALL}`,
  md: "size-10 pointer-coarse:after:absolute pointer-coarse:after:-inset-0.5",
  lg: "size-11",
};
const iconVariant = {
  ghost: "text-ink-2 hover:bg-surface-2 hover:text-ink active:bg-surface-3",
  soft: "bg-surface-2 text-ink-2 hover:bg-surface-3 hover:text-ink",
  primary:
    "bg-brand-gradient text-on-brand shadow-glow hover:brightness-[1.07] active:brightness-95",
  secondary:
    "bg-surface text-ink-2 border border-line hover:bg-surface-2 hover:text-ink",
};

export function IconButton({
  label,
  size = "md",
  variant = "ghost",
  active,
  className,
  children,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full transition-[background-color,color,filter] duration-150 disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-5",
        size !== "lg" && positioned(className),
        iconSize[size],
        iconVariant[variant],
        active && "bg-brand-soft text-brand-text hover:bg-brand-soft",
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
  "w-full rounded-xl border bg-surface text-ink placeholder:text-ink-3 outline-none transition-[border-color,box-shadow] duration-150 focus:border-brand focus:ring-2 focus:ring-brand/15 disabled:opacity-60";

export function Input({
  className,
  invalid,
  ...rest
}: ComponentProps<"input"> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        fieldBase,
        "h-10 px-3 text-base md:text-[15px]",
        invalid ? "border-danger" : "border-line",
        className,
      )}
      {...rest}
    />
  );
}

export function Textarea({
  className,
  invalid,
  ...rest
}: ComponentProps<"textarea"> & { invalid?: boolean }) {
  return (
    <textarea
      aria-invalid={invalid || undefined}
      className={cn(
        fieldBase,
        "min-h-24 px-3.5 py-2.5 text-base md:text-[15px] leading-relaxed",
        invalid ? "border-danger" : "border-line",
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
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
        {label}
        {required && (
          <span className="text-danger" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      {children}
      {error ? (
        <p
          id={htmlFor ? `${htmlFor}-error` : undefined}
          className="flex items-start gap-1.5 text-[13px] text-danger"
          role="alert"
        >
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
          "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2",
          checked ? "bg-brand" : "bg-surface-3",
        )}
      >
        <span
          className={cn(
            "inline-block size-5 rounded-full shadow transition-[translate,background-color] duration-200",
            checked ? "translate-x-6 bg-on-brand" : "translate-x-1 bg-white",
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
      className={cn(
        "grid gap-1 rounded-xl border bg-surface-2 p-1",
        invalid ? "border-danger" : "border-line",
        className,
      )}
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
              "relative flex h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors duration-150 [&_svg]:size-4 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-0.5 pointer-coarse:after:-inset-y-1",
              selected
                ? "bg-surface text-ink shadow-sm ring-1 ring-line"
                : "text-ink-2 hover:text-ink",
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
  tone = "brand",
  className,
}: {
  children: ReactNode;
  tone?: "brand" | "muted" | "danger" | "gradient";
  className?: string;
}) {
  const tones = {
    brand: "bg-brand-soft text-brand-text",
    muted: "bg-surface-2 text-ink-2",
    danger: "bg-danger-soft text-danger",
    gradient: "bg-brand-gradient text-on-brand",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold [&_svg]:size-3",
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function CountBadge({
  count,
  muted,
  label = "unread",
  className,
}: {
  count: number;
  muted?: boolean;
  label?: string;
  className?: string;
}) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
        muted ? "bg-surface-3 text-ink-2" : "bg-accent text-on-accent",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

export function EmptyState({
  icon,
  tone = "blue",
  art,
  title,
  body,
  action,
  className,
}: {
  icon?: ReactNode;
  tone?: Tone;
  /** a larger illustration (wins over `icon`) */
  art?: ReactNode;
  title: string;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center px-6 py-12 text-center",
        className,
      )}
    >
      {art ? (
        <div className="mb-4">{art}</div>
      ) : (
        icon && (
          <div
            className={cn(
              "mb-4 grid size-14 place-items-center rounded-2xl [&_svg]:size-6 [&_svg]:stroke-[1.75]",
              TONES[tone],
            )}
          >
            {icon}
          </div>
        )
      )}
      <h3 className="text-base font-semibold text-ink">{title}</h3>
      {body && <p className="mt-1 max-w-sm text-sm text-ink-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div className={cn("skeleton rounded-lg", className)} aria-hidden="true" />
  );
}
