import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  CheckCheck,
  FileSpreadsheet,
  FileText,
  Film,
  Heart,
  Images,
  Lock,
  MessagesSquare,
  Mic,
  Newspaper,
  Pin,
  Play,
  SendHorizontal,
  Smile,
  Users,
  Video,
} from 'lucide-react';
import { APP_NAME } from '../lib/config';
import { cn } from '../lib/utils';
import { LogoWord } from './Logo';
import { StarField } from './art';

/*
 * The animated welcome scene: a looping chat "video" inside a phone, with tilted cards
 * floating around it. All of it is decorative (hidden from screen readers) and drawn
 * with HTML/CSS/SVG — no photos or video files to download.
 */

const tiltStyle = (deg: number, delay = 0): CSSProperties => ({ '--tilt': `${deg}deg`, animationDelay: `${delay}s` }) as CSSProperties;

function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

const PEOPLE = {
  maya: { name: 'Maya', initials: 'M', from: '#ff5fa2', to: '#a855f7' },
  arjun: { name: 'Arjun', initials: 'A', from: '#06b6d4', to: '#6366f1' },
  zoe: { name: 'Zoe', initials: 'Z', from: '#f59e0b', to: '#ec4899' },
  sam: { name: 'Sam', initials: 'S', from: '#10b981', to: '#3b82f6' },
} as const;
type Person = keyof typeof PEOPLE;

function Face({ who, size = 28, className }: { who: Person; size?: number; className?: string }) {
  const p = PEOPLE[who];
  return (
    <span
      className={cn('grid shrink-0 place-items-center rounded-full font-display font-semibold text-white', className)}
      style={{ width: size, height: size, fontSize: size * 0.42, backgroundImage: `linear-gradient(135deg, ${p.from}, ${p.to})` }}
    >
      {p.initials}
    </span>
  );
}

