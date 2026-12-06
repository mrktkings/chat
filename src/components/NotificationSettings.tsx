import { useState } from "react";
import { BellRing } from "lucide-react";
import { APP_NAME } from "../lib/config";
import { isIos, isStandalone } from "../lib/install";
import {
  desktopOn,
  disableDesktop,
  enableDesktop,
  sendTestNotification,
  setBannersEnabled,
  setPreviewEnabled,
  setSoundEnabled,
  useNotify,
} from "../lib/notify";
import { toast } from "../stores/toast";
import { Button, Switch } from "./ui";

/** Settings → Notifications */
export function NotificationSettings() {
  const s = useNotify();
  const on = desktopOn(s);
  const [busy, setBusy] = useState(false);

  const toggle = async (v: boolean) => {
    if (!v) return disableDesktop();
    setBusy(true);
    const ok = await enableDesktop();
    setBusy(false);
    if (!ok && useNotify.getState().permission === "denied")
      toast("Notifications are blocked by your browser — see below", "error");
  };

  const test = async () => {
    if (await sendTestNotification())
      toast(
        "Test sent. Nothing showed up? See the tip below.",
        "success",
        5000,
      );
    else toast("Turn on desktop notifications first", "error");
  };

  let description: string;
  if (s.permission === "unsupported") {
    description =
      isIos() && !isStandalone()
        ? `On iPhone and iPad, add ${APP_NAME} to your Home Screen first (Share → Add to Home Screen), then turn this on there`
        : "Not supported in this browser";
  } else if (s.permission === "denied") {
    description = "Blocked by your browser";
  } else if (!on) {
    description = "Get an alert on this device when a message arrives";
  } else if (s.push === "on") {
    description = `On · alerts arrive even when ${APP_NAME} is closed`;
  } else if (s.push === "pending") {
    description = "On · setting up alerts for when the app is closed…";
  } else {
    description = `On while ${APP_NAME} is open in a tab or window`;
  }

  return (
    <section
      className="animate-rise rounded-2xl border border-line bg-surface px-4 py-1 shadow-soft"
      aria-label="Notifications"
    >
      <h2 className="flex items-center gap-2 pb-1 pt-3 text-xs font-bold uppercase tracking-wider text-ink-3">
        <span
          className="grid size-6 place-items-center rounded-md bg-red-500/12 text-red-600 dark:bg-red-400/15 dark:text-red-300"
          aria-hidden="true"
        >
          <BellRing className="size-3.5" />
        </span>
        Notifications
      </h2>
      <div className="divide-y divide-line">
        <Switch
          label="Desktop notifications"
          description={description}
          checked={on}
          disabled={s.permission === "unsupported" || busy}
          onChange={(v) => void toggle(v)}
        />
        {s.permission === "denied" && (
          <p className="py-3 text-[13px] leading-relaxed text-ink-2">
            To allow them, click the icon at the left of the address bar (🔒 or
            ⓘ) → <b className="font-semibold">Site settings</b> →{" "}
            <b className="font-semibold">Notifications</b> →{" "}
            <b className="font-semibold">Allow</b>, then come back to this page.
            In the installed app, use its ⋯ menu →{" "}
            <b className="font-semibold">App info</b>.
          </p>
        )}
        {on && s.push === "error" && (
          <p className="py-3 text-[13px] leading-relaxed text-ink-2">
            This browser can't receive alerts while {APP_NAME} is closed, so
            keep a tab open. In Brave, turn on{" "}
            <i>Use Google services for push messaging</i> in Settings → Privacy,
            then reload.
          </p>
        )}
        <Switch
          label="Show message text"
          description="Turn off to only show who a message is from"
          checked={s.preview}
          disabled={!on}
          onChange={setPreviewEnabled}
        />
        <Switch
          label="Pop-ups inside the app"
          description="A banner when a message arrives in another chat"
          checked={s.banners}
          onChange={setBannersEnabled}
        />
        <Switch
          label="Message sounds"
          description="A soft sound when a new message arrives"
          checked={s.sound}
          onChange={setSoundEnabled}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
          <p className="min-w-0 flex-1 basis-60 text-[13px] leading-snug text-ink-3">
            Muted chats and <i>Do not disturb</i> stay silent. Nothing showing?
            Allow notifications for your browser in your computer's settings
            (Windows: Settings → System → Notifications) and turn off Focus.
          </p>
          <Button
            size="sm"
            variant="secondary"
            disabled={!on}
            onClick={() => void test()}
          >
            <BellRing className="size-4" aria-hidden="true" /> Send a test
          </Button>
        </div>
      </div>
    </section>
  );
}
