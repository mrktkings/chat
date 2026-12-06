import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ChevronRight, MessageCirclePlus, Newspaper, SlidersHorizontal, X, type LucideIcon } from 'lucide-react';
import { APP_NAME } from '../lib/config';
import { useAuth } from '../stores/auth';
import { Avatar } from './Avatar';
import { Confetti, StarField } from './art';
import { Button, IconButton } from './ui';
import { Modal } from './ui/Modal';

const KEY = 'fc-welcome';

/** Ask for the welcome card on the next app start (set right before signing up). */
export function markWelcome(on: boolean) {
  try {
    if (on) sessionStorage.setItem(KEY, '1');
    else sessionStorage.removeItem(KEY);
  } catch {
    /* storage can be blocked — then there is simply no welcome card */
  }
}

function wantsWelcome() {
  try {
    return sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

const STEPS: Array<{ icon: LucideIcon; title: string; text: string; to: string }> = [
  { icon: MessageCirclePlus, title: 'Say hi to someone', text: 'Find a teammate and start a chat', to: '/people' },
  { icon: Newspaper, title: 'Post your first update', text: 'Share a photo, video or news with the team', to: '/feed' },
  { icon: SlidersHorizontal, title: 'Set your status & privacy', text: 'Away, do not disturb, public or private', to: '/settings' },
];

/** A one-time "you're in!" card with confetti, shown right after creating an account. */
export function WelcomeModal() {
  const me = useAuth((s) => s.profile);
  const [open, setOpen] = useState(wantsWelcome);
  const navigate = useNavigate();
  if (!open || !me) return null;

  const close = () => {
    markWelcome(false);
    setOpen(false);
  };
  const go = (to: string) => {
    close();
    navigate(to);
  };
  const first = me.full_name.split(' ')[0] || me.full_name;

  return (
    <Modal open onClose={close} size="md" bare headerless label={`Welcome to ${APP_NAME}`}>
      <div className="relative overflow-hidden bg-hero px-6 pb-7 pt-9 text-center text-white">
        <StarField count={30} seed={9} />
        <Confetti />
        <IconButton label="Close" onClick={close} className="absolute right-3 top-3 text-white/80 hover:bg-white/10 hover:text-white">
          <X />
        </IconButton>
        <div className="relative mx-auto w-fit animate-pop-in">
          <Avatar profile={me} size={76} ring />
        </div>
        <h2 className="relative mt-4 font-display text-[1.75rem] font-bold leading-tight">Welcome, {first}!</h2>
        <p className="relative mt-1 text-[15px] text-white/80">You're in. Here's how to get going:</p>
      </div>
      <ul className="flex flex-col gap-1 p-3">
        {STEPS.map(({ icon: Icon, title, text, to }, i) => (
          <li key={to} className="animate-rise" style={{ animationDelay: `${150 + i * 90}ms` }}>
            <button
              type="button"
              onClick={() => go(to)}
              className="group flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors hover:bg-surface-2"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{title}</span>
                <span className="block text-[13px] text-ink-2">{text}</span>
              </span>
              <ChevronRight className="size-5 text-ink-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <Button block size="lg" onClick={close} data-autofocus>
          Let's go
        </Button>
      </div>
    </Modal>
  );
}
