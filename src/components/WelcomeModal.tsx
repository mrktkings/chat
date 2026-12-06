import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ChevronRight, MessageCirclePlus, Newspaper, SlidersHorizontal, X, type LucideIcon } from 'lucide-react';
import { APP_NAME } from '../lib/config';
import { useAuth } from '../stores/auth';
import { Avatar } from './Avatar';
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
  { icon: MessageCirclePlus, title: 'Message a colleague', text: 'Find someone in Colleagues and start a chat', to: '/colleagues' },
  { icon: Newspaper, title: 'Post an update', text: 'Share a photo, a video or some news', to: '/feed' },
  { icon: SlidersHorizontal, title: 'Status and privacy', text: 'Away, do not disturb, public or private', to: '/settings' },
];

/** A one-time welcome card, shown right after creating an account. */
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
      <div className="relative flex items-center gap-4 border-b border-line px-5 pb-5 pt-6">
        <Avatar profile={me} size={52} />
        <div className="min-w-0 flex-1 pr-8">
          <h2 className="text-xl font-semibold leading-tight text-ink">Welcome, {first}</h2>
          <p className="mt-0.5 text-sm text-ink-2">Your account is ready. A few places to start:</p>
        </div>
        <IconButton label="Close" onClick={close} className="absolute right-3 top-3">
          <X />
        </IconButton>
      </div>
      <ul className="flex flex-col p-2">
        {STEPS.map(({ icon: Icon, title, text, to }) => (
          <li key={to}>
            <button
              type="button"
              onClick={() => go(to)}
              className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-line text-ink-2">
                <Icon className="size-[18px]" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-medium text-ink">{title}</span>
                <span className="block text-[13px] text-ink-2">{text}</span>
              </span>
              <ChevronRight className="size-4 text-ink-3" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <Button block onClick={close} data-autofocus>
          Get started
        </Button>
      </div>
    </Modal>
  );
}
