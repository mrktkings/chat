import { useId, useMemo, type CSSProperties } from 'react';
import { cn } from '../lib/utils';

/*
 * Original illustrations for empty screens and the welcome page.
 * Everything is drawn in SVG/CSS (no image files), follows the theme colours and
 * animates gently; "reduce motion" turns the movement off (see index.css).
 */

/** lets CSS transforms (float, twinkle) move SVG shapes around their own centre */
const own: CSSProperties = { transformBox: 'fill-box', transformOrigin: 'center' };
const tilt = (deg: number, delay = 0): CSSProperties => ({ ...own, '--tilt': `${deg}deg`, animationDelay: `${delay}s` }) as CSSProperties;

/** a 4-point sparkle centred on (cx, cy) */
export function sparklePath(cx: number, cy: number, r: number) {
  const k = r * 0.16;
  return `M${cx} ${cy - r}Q${cx + k} ${cy - k} ${cx + r} ${cy}Q${cx + k} ${cy + k} ${cx} ${cy + r}Q${cx - k} ${cy + k} ${cx - r} ${cy}Q${cx - k} ${cy - k} ${cx} ${cy - r}Z`;
}

/** a heart centred on (cx, cy), about 2·w wide */
function heartPath(cx: number, cy: number, w = 9.5) {
  const k = w / 9.5;
  const n = (v: number) => +(v * k).toFixed(2);
  return `M${cx} ${cy + n(8.6)}c${n(-6)} ${n(-4.5)} ${n(-9.5)} ${n(-7.8)} ${n(-9.5)} ${n(-11.6)}a${n(4.9)} ${n(4.9)} 0 0 1 ${n(9.5)} ${n(-1.8)}a${n(4.9)} ${n(4.9)} 0 0 1 ${n(9.5)} ${n(1.8)}c0 ${n(3.8)} ${n(-3.5)} ${n(7.1)} ${n(-9.5)} ${n(11.6)}z`;
}

function Sparkles({ points }: { points: Array<[x: number, y: number, r: number, delay: number]> }) {
  return (
    <>
      {points.map(([x, y, r, delay]) => (
        <path
          key={`${x}-${y}`}
          d={sparklePath(x, y, r)}
          className="animate-twinkle fill-brand-text"
          style={{ ...own, animationDelay: `${delay}s` }}
        />
      ))}
    </>
  );
}

function Defs({ id }: { id: string }) {
  return (
    <defs>
      <radialGradient id={`${id}-glow`}>
        <stop offset="0" style={{ stopColor: 'var(--fc-brand)' }} stopOpacity="0.42" />
        <stop offset="1" style={{ stopColor: 'var(--fc-brand)' }} stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}-brand`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" style={{ stopColor: 'var(--fc-grad-a)' }} />
        <stop offset="0.55" style={{ stopColor: 'var(--fc-grad-b)' }} />
        <stop offset="1" style={{ stopColor: 'var(--fc-grad-c)' }} />
      </linearGradient>
      <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#3b1d9a" />
        <stop offset="0.6" style={{ stopColor: 'var(--fc-brand)' }} />
        <stop offset="1" stopColor="#e879f9" />
      </linearGradient>
      <linearGradient id={`${id}-pink`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ff5fa2" />
        <stop offset="1" stopColor="#a855f7" />
      </linearGradient>
      <linearGradient id={`${id}-sea`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#06b6d4" />
        <stop offset="1" stopColor="#6366f1" />
      </linearGradient>
    </defs>
  );
}

function useArtId() {
  return useId().replace(/[^a-zA-Z0-9_-]/g, '');
}

const svgClass = 'h-auto w-[220px] max-w-full overflow-visible';

/** Two chat bubbles, typing dots and a heart — for "no chats yet" and "pick a chat". */
export function ChatsArt({ className }: { className?: string }) {
  const id = useArtId();
  return (
    <svg viewBox="0 0 220 170" className={cn(svgClass, className)} aria-hidden="true">
      <Defs id={id} />
      <circle cx="110" cy="88" r="82" fill={`url(#${id}-glow)`} />
      <g className="animate-float-slow" style={tilt(7)}>
        <path
          d="M116 28H182A20 20 0 0 1 202 48V66A20 20 0 0 1 182 86H176L178 100L162 86H116A20 20 0 0 1 96 66V48A20 20 0 0 1 116 28Z"
          className="fill-surface-3"
        />
        <rect x="114" y="44" width="62" height="7" rx="3.5" className="fill-ink-3" opacity="0.55" />
        <rect x="114" y="58" width="40" height="7" rx="3.5" className="fill-ink-3" opacity="0.35" />
      </g>
      <g className="animate-float" style={tilt(-6)}>
        <path
          d="M44 66H120A22 22 0 0 1 142 88V102A22 22 0 0 1 120 124H62L44 138L47 124H44A22 22 0 0 1 22 102V88A22 22 0 0 1 44 66Z"
          fill={`url(#${id}-brand)`}
        />
        {[60, 82, 104].map((cx, i) => (
          <circle key={cx} cx={cx} cy="95" r="6" fill="#fff" className="animate-typing" style={{ ...own, animationDelay: `${i * 0.18}s` }} />
        ))}
      </g>
      <g className="animate-float" style={tilt(10, -2)}>
        <circle cx="180" cy="124" r="17" className="fill-accent" />
        <path d={heartPath(180, 124, 8)} fill="#fff" />
      </g>
      <Sparkles
        points={[
          [30, 32, 6, 0],
          [198, 18, 5, 1.1],
          [150, 152, 4, 0.6],
          [14, 128, 4, 1.8],
        ]}
      />
    </svg>
  );
}

