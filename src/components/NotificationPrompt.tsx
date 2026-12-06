import { useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { dismissNotificationPrompt, enableDesktop, useNotify } from '../lib/notify';
import { toast } from '../stores/toast';
import { Button, IconButton } from './ui';

/** Asks once (until dismissed) to turn on notifications. Browsers only allow asking after a click. */
export function NotificationPrompt({ className }: { className?: string }) {
  const show = useNotify((s) => s.permission === 'default' && !s.promptDismissed);
  const [busy, setBusy] = useState(false);
  if (!show) return null;

  const turnOn = async () => {
    setBusy(true);
    const ok = await enableDesktop();
    setBusy(false);
    if (ok) return;
    if (useNotify.getState().permission === 'denied') {
      toast('Notifications are blocked. You can allow them later in your browser’s site settings.', 'error', 6000);
    }
    dismissNotificationPrompt();
  };

  return (
    <div className={className}>
      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 py-1.5 pl-3 pr-1">
        <BellRing className="size-[18px] shrink-0 text-amber-500" aria-hidden="true" />
        <p className="min-w-0 flex-1 py-1 text-[13px] leading-snug text-ink-2">
          <span className="font-semibold text-ink">Turn on notifications</span> so you never miss a message.
        </p>
        <Button size="sm" loading={busy} onClick={() => void turnOn()} className="h-8 shrink-0 px-3">
          Turn on
        </Button>
        <IconButton label="Not now" size="sm" onClick={dismissNotificationPrompt}>
          <X />
        </IconButton>
      </div>
    </div>
  );
}
