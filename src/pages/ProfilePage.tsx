import { useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import {
  ArrowLeft,
  Ban,
  Briefcase,
  Building2,
  CalendarDays,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  ShieldCheck,
  ShieldOff,
  Send,
  UserCheck,
  UserRound,
  UserX,
} from "lucide-react";
import {
  formatDateOnly,
  formatLastSeen,
  formatTenure,
  upcomingAnniversary,
} from "../lib/time";
import { firstName, plural } from "../lib/utils";
import { cn } from "../lib/utils";
import { useAuth } from "../stores/auth";
import { openDirectWith, usePeerState } from "../stores/chat";
import { useIsBlocked } from "../stores/blocks";
import { PRESENCE_LABEL, presenceOf, useTeam } from "../stores/team";
import { toastError } from "../stores/toast";
import { Avatar } from "../components/Avatar";
import { FeedArt, PeopleArt } from "../components/art";
import { askToBlock, unblockPerson } from "../components/blockActions";
import { EditProfileModal } from "../components/EditProfileModal";
import { PostList } from "../components/feed/PostList";
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  PageSpinner,
  TONES,
  type Tone,
} from "../components/ui";
import { confirmSetActive, confirmSetAdmin } from "../components/adminActions";
import { MenuItem, Popover, useMenu } from "../components/ui/Popover";