/** A post card with a photo and a like — for an empty feed. */
export function FeedArt({ className }: { className?: string }) {
  const id = useArtId();
  return (
    <svg viewBox="0 0 220 170" className={cn(svgClass, className)} aria-hidden="true">
      <Defs id={id} />
      <clipPath id={`${id}-img`}>
        <rect x="68" y="26" width="92" height="64" rx="12" />
      </clipPath>
      <circle cx="112" cy="86" r="82" fill={`url(#${id}-glow)`} />
      <g className="animate-float-slow" style={tilt(-5)}>
        <rect x="58" y="16" width="112" height="134" rx="18" className="fill-surface-2 stroke-line" strokeWidth="2" />
        <g clipPath={`url(#${id}-img)`}>
          <rect x="68" y="26" width="92" height="64" fill={`url(#${id}-sky)`} />
          <circle cx="138" cy="44" r="9" fill="#ffe4f7" opacity="0.9" />
          <path d="M68 90L96 58L113 77L128 64L160 90Z" fill="#1b1240" opacity="0.85" />
        </g>
        <rect x="68" y="102" width="64" height="7" rx="3.5" className="fill-ink-3" opacity="0.5" />
        <rect x="68" y="116" width="44" height="7" rx="3.5" className="fill-ink-3" opacity="0.3" />
        <path d={heartPath(75, 136, 5)} className="fill-like" />
        <rect x="86" y="132" width="18" height="7" rx="3.5" className="fill-ink-3" opacity="0.3" />
      </g>
      <g className="animate-float" style={tilt(-8, -3)}>
        <path
          d="M26 46H54A14 14 0 0 1 68 60V68A14 14 0 0 1 54 82H34L24 92L26 82A14 14 0 0 1 12 68V60A14 14 0 0 1 26 46Z"
          fill={`url(#${id}-brand)`}
        />
        {[28, 40, 52].map((cx, i) => (
          <circle key={cx} cx={cx} cy="64" r="3.5" fill="#fff" className="animate-typing" style={{ ...own, animationDelay: `${i * 0.18}s` }} />
        ))}
      </g>
      <g className="animate-float" style={tilt(9, -1.5)}>
        <circle cx="176" cy="128" r="19" fill={`url(#${id}-pink)`} />
        <path d={heartPath(176, 128, 9)} fill="#fff" />
      </g>
      <Sparkles
        points={[
          [190, 30, 6, 0.4],
          [36, 132, 4, 1.4],
          [200, 84, 3.5, 2],
          [44, 20, 4, 0.9],
        ]}
      />
    </svg>
  );
}

