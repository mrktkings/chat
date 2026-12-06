import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Link, useNavigate } from "react-router";
import {
  ArrowRight,
  Download,
  FolderOpen,
  ImagePlus,
  Laptop,
  MessageCircle,
  MessageCirclePlus,
  MessagesSquare,
  MonitorSmartphone,
  Newspaper,
  PenSquare,
  Pin,
  Smartphone,
  Users,
  type LucideIcon,
} from "lucide-react";

import { isStandalone, promptInstall, useInstall } from "../lib/install";
import { formatRelative, parseTs } from "../lib/time";
import { cn, firstName, plural } from "../lib/utils";
import { useAuth } from "../stores/auth";
import {
  openDirectWith,
  openMyFiles,
  requestCount,
  totalUnread,
  useChat,
} from "../stores/chat";
import { loadPinned, loadPosts, useFeed } from "../stores/feed";
import { PRESENCE_LABEL, presenceOf, useProfile } from "../stores/team";
import { toast, toastError } from "../stores/toast";
import type { Conversation, Post, Profile } from "../types";
import { Avatar } from "../components/Avatar";
import {
  ConversationRow,
  useConversationTitle,
} from "../components/chat/ChatList";
import { NewChatModal } from "../components/chat/NewChatModal";
import { PostComposer } from "../components/feed/PostComposer";
import { useTeamHighlights } from "../components/feed/TeamHighlights";
import { useOnlineTeammates } from "../components/OnlineNow";
import { siteHost, TransferScene } from "../components/TransferScene";
import { Button, Skeleton } from "../components/ui";

const dateFmt = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  day: "numeric",
  month: "long",
});

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Good evening";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

function reducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
  );
}

/** The page rises in on the first visit of a session only, so switching tabs stays instant. */
let introPlayed = false;

/** Props for a block that rises in, `step` places it in the stagger. */
function rise(
  on: boolean,
  step: number,
  className?: string,
): { className?: string; style?: CSSProperties } {
  if (!on) return { className };
  return {
    className: cn("animate-enter", className),
    style: { animationDelay: `${step * 70}ms` },
  };
}

