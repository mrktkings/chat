import type { LucideIcon } from "lucide-react";
import { MessagesSquare, Newspaper, Users } from "lucide-react";
import { cn } from "../lib/utils";
import { TONES, type Tone } from "./ui";

/*
 * Empty-state marks and chat wallpapers.
 * Deliberately plain: one neutral tile with a line icon, no glow, no motion.
 */

function IconTile({ icon: Icon, tone }: { icon: LucideIcon; tone: Tone }) {
  return (
    <span
      aria-hidden="true"
      className={cn("grid size-14 place-items-center rounded-2xl", TONES[tone])}
    >
      <Icon className="size-6" strokeWidth={1.75} />
    </span>
  );
}

/** For "no chats yet" and "pick a chat". (`className` is accepted for older call sites and ignored.) */
export function ChatsArt(_props: { className?: string }) {
  return <IconTile icon={MessagesSquare} tone="green" />;
}

/** For an empty feed. */
export function FeedArt(_props: { className?: string }) {
  return <IconTile icon={Newspaper} tone="pink" />;
}

/** For "nobody here yet" and empty search results. */
export function PeopleArt(_props: { className?: string }) {
  return <IconTile icon={Users} tone="amber" />;
}

/** Decorative stars were removed; kept as a no-op so older call sites still compile. */
export function StarField(_props: {
  count?: number;
  seed?: number;
  tone?: "white" | "brand";
  className?: string;
}) {
  return null;
}

/** Confetti was removed; kept as a no-op. */
export function Confetti(_props: { pieces?: number; seed?: number }) {
  return null;
}

/* ------------------------------------------------------------------ */
/* Chat wallpaper                                                       */
/* ------------------------------------------------------------------ */

/**
 * The background behind a conversation, picked in Settings → Appearance.
 * Sits absolutely inside a positioned parent, behind the messages.
 */
export function ChatWallpaper({
  kind,
  className,
}: {
  kind: "plain" | "dots" | "doodles";
  className?: string;
}) {
  if (kind === "plain") return null;
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden",
        className,
      )}
    >
      {kind === "dots" && <div className="dotgrid absolute inset-0" />}
      {kind === "doodles" && (
        <div className="doodles absolute inset-0 opacity-[0.07] dark:opacity-[0.09]" />
      )}
    </div>
  );
}