/** Three teammates — for "nobody here yet" and empty search results. */
export function PeopleArt({ className }: { className?: string }) {
  const id = useArtId();
  const person = (cx: number, cy: number, r: number, fill: string, key: string, deg: number, delay: number) => (
    <g key={key} className="animate-float" style={tilt(deg, delay)}>
      <clipPath id={`${id}-${key}`}>
        <circle cx={cx} cy={cy} r={r} />
      </clipPath>
      <g clipPath={`url(#${id}-${key})`}>
        <circle cx={cx} cy={cy} r={r} fill={fill} />
        <circle cx={cx} cy={cy - r * 0.18} r={r * 0.32} fill="#fff" opacity="0.92" />
        <ellipse cx={cx} cy={cy + r * 0.78} rx={r * 0.62} ry={r * 0.46} fill="#fff" opacity="0.92" />
      </g>
    </g>
  );
  return (
    <svg viewBox="0 0 220 170" className={cn(svgClass, className)} aria-hidden="true">
      <Defs id={id} />
      <circle cx="110" cy="90" r="82" fill={`url(#${id}-glow)`} />
      {person(46, 104, 28, `url(#${id}-pink)`, 'a', -6, -1)}
      {person(174, 104, 28, `url(#${id}-sea)`, 'c', 6, -2.5)}
      {person(110, 86, 36, `url(#${id}-brand)`, 'b', 0, 0)}
      <g className="animate-float" style={tilt(12, -1.8)}>
        <circle cx="186" cy="46" r="13" className="fill-accent" />
        <path d="M186 40v12M180 46h12" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      </g>
      <Sparkles
        points={[
          [34, 40, 6, 0.3],
          [150, 26, 4, 1.4],
          [110, 150, 4, 0.8],
          [204, 140, 3.5, 2.1],
        ]}
      />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Background decorations                                               */
/* ------------------------------------------------------------------ */

function seeded(seed: number) {
  let x = seed % 233280;
  return () => {
    x = (x * 9301 + 49297) % 233280;
    return x / 233280;
  };
}

/** Twinkling stars for dark, purple backgrounds (white) or light ones (`tone="brand"`). */
export function StarField({
  count = 36,
  seed = 7,
  tone = 'white',
  className,
}: {
  count?: number;
  seed?: number;
  tone?: 'white' | 'brand';
  className?: string;
}) {
  const stars = useMemo(() => {
    const rnd = seeded(seed);
    return Array.from({ length: count }, () => ({
      left: rnd() * 100,
      top: rnd() * 100,
      size: 1 + rnd() * 2.2,
      delay: rnd() * 4,
      dur: 2.4 + rnd() * 3.2,
      sparkle: rnd() > 0.84,
    }));
  }, [count, seed]);
  const color = tone === 'white' ? 'bg-white' : 'bg-brand-text';
  const fill = tone === 'white' ? 'fill-white' : 'fill-brand-text';
  return (
    <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      {stars.map((s, i) => {
        const style: CSSProperties = { left: `${s.left}%`, top: `${s.top}%`, animationDelay: `${s.delay}s`, animationDuration: `${s.dur}s` };
        return s.sparkle ? (
          <svg
            key={i}
            viewBox="0 0 20 20"
            className={cn('absolute animate-twinkle', fill)}
            style={{ ...style, width: s.size * 5, height: s.size * 5 }}
          >
            <path d={sparklePath(10, 10, 10)} />
          </svg>
        ) : (
          <span key={i} className={cn('absolute animate-twinkle rounded-full', color)} style={{ ...style, width: s.size, height: s.size }} />
        );
      })}
    </div>
  );
}

const CONFETTI_COLORS = ['#7c5cff', '#a78bfa', '#e879f9', '#f472b6', '#facc15', '#22d3ee', '#ffffff'];

/** A short burst of confetti falling from the top edge of its (positioned) parent. */
export function Confetti({ pieces = 42, seed = 3 }: { pieces?: number; seed?: number }) {
  const items = useMemo(() => {
    const rnd = seeded(seed);
    return Array.from({ length: pieces }, (_, i) => {
      const w = 6 + rnd() * 5;
      const round = rnd() > 0.7;
      return {
        style: {
          left: `${rnd() * 100}%`,
          width: w,
          height: round ? w : w * (1.4 + rnd() * 0.6),
          background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          borderRadius: round ? '999px' : '2px',
          animationDelay: `${rnd() * 0.7}s`,
          animationDuration: `${2.2 + rnd() * 1.4}s`,
          '--drift': `${Math.round((rnd() - 0.5) * 140)}px`,
          '--spin': `${Math.round(360 + rnd() * 720) * (rnd() > 0.5 ? 1 : -1)}deg`,
        } as CSSProperties,
      };
    });
  }, [pieces, seed]);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0">
      {items.map((p, i) => (
        <span key={i} className="absolute top-0 animate-confetti" style={p.style} />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Chat wallpaper                                                       */
/* ------------------------------------------------------------------ */

/**
 * The background behind a conversation, picked in Settings → Appearance.
 * Sits absolutely inside a positioned parent, behind the messages.
 */
export function ChatWallpaper({ kind, className }: { kind: 'stars' | 'aurora' | 'doodles' | 'plain'; className?: string }) {
  if (kind === 'plain') return null;
  return (
    <div aria-hidden="true" className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      {kind === 'stars' && <div className="starfield absolute inset-0" />}
      {kind === 'doodles' && <div className="doodles absolute inset-0 opacity-[0.09] dark:opacity-[0.11]" />}
      {kind === 'aurora' && (
        <>
          <span className="absolute -left-[15%] -top-[20%] size-[70%] animate-blob rounded-full bg-[color-mix(in_oklab,var(--fc-grad-a)_22%,transparent)] blur-3xl" />
          <span className="absolute -right-[20%] top-[25%] size-[65%] animate-blob rounded-full bg-[color-mix(in_oklab,var(--fc-grad-c)_20%,transparent)] blur-3xl [animation-delay:-6s]" />
          <span className="absolute -bottom-[25%] left-[15%] size-[60%] animate-blob rounded-full bg-[color-mix(in_oklab,var(--fc-accent)_14%,transparent)] blur-3xl [animation-delay:-12s]" />
          <div className="starfield absolute inset-0 opacity-60" />
        </>
      )}
    </div>
  );
}