export default function HomePage() {
  const me = useAuth((s) => s.profile);
  const unread = useChat((s) => totalUnread(s.conversations));
  const requests = useChat((s) => requestCount(s.conversations));
  const online = useOnlineTeammates();
  const navigate = useNavigate();
  const [newChat, setNewChat] = useState<null | "chat" | "group">(null);
  const [composer, setComposer] = useState(false);
  const [openingFiles, setOpeningFiles] = useState(false);
  const [intro] = useState(() => !introPlayed);

  useEffect(() => {
    introPlayed = true;
  }, []);

  // the posts preview needs the first page of the feed (the Feed tab reuses it)
  useEffect(() => {
    if (!useFeed.getState().lists.all?.loaded) void loadPosts("all");
    void loadPinned();
  }, []);

  const postsToday = useFeed((s) => {
    const since = Date.now() - 86_400_000;
    return (s.lists.all?.ids ?? []).filter(
      (id) => s.byId[id] && parseTs(s.byId[id].created_at) > since,
    ).length;
  });

  const summary =
    unread + requests === 0
      ? "You're all caught up."
      : [
          unread > 0 && plural(unread, "unread message"),
          requests > 0 && plural(requests, "message request"),
        ]
          .filter(Boolean)
          .join(" and ") + " waiting.";

  const goMyFiles = async () => {
    setOpeningFiles(true);
    try {
      const id = await openMyFiles();
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, "Could not open My files");
    } finally {
      setOpeningFiles(false);
    }
  };

  const features: Array<{
    icon: LucideIcon;
    title: string;
    tone: string;
    onClick: () => void;
  }> = [
    {
      icon: MonitorSmartphone,
      title: "My files",
      tone: "from-sky-400 to-blue-600",
      onClick: () => void goMyFiles(),
    },
    {
      icon: MessagesSquare,
      title: "Chat",
      tone: "from-emerald-400 to-green-600",
      onClick: () => setNewChat("chat"),
    },
    {
      icon: Users,
      title: "Groups",
      tone: "from-amber-400 to-orange-500",
      onClick: () => setNewChat("group"),
    },
    {
      icon: Newspaper,
      title: "Feed",
      tone: "from-pink-400 to-rose-600",
      onClick: () => setComposer(true),
    },
  ];

  return (
    <div className="h-full overflow-y-auto scroll-thin">
      <div className="mx-auto flex max-w-5xl flex-col gap-7 px-4 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))] sm:px-6 md:pt-8">
        <header
          {...rise(intro, 0, "flex flex-wrap items-end justify-between gap-4")}
        >
          <div className="min-w-0">
            <p className="text-sm text-ink-3">{dateFmt.format(new Date())}</p>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink sm:text-[1.75rem]">
              {greeting()}, {firstName(me?.full_name) || "there"}
            </h1>
            <p className="mt-1 text-[15px] text-ink-2">{summary}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setComposer(true)}>
              <PenSquare className="size-4" aria-hidden="true" /> New post
            </Button>
            <Button onClick={() => setNewChat("chat")}>
              <MessageCirclePlus className="size-4" aria-hidden="true" /> New
              chat
            </Button>
          </div>
        </header>

        <div {...rise(intro, 1)}>
          <Hero onMyFiles={() => void goMyFiles()} opening={openingFiles} />
        </div>

        <ul
          aria-label="Quick actions"
          className="grid grid-cols-4 gap-2 sm:gap-3"
        >
          {features.map((f, i) => (
            <li key={f.title} {...rise(intro, 2 + i)}>
              <FeatureTile {...f} />
            </li>
          ))}
        </ul>

        <dl
          {...rise(
            intro,
            6,
            "grid grid-cols-3 divide-x divide-line overflow-hidden rounded-2xl border border-line bg-surface",
          )}
        >
          <Stat
            label="Unread"
            value={unread}
            to="/chats"
            icon={MessageCircle}
            tone="bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300"
          />
          <Stat
            label="Online now"
            value={online.length}
            to="/colleagues"
            live={online.length > 0}
            icon={Users}
            tone="bg-emerald-500/12 text-emerald-600 dark:bg-emerald-400/15 dark:text-emerald-300"
          />
          <Stat
            label="Posts today"
            value={postsToday}
            to="/feed"
            icon={Newspaper}
            tone="bg-pink-500/12 text-pink-600 dark:bg-pink-400/15 dark:text-pink-300"
          />
        </dl>

        <div
          {...rise(
            intro,
            7,
            "grid grid-cols-1 gap-7 lg:grid-cols-[minmax(0,1fr)_320px]",
          )}
        >
          <div className="flex min-w-0 flex-col gap-7">
            <RecentChats onNewChat={() => setNewChat("chat")} />
            <LatestPosts onPost={() => setComposer(true)} />
          </div>
          <div className="flex min-w-0 flex-col gap-7">
            <OnlineList people={online} />
            <Celebrations />
            <DeviceCard />
          </div>
        </div>
      </div>

      <NewChatModal
        open={newChat !== null}
        group={newChat === "group"}
        onClose={() => setNewChat(null)}
      />
      <PostComposer
        open={composer}
        initialFiles={null}
        onClose={() => setComposer(false)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* hero: what the app is for                                            */
/* ------------------------------------------------------------------ */

function Hero({
  onMyFiles,
  opening,
}: {
  onMyFiles: () => void;
  opening: boolean;
}) {
  return (
    <section aria-labelledby="home-hero" className="relative overflow-hidden rounded-3xl border border-line bg-surface">
      <span
        aria-hidden="true"
        className="home-glow pointer-events-none absolute -right-24 -top-28 size-80 rounded-full bg-brand/20 blur-3xl"
      />
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-24 size-72 rounded-full bg-brand/10 blur-3xl" />
      <div
        aria-hidden="true"
        className="dotgrid pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(60%_75%_at_78%_45%,#000,transparent)]"
      />
      <div className="relative grid items-center gap-6 p-5 sm:p-7 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:gap-4 lg:p-8">
        <div className="min-w-0">
          <h2
            id="home-hero"
            className="text-balance text-[1.75rem] font-bold leading-[1.1] tracking-tight text-ink sm:text-[2.1rem]"
          >
            Phone{" "}
            <span className="bg-linear-to-r from-orange-400 via-pink-400 to-violet-400 bg-clip-text text-transparent">
              ⇄
            </span>{" "}
            work laptop.
          </h2>
          <p className="mt-2 text-[15px] text-ink-2">
            Files, chats and updates. No WhatsApp needed.
          </p>
          <Button
            size="lg"
            className="mt-5"
            onClick={onMyFiles}
            loading={opening}
          >
            {!opening && (
              <FolderOpen className="size-[18px]" aria-hidden="true" />
            )}{" "}
            Open My files
          </Button>
        </div>
        <TransferScene className="mx-auto max-w-[460px] md:max-w-none" />
      </div>
    </section>
  );
}

function FeatureTile({
  icon: Icon,
  title,
  tone,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  tone: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex w-full flex-col items-center gap-2 rounded-2xl border border-line bg-surface px-1.5 py-3.5 text-center transition-[translate,border-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-brand/40 hover:shadow-[0_12px_28px_-16px_rgb(0_0_0/0.35)] active:translate-y-0 sm:flex-row sm:gap-3 sm:px-4 sm:text-left"
    >
      <span
        className={`grid size-10 shrink-0 place-items-center rounded-xl bg-linear-to-br text-white shadow-[0_6px_16px_-8px_rgb(0_0_0/0.5)] transition-transform duration-300 ease-out group-hover:-rotate-6 group-hover:scale-110 ${tone}`}
      >
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 truncate text-[13px] font-semibold text-ink sm:flex-1 sm:text-[15px]">
        {title}
      </span>
      <ArrowRight
        className="hidden size-4 shrink-0 text-ink-3 transition-[translate,color] duration-200 group-hover:translate-x-1 group-hover:text-brand-text sm:block"
        aria-hidden="true"
      />
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* numbers                                                              */
/* ------------------------------------------------------------------ */

/** Counts up to `value` (and glides when it changes), unless motion is reduced. */
function useCountUp(value: number): number {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  const current = useRef(shown);
  useEffect(() => {
    if (reducedMotion() || current.current === value) {
      current.current = value;
      setShown(value);
      return;
    }
    const from = current.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 700);
      const next = Math.round(from + (value - from) * (1 - Math.pow(1 - k, 3)));
      current.current = next;
      setShown(next);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

function Stat({
  label,
  value,
  to,
  live,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  to: string;
  live?: boolean;
  icon: LucideIcon;
  tone: string;
}) {
  const shown = useCountUp(value);
  return (
    <Link
      to={to}
      className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 sm:px-5"
    >
      <span
        aria-hidden="true"
        className={`hidden size-10 shrink-0 place-items-center rounded-xl sm:grid ${tone}`}
      >
        <Icon className="size-5" />
      </span>
      <div className="min-w-0">
        <dt className="flex items-center gap-1.5 truncate text-[13px] text-ink-3">
          {live && (
            <span aria-hidden="true" className="relative flex size-2 shrink-0">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-online opacity-60" />
              <span className="relative inline-flex size-2 rounded-full bg-online" />
            </span>
          )}
          {label}
        </dt>
        <dd className="mt-0.5 text-xl font-semibold tabular-nums text-ink">
          {shown > 99 ? "99+" : shown}
        </dd>
      </div>
    </Link>
  );
}

/* ------------------------------------------------------------------ */
/* pieces                                                               */
/* ------------------------------------------------------------------ */

function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function SeeAll({
  to,
  children = "See all",
}: {
  to: string;
  children?: ReactNode;
}) {
  return (
    <Link to={to} className="text-sm font-medium text-ink-3 hover:text-ink">
      {children}
    </Link>
  );
}

const box = "rounded-2xl border border-line bg-surface";

function RecentChats({ onNewChat }: { onNewChat: () => void }) {
  const conversations = useChat((s) => s.conversations);
  const loaded = useChat((s) => s.loaded);
  const list = useMemo(
    () =>
      Object.values(conversations)
        .filter(
          (c) =>
            c.my_state === "active" &&
            (c.type === "group" || c.last_message_preview !== null),
        )
        .sort(
          (a, b) =>
            Number(b.unread_count > 0 && !b.muted) -
              Number(a.unread_count > 0 && !a.muted) ||
            (a.last_message_at < b.last_message_at ? 1 : -1),
        )
        .slice(0, 5),
    [conversations],
  );

  return (
    <Section title="Recent chats" action={<SeeAll to="/chats" />}>
      <div className={cn(box, "p-1.5")}>
        {!loaded ? (
          <div className="space-y-1 p-1.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 p-1.5">
                <Skeleton className="size-11 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-3.5 w-1/3" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400">
              <MessagesSquare className="size-6" aria-hidden="true" />
            </span>
            <p className="mt-3 text-[15px] font-medium text-ink">
              No chats yet
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              onClick={onNewChat}
            >
              <MessageCirclePlus className="size-4" aria-hidden="true" /> Start
              a chat
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col">
            {list.map((c) => (
              <li key={c.id}>
                <RecentRow c={c} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

function RecentRow({ c }: { c: Conversation }) {
  const title = useConversationTitle(c);
  return <ConversationRow c={c} title={title} active={false} />;
}

function LatestPosts({ onPost }: { onPost: () => void }) {
  const loaded = useFeed((s) => Boolean(s.lists.all?.loaded));
  const ids = useFeed((s) => s.lists.all?.ids);
  const pinnedIds = useFeed((s) => s.pinned);
  const byId = useFeed((s) => s.byId);

  const pinned = pinnedIds
    .map((id) => byId[id])
    .find((p): p is Post => Boolean(p));
  const latest = (ids ?? [])
    .filter((id) => !pinnedIds.includes(id))
    .map((id) => byId[id])
    .filter((p): p is Post => Boolean(p))
    .slice(0, pinned ? 2 : 3);
  const posts = pinned ? [pinned, ...latest] : latest;

  return (
    <Section
      title="Latest posts"
      action={<SeeAll to="/feed">Open feed</SeeAll>}
    >
      <div className={box}>
        {!loaded && posts.length === 0 ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
        ) : posts.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-pink-500/12 text-pink-600 dark:text-pink-400">
              <Newspaper className="size-6" aria-hidden="true" />
            </span>
            <p className="mt-3 text-[15px] font-medium text-ink">
              No posts yet
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              onClick={onPost}
            >
              <PenSquare className="size-4" aria-hidden="true" /> Write a post
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {posts.map((p) => (
              <li key={p.id}>
                <PostTeaser post={p} pinned={p === pinned} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

function PostTeaser({ post, pinned }: { post: Post; pinned?: boolean }) {
  const author = useProfile(post.author_id);
  const photos = post.media.filter((m) => m.kind === "image").length;
  const videos = post.media.length - photos;
  const mediaText = [
    photos > 0 && plural(photos, "photo"),
    videos > 0 && plural(videos, "video"),
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Link
      to="/feed"
      className="flex gap-3 px-4 py-3.5 transition-colors hover:bg-surface-2/60"
    >
      <Avatar profile={author} size={36} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-sm font-semibold text-ink">
            {author?.full_name ?? "Someone"}
          </span>
          <span className="shrink-0 text-xs text-ink-3">
            {formatRelative(post.created_at)}
          </span>
          {pinned && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-medium text-ink-3">
              <Pin className="size-3 rotate-45" aria-hidden="true" /> Pinned
            </span>
          )}
        </span>
        {post.body && (
          <span className="mt-0.5 line-clamp-2 block text-sm leading-snug text-ink-2">
            {post.body}
          </span>
        )}
        <span className="mt-1.5 flex items-center gap-3 text-xs text-ink-3">
          {mediaText && (
            <span className="inline-flex items-center gap-1">
              <ImagePlus className="size-3.5" aria-hidden="true" /> {mediaText}
            </span>
          )}
          <span>{plural(post.likes.length, "like")}</span>
          <span>{plural(post.comment_count, "comment")}</span>
        </span>
      </span>
    </Link>
  );
}

function OnlineList({ people }: { people: Profile[] }) {
  const navigate = useNavigate();
  const shown = people.slice(0, 6);
  const open = async (p: Profile) => {
    try {
      const id = await openDirectWith(p.id);
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, "Could not open the chat");
    }
  };
  return (
    <Section
      title="Online now"
      action={
        <SeeAll to="/colleagues">
          {people.length > shown.length
            ? `All ${people.length}`
            : "All colleagues"}
        </SeeAll>
      }
    >
      <div className={cn(box, "p-1.5")}>
        {shown.length === 0 ? (
          <p className="px-3 py-4 text-sm text-ink-3">
            Nobody else is online right now.
          </p>
        ) : (
          <ul>
            {shown.map((p) => {
              const state = presenceOf(p, true);
              const sub =
                p.status_text ||
                (state === "online"
                  ? p.role || PRESENCE_LABEL[state]
                  : PRESENCE_LABEL[state]);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => void open(p)}
                    className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-surface-2"
                    aria-label={`Message ${p.full_name}`}
                  >
                    <Avatar profile={p} size={34} online />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">
                        {p.full_name}
                      </span>
                      <span className="block truncate text-xs text-ink-3">
                        {sub}
                      </span>
                    </span>
                    <MessageCircle
                      className="size-4 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Section>
  );
}

function Celebrations() {
  const { anniversaries, newcomers } = useTeamHighlights();
  const me = useAuth((s) => s.profile?.id);
  if (anniversaries.length === 0 && newcomers.length === 0) return null;
  const items = [
    ...anniversaries.map(({ p, a }) => ({
      p,
      text: `${plural(a.years, "year")} at the company ${a.inDays === 0 ? "today" : a.inDays === 1 ? "tomorrow" : `in ${a.inDays} days`}${p.id === me ? " (you)" : ""}`,
    })),
    ...newcomers.map((p) => ({
      p,
      text: p.role ? `New · ${p.role}` : "Just joined",
    })),
  ].slice(0, 5);
  return (
    <Section title="Team news">
      <ul className={cn(box, "p-1.5")}>
        {items.map(({ p, text }) => (
          <li key={`${p.id}-${text}`}>
            <Link
              to={`/u/${p.id}`}
              className="flex items-center gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-surface-2"
            >
              <Avatar profile={p} size={34} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">
                  {p.full_name}
                </span>
                <span className="block truncate text-xs text-ink-3">
                  {text}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

/** Points you to the other device: the phone when you are on a laptop, and the other way round. */
function DeviceCard() {
  const installEvent = useInstall((s) => s.event);
  const onPhone = useMemo(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(pointer: coarse)").matches),
    [],
  );
  const host = siteHost();
  const Icon = onPhone ? Laptop : Smartphone;
  return (
    <div className={cn(box, "flex items-center gap-3 p-3")}>
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-500/12 text-sky-600 dark:text-sky-400">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <p className="min-w-0 flex-1 text-sm text-ink-2">
        Open <span className="font-semibold text-brand-text">{host}</span>{" "}
        {onPhone ? "on your laptop" : "on your phone"}
      </p>
      {installEvent && !isStandalone() && (
        <Button
          variant="soft"
          size="sm"
          onClick={async () => {
            if (await promptInstall()) toast("Installed!", "success");
          }}
        >
          <Download className="size-4" aria-hidden="true" /> Install
        </Button>
      )}
    </div>
  );
}