export default function ProfilePage() {
  const { userId = "" } = useParams();
  const navigate = useNavigate();
  const me = useAuth((s) => s.profile);
  const profile = useTeam((s) => s.profiles[userId]);
  const loaded = useTeam((s) => s.loaded);
  const online = useTeam((s) => Boolean(s.online[userId]));
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menu = useMenu();
  const blocked = useIsBlocked(userId);
  // has this person already accepted a chat with me?
  const chatState = usePeerState(userId);

  const back = () => {
    if (
      window.history.state &&
      typeof window.history.state.idx === "number" &&
      window.history.state.idx > 0
    )
      navigate(-1);
    else navigate("/colleagues");
  };

  if (!profile) {
    if (!loaded) return <PageSpinner label="Loading profile" />;
    return (
      <div className="flex h-full flex-col">
        <TopBar onBack={back} title="Profile" />
        <EmptyState
          className="flex-1"
          art={<PeopleArt />}
          title="Profile not found"
          body="This person may have left the team."
        />
      </div>
    );
  }

  const isMe = profile.id === me?.id;
  const amAdmin = Boolean(me?.is_admin);
  const tenure = formatTenure(profile.joining_date);
  const anniversary = upcomingAnniversary(profile.joining_date, 0);
  const presence = presenceOf(profile, online);
  const status = !profile.active
    ? "Account deactivated"
    : online
      ? PRESENCE_LABEL[presence]
      : formatLastSeen(profile.last_seen_at);
  // private accounts get a request unless they've already accepted a chat with me
  const needsRequest = profile.is_private && chatState !== "active";
  const requestSent = chatState === "pending";

  const message = async () => {
    setBusy(true);
    try {
      const id = await openDirectWith(profile.id);
      navigate(`/chats/${id}`);
    } catch (e) {
      toastError(e, "Could not open the chat");
      setBusy(false);
    }
  };

  const setAdmin = (value: boolean) => {
    menu.close();
    void confirmSetAdmin(profile, value);
  };
  const setActive = (value: boolean) => {
    menu.close();
    void confirmSetActive(profile, value);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <TopBar
        onBack={back}
        title={profile.full_name}
        action={
          !isMe ? (
            <IconButton
              label="More options"
              onClick={(e) => menu.toggle(e.currentTarget)}
            >
              <MoreHorizontal />
            </IconButton>
          ) : null
        }
      />

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="mx-auto max-w-[640px] px-3 pb-10 pt-3 sm:px-4">
          <section className="overflow-hidden rounded-xl border border-line bg-surface">
            <div className="p-5">
              <div className="flex items-start justify-between gap-3">
                <Avatar
                  profile={profile}
                  size={80}
                  online={online && profile.active}
                />
                <div className="flex gap-2">
                  {isMe ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setEditOpen(true)}
                    >
                      <Pencil className="size-4" aria-hidden="true" /> Edit
                      profile
                    </Button>
                  ) : blocked ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={busy}
                      onClick={async () => {
                        setBusy(true);
                        await unblockPerson(profile.id, profile.full_name);
                        setBusy(false);
                      }}
                    >
                      Unblock
                    </Button>
                  ) : profile.active ? (
                    <Button
                      size="sm"
                      onClick={() => void message()}
                      loading={busy}
                    >
                      {needsRequest && !requestSent ? (
                        <Send className="size-4" aria-hidden="true" />
                      ) : (
                        <MessageCircle className="size-4" aria-hidden="true" />
                      )}
                      {requestSent
                        ? "Request sent"
                        : needsRequest
                          ? "Send request"
                          : "Message"}
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="mt-3">
                <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold tracking-tight text-ink">
                  {profile.full_name}
                  {profile.is_admin && <Badge tone="muted">Admin</Badge>}
                  {profile.is_private && (
                    <Badge tone="muted">
                      <Lock aria-hidden="true" /> Private
                    </Badge>
                  )}
                  {blocked && <Badge tone="danger">Blocked</Badge>}
                  {!profile.active && <Badge tone="danger">Deactivated</Badge>}
                </h1>
                <p className="text-[15px] text-ink-3">@{profile.username}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px]">
                  <span
                    className={
                      online && profile.active && presence === "online"
                        ? "font-medium text-online"
                        : "text-ink-3"
                    }
                  >
                    {status}
                  </span>
                  {profile.status_text && (
                    <>
                      <span aria-hidden="true" className="text-ink-3">
                        ·
                      </span>
                      <span className="text-ink-2">{profile.status_text}</span>
                    </>
                  )}
                </p>
                {!isMe && needsRequest && !blocked && profile.active && (
                  <p className="mt-3 flex items-start gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2 text-[13px] text-ink-2">
                    <Lock
                      className="mt-0.5 size-3.5 shrink-0 text-ink-3"
                      aria-hidden="true"
                    />
                    {requestSent
                      ? `Your message request is waiting — ${firstName(profile.full_name)} can accept it any time.`
                      : `${firstName(profile.full_name)} has a private account. Your first message goes as a request.`}
                  </p>
                )}
                {profile.bio && (
                  <p className="mt-3 whitespace-pre-wrap break-words text-[15px] text-ink-2">
                    {profile.bio}
                  </p>
                )}
              </div>

              {anniversary && (
                <p className="mt-4 rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-ink-2">
                  {plural(anniversary.years, "year")} at the company today —{" "}
                  {isMe
                    ? "happy work anniversary!"
                    : `wish ${firstName(profile.full_name)} well!`}
                </p>
              )}

              <dl className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
                <Detail
                  icon={<Briefcase />}
                  label="Role"
                  value={profile.role}
                />
                <Detail
                  icon={<Building2 />}
                  tone="violet"
                  label="Company"
                  value={profile.company}
                />
                <Detail
                  icon={<CalendarDays />}
                  tone="pink"
                  label="Joined"
                  value={
                    profile.joining_date
                      ? `${formatDateOnly(profile.joining_date)}${tenure && !tenure.startsWith("Join") ? ` · ${tenure}` : ""}`
                      : null
                  }
                />
                <Detail
                  icon={<UserRound />}
                  tone="amber"
                  label="Gender"
                  value={
                    profile.gender
                      ? profile.gender === "male"
                        ? "Male"
                        : "Female"
                      : null
                  }
                />
              </dl>
            </div>
          </section>

          <h2 className="mb-3 mt-6 px-1 text-sm font-semibold text-ink-2">
            {isMe ? "Your posts" : `Posts by ${firstName(profile.full_name)}`}
          </h2>
          <PostList
            listKey={`user:${profile.id}`}
            empty={
              <EmptyState
                art={<FeedArt className="w-[170px]" />}
                title="No posts to show"
                body={
                  isMe
                    ? "Posts you share on the feed will show up here."
                    : `${firstName(profile.full_name)} hasn't shared anything with you yet.`
                }
                className="rounded-2xl border border-line bg-surface"
              />
            }
          />
        </div>
      </div>

      <Popover
        anchor={menu.anchor}
        open={menu.open}
        onClose={menu.close}
        label="More options"
      >
        {blocked ? (
          <MenuItem
            icon={<UserCheck />}
            onClick={() => {
              menu.close();
              void unblockPerson(profile.id, profile.full_name);
            }}
          >
            Unblock {firstName(profile.full_name)}
          </MenuItem>
        ) : (
          <MenuItem
            danger
            icon={<Ban />}
            onClick={() => {
              menu.close();
              void askToBlock(profile.id, profile.full_name);
            }}
          >
            Block {firstName(profile.full_name)}
          </MenuItem>
        )}
        {amAdmin && (
          <>
            <div className="my-1 h-px bg-line" role="separator" />
            {profile.is_admin ? (
              <MenuItem icon={<ShieldOff />} onClick={() => setAdmin(false)}>
                Remove admin rights
              </MenuItem>
            ) : (
              <MenuItem icon={<ShieldCheck />} onClick={() => setAdmin(true)}>
                Make app admin
              </MenuItem>
            )}
            {profile.active ? (
              <MenuItem
                danger
                icon={<UserX />}
                onClick={() => setActive(false)}
              >
                Deactivate account
              </MenuItem>
            ) : (
              <MenuItem icon={<UserCheck />} onClick={() => setActive(true)}>
                Reactivate account
              </MenuItem>
            )}
          </>
        )}
      </Popover>

      {isMe && (
        <EditProfileModal open={editOpen} onClose={() => setEditOpen(false)} />
      )}
    </div>
  );
}

function TopBar({
  onBack,
  title,
  action,
}: {
  onBack: () => void;
  title: string;
  action?: ReactNode;
}) {
  return (
    <header className="shrink-0 border-b border-line bg-surface pt-safe">
      <div className="mx-auto flex h-14 max-w-[640px] items-center gap-2 px-2 sm:px-3">
        <IconButton label="Back" onClick={onBack}>
          <ArrowLeft />
        </IconButton>
        <p className="min-w-0 flex-1 truncate text-base font-semibold text-ink">
          {title}
        </p>
        {action}
      </div>
    </header>
  );
}

function Detail({
  icon,
  tone = "blue",
  label,
  value,
}: {
  icon: ReactNode;
  tone?: Tone;
  label: string;
  value: string | null | undefined;
}) {
  if (!value) return null;
  return (
    <div className="flex items-center gap-3">
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-[18px]",
          TONES[tone],
        )}
        aria-hidden="true"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-ink-3">{label}</dt>
        <dd className="truncate text-[15px] text-ink">{value}</dd>
      </div>
    </div>
  );
}