/** A little landscape "photo" drawn in SVG. */
function PhotoArt({ className, people }: { className?: string; people?: boolean }) {
  const id = `${useId().replace(/[^a-zA-Z0-9_-]/g, '')}-sky`;
  return (
    <svg viewBox="0 0 180 110" className={className} preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a1670" />
          <stop offset="0.55" stopColor="#7c5cff" />
          <stop offset="1" stopColor="#f0abfc" />
        </linearGradient>
      </defs>
      <rect width="180" height="110" fill={`url(#${id})`} />
      <circle cx="132" cy="34" r="14" fill="#ffe4f7" opacity="0.92" />
      <path d="M0 110L46 58L76 86L104 62L180 110Z" fill="#1b1240" opacity="0.9" />
      <path d="M60 110L118 70L180 104V110Z" fill="#120a33" opacity="0.9" />
      {people && (
        <g fill="#fff" opacity="0.95">
          {[48, 90, 132].map((x, i) => (
            <g key={x} transform={`translate(${x} ${i === 1 ? 62 : 70})`}>
              <circle r="9" />
              <ellipse cy="26" rx="15" ry="14" />
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}

function Bubble({ who, me, children, className }: { who?: Person; me?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex animate-bubble items-end gap-1.5', me && 'flex-row-reverse')}>
      {who && !me && <Face who={who} size={22} />}
      <div className={cn('max-w-[78%]', className)}>
        {who && !me && <p className="mb-0.5 pl-1 text-[10px] font-semibold text-white/60">{PEOPLE[who].name}</p>}
        <div
          className={cn(
            'rounded-2xl px-3 py-2 text-[12.5px] leading-snug',
            me ? 'rounded-br-md bg-brand-gradient text-white shadow-glow' : 'rounded-bl-md bg-white/10 text-white',
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

function Typing({ who }: { who: Person }) {
  return (
    <div className="flex animate-bubble items-end gap-1.5">
      <Face who={who} size={22} />
      <div className="flex gap-1 rounded-2xl rounded-bl-md bg-white/10 px-3 py-2.5">
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-1.5 animate-typing rounded-full bg-white/80" style={{ animationDelay: `${i * 0.18}s` }} />
        ))}
      </div>
    </div>
  );
}

function VideoTile({ title, length, className }: { title: string; length: string; className?: string }) {
  return (
    <div className={cn('relative overflow-hidden rounded-xl bg-[#140c36]', className)}>
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_20%_10%,#7c5cff_0%,#3b1d9a_45%,#120a33_100%)]" />
      <StarField count={14} seed={11} />
      <div className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-semibold text-white">
        <Film className="size-3" /> {title}
      </div>
      <span className="absolute left-1/2 top-1/2 grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/20 ring-1 ring-white/40 backdrop-blur-sm">
        <span className="absolute inset-0 animate-ping-soft rounded-full bg-white/25" />
        <Play className="relative size-4 translate-x-px fill-white text-white" />
      </span>
      <div className="absolute inset-x-2 bottom-2 flex items-center gap-2">
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
          <div className="h-full origin-left animate-progress rounded-full bg-white" />
        </div>
        <span className="text-[10px] font-semibold tabular-nums text-white/90">{length}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* The phone: a short chat that plays in a loop                         */
/* ------------------------------------------------------------------ */

// how long each step stays on screen (ms); the last two are "hold" and "fade out"
const DELAYS = [700, 1300, 1300, 1500, 1300, 1300, 1400, 4200, 650];
const LAST = DELAYS.length - 2;
const FADING = DELAYS.length - 1;

function useChatLoop() {
  const [step, setStep] = useState(() => (reducedMotion() ? LAST : 0));
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (reducedMotion()) return;
    const t = setTimeout(() => {
      if (step >= FADING) {
        setStep(0);
        setRound((r) => r + 1);
      } else setStep(step + 1);
    }, DELAYS[step]);
    return () => clearTimeout(t);
  }, [step]);
  return { step, round };
}

function ChatDemo({ className }: { className?: string }) {
  const { step, round } = useChatLoop();
  const at = (n: number) => step >= n;
  return (
    <div
      className={cn(
        'relative w-[292px] rounded-[2.3rem] border border-white/15 bg-white/[0.06] p-2.5 shadow-[0_40px_90px_-30px_rgba(5,2,20,0.95)] backdrop-blur-xl',
        className,
      )}
    >
      <div className="flex h-[452px] flex-col overflow-hidden rounded-[1.8rem] bg-[#0f0c1a]">
        <div className="flex items-center gap-2.5 border-b border-white/8 px-3.5 pb-2.5 pt-4">
          <span className="grid size-9 place-items-center rounded-full bg-brand-gradient">
            <Users className="size-4 text-white" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[14px] font-semibold text-white">Launch squad</p>
            <p className="flex items-center gap-1 text-[11px] text-white/60">
              <span className="size-1.5 rounded-full bg-online" /> 5 online
            </p>
          </div>
          <Video className="size-4 text-white/60" />
          <Pin className="size-4 text-white/60" />
        </div>

        <div
          key={round}
          className={cn('flex flex-1 flex-col justify-end gap-2.5 px-3 pb-3 transition-opacity duration-500', step === FADING && 'opacity-0')}
        >
          {at(1) && <Bubble who="maya">Morning team! Launch day is finally here</Bubble>}
          {at(2) && (
            <Bubble who="arjun">
              <span className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-lg bg-white/15">
                  <FileText className="size-4" />
                </span>
                <span>
                  <span className="block text-[12px] font-semibold">Launch-plan.pdf</span>
                  <span className="block text-[10px] text-white/60">4.2 MB</span>
                </span>
              </span>
            </Bubble>
          )}
          {step === 3 && <Typing who="zoe" />}
          {at(4) && (
            <Bubble who="zoe" className="w-[78%]">
              <PhotoArt className="-mx-1.5 -mt-0.5 mb-1.5 block h-[84px] w-[calc(100%+12px)] rounded-xl" />
              New banner for the site
            </Bubble>
          )}
          {at(5) && <Bubble me>This looks amazing! Posting the teaser now</Bubble>}
          {at(6) && (
            <div className="flex animate-bubble flex-col items-end gap-1">
              <VideoTile title="Teaser.mp4" length="0:24" className="h-[92px] w-[176px] rounded-2xl rounded-br-md shadow-glow" />
              {at(7) && (
                <div className="flex gap-1">
                  {[
                    ['❤️', '4'],
                    ['🎉', '3'],
                  ].map(([e, n], i) => (
                    <span
                      key={e}
                      className="animate-pop-in rounded-full bg-white/12 px-2 py-0.5 text-[11px] font-semibold text-white ring-1 ring-white/15"
                      style={{ animationDelay: `${i * 0.15}s` }}
                    >
                      {e} {n}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 px-3 pb-3.5">
          <div className="flex h-9 flex-1 items-center gap-2 rounded-full bg-white/8 px-3 text-[12px] text-white/45">
            <Smile className="size-4" /> Message
          </div>
          <span className="grid size-9 place-items-center rounded-full bg-brand-gradient shadow-glow">
            <SendHorizontal className="size-4 text-white" />
          </span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Floating cards around the phone                                      */
/* ------------------------------------------------------------------ */

function Floating({
  deg,
  delay = 0,
  slow,
  className,
  children,
}: {
  deg: number;
  delay?: number;
  slow?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn('absolute', slow ? 'animate-float-slow' : 'animate-float', className)} style={tiltStyle(deg, delay)}>
      {children}
    </div>
  );
}

const card = 'rounded-2xl border border-white/15 bg-white/10 text-white shadow-[0_24px_50px_-24px_rgba(5,2,20,0.9)] backdrop-blur-md';

function VoiceNote() {
  const bars = [6, 12, 18, 10, 16, 22, 12, 8, 16, 11];
  return (
    <div className={cn(card, 'flex items-center gap-2.5 px-3 py-2.5')}>
      <span className="grid size-8 place-items-center rounded-full bg-brand-gradient">
        <Play className="size-3.5 translate-x-px fill-white text-white" />
      </span>
      <span className="flex h-6 items-center gap-[3px]">
        {bars.map((h, i) => (
          <span key={i} className="w-[3px] animate-typing rounded-full bg-white/85" style={{ height: h, animationDelay: `${(i % 7) * 0.12}s` }} />
        ))}
      </span>
      <span className="text-[11px] font-semibold tabular-nums text-white/80">0:18</span>
      <Mic className="size-3.5 text-white/60" />
    </div>
  );
}

function SceneCards() {
  return (
    <>
      <Floating deg={-8} className="left-0 top-6 w-[176px]" slow>
        <div className={cn(card, 'p-2')}>
          <PhotoArt people className="block h-[104px] w-full rounded-xl" />
          <div className="flex items-center justify-between px-1 pb-0.5 pt-2">
            <span className="text-[12px] font-semibold">Team offsite</span>
            <span className="flex items-center gap-1 text-[11px] font-semibold text-pink-200">
              <Heart
                className="size-3.5 fill-[#ff5c9a] text-[#ff5c9a]"
                style={{ animation: 'fc-like-pop 2.4s cubic-bezier(0.2, 0.9, 0.25, 1.3) infinite' }}
              />
              24
            </span>
          </div>
        </div>
      </Floating>

      <Floating deg={5} delay={-2} className="bottom-28 left-0">
        <VoiceNote />
      </Floating>

      <Floating deg={8} delay={-1} className="right-2 top-10">
        <div className="rounded-2xl rounded-bl-md bg-white px-3.5 py-2 text-[13px] font-semibold text-[#2a1670] shadow-[0_20px_40px_-20px_rgba(5,2,20,0.9)]">
          Lunch at 1? 🍜
        </div>
      </Floating>

      <Floating deg={-5} delay={-3} className="right-0 top-[180px]" slow>
        <div className={cn(card, 'flex items-center gap-2.5 px-3 py-2.5')}>
          <span className="grid size-8 place-items-center rounded-full bg-brand-gradient">
            <Lock className="size-4" />
          </span>
          <span>
            <span className="block text-[12px] font-semibold">Private account</span>
            <span className="block text-[11px] text-white/70">2 message requests</span>
          </span>
        </div>
      </Floating>

      <Floating deg={6} delay={-4} className="bottom-8 right-6">
        <div className={cn(card, 'flex items-center gap-2.5 px-3 py-2.5')}>
          <span className="grid size-8 place-items-center rounded-lg bg-emerald-400/20 text-emerald-200">
            <FileSpreadsheet className="size-4" />
          </span>
          <span>
            <span className="block text-[12px] font-semibold">Q3-report.xlsx</span>
            <span className="block text-[11px] text-white/70">38 MB · sent</span>
          </span>
          <CheckCheck className="size-4 text-[#c4b5fd]" />
        </div>
      </Floating>

      <Floating deg={-4} delay={-1.5} className="bottom-0 left-[150px]">
        <div className="flex items-center -space-x-2 rounded-full border border-white/15 bg-white/10 py-1 pl-1 pr-3 backdrop-blur-md">
          {(['maya', 'arjun', 'zoe', 'sam'] as const).map((p) => (
            <Face key={p} who={p} size={26} className="ring-2 ring-[#1d1150]" />
          ))}
          <span className="pl-3.5 text-[12px] font-semibold text-white">+12 online</span>
        </div>
      </Floating>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Big screens: the full scene beside the form                          */
/* ------------------------------------------------------------------ */

const headline = (
  <>
    Chat, share &amp; <span className="text-gradient animate-gradient">celebrate</span> together.
  </>
);

const SCENE_W = 680;
const SCENE_H = 560;

/** Shrinks the fixed-size scene to whatever room the panel has left. */
function FitScene({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.85);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setScale(Math.max(0.45, Math.min(1, width / SCENE_W, height / SCENE_H)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={ref} aria-hidden="true" className="relative mt-4 min-h-0 w-full flex-1">
      <div className="absolute left-1/2 top-1/2" style={{ width: SCENE_W, height: SCENE_H, transform: `translate(-50%, -50%) scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

export function DesktopHero() {
  return (
    <aside className="relative hidden overflow-hidden bg-hero text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:self-start lg:p-10 xl:p-14">
      <StarField count={60} />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 top-1/3 size-80 animate-float-slow rounded-full bg-[color-mix(in_oklab,var(--fc-grad-c)_35%,transparent)] blur-3xl"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-20 size-96 animate-float-slow rounded-full bg-[color-mix(in_oklab,var(--fc-brand)_40%,transparent)] blur-3xl [animation-delay:-4s]"
      />

      <div className="relative">
        <LogoWord className="text-white" />
      </div>

      <div className="relative mt-10 max-w-xl">
        <h1 className="font-display text-5xl font-bold leading-[1.05] tracking-tight xl:text-6xl">{headline}</h1>
        <p className="mt-4 max-w-md text-lg text-white/80">
          Private chats, group rooms, files up to 100 MB and a feed for your team's wins — all in {APP_NAME}.
        </p>
      </div>

      <FitScene>
        <ChatDemo className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
        <SceneCards />
      </FitScene>
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Phones / tablets: a compact banner above the form                    */
/* ------------------------------------------------------------------ */

const CHIPS = [
  { icon: MessagesSquare, text: 'Direct & group chats' },
  { icon: Images, text: 'Files up to 100 MB' },
  { icon: Newspaper, text: 'Team feed' },
  { icon: Lock, text: 'Private accounts' },
  { icon: Mic, text: 'Voice notes' },
  { icon: Pin, text: 'Pinned messages' },
  { icon: Heart, text: 'Reactions & likes' },
];

export function MobileHero() {
  return (
    <div className="relative overflow-hidden bg-hero px-5 pb-6 pt-[max(1.5rem,env(safe-area-inset-top))] text-white lg:hidden">
      <StarField count={28} seed={5} />
      <span aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-[color-mix(in_oklab,var(--fc-grad-c)_40%,transparent)] blur-3xl" />
      <div className="relative mx-auto max-w-[440px]">
        <LogoWord className="text-white" size={36} />
        <h1 className="mt-5 font-display text-[2.1rem] font-bold leading-[1.08] tracking-tight sm:text-4xl">{headline}</h1>
        <div aria-hidden="true" className="relative mt-4 flex items-end gap-2">
          <div className="animate-float" style={tiltStyle(-5)}>
            <div className="rounded-2xl rounded-bl-md bg-white/12 px-3 py-2 text-[12.5px] ring-1 ring-white/15 backdrop-blur-md">Morning team!</div>
          </div>
          <div className="animate-float" style={tiltStyle(4, -2)}>
            <div className="rounded-2xl rounded-br-md bg-brand-gradient px-3 py-2 text-[12.5px] shadow-glow">Launch day is here</div>
          </div>
          <div className="animate-float-slow" style={tiltStyle(9, -1)}>
            <span className="grid size-9 place-items-center rounded-full bg-[#ff5c9a]">
              <Heart className="size-4 fill-white text-white" />
            </span>
          </div>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="relative -mx-5 mt-5 overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]"
      >
        <div className="flex w-max animate-marquee">
          {[...CHIPS, ...CHIPS].map(({ icon: Icon, text }, i) => (
            <span
              key={i}
              className="mr-2 flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[12px] font-semibold ring-1 ring-white/15"
            >
              <Icon className="size-3.5 text-[#c4b5fd]" /> {text}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
