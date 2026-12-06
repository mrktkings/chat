import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  Ban,
  Camera,
  FileText,
  Lock,
  Image as ImageIcon,
  LogOut,
  MessageCircle,
  MoreVertical,
  Pencil,
  Play,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserMinus,
  UserPlus,
  UserRound,
  UserX,
  Video,
  X,
} from 'lucide-react';
import { BUCKETS } from '../../lib/config';
import { avatarUrl, removeObjects } from '../../lib/storage';
import { formatLastSeen, formatListTime } from '../../lib/time';
import { cn, firstName, formatDuration, plural } from '../../lib/utils';
import { myId } from '../../stores/auth';
import {
  addGroupMembers,
  fetchSharedAttachments,
  openDirectWith,
  removeGroupMember,
  setGroupRole,
  setMuted,
  setPinned,
  updateGroup,
  uploadGroupPhoto,
  useChat,
} from '../../stores/chat';
import { PRESENCE_LABEL, presenceOf, profileName, useTeam } from '../../stores/team';
import { useIsBlocked } from '../../stores/blocks';
import { toast, toastError } from '../../stores/toast';
import type { Attachment, Conversation, Message } from '../../types';
import { Avatar, GroupAvatar, UserAvatar, otherMemberId } from '../Avatar';
import { openLightbox, type LightboxItem } from '../Lightbox';
import { AudioPlayer, FileCard, SignedImage } from '../media';
import { PeoplePicker, SelectedChips } from '../PeoplePicker';
import { Badge, Button, Field, IconButton, Input, Spinner, Switch, Textarea } from '../ui';
import { confirmDialog } from '../ui/Confirm';
import { isTopLayer, popLayer, pushLayer } from '../ui/layers';
import { Modal } from '../ui/Modal';
import { MenuItem, Popover, useMenu } from '../ui/Popover';
import { useConversationTitle } from './ChatList';
import { askToBlock, unblockPerson } from '../blockActions';

export function ChatInfo({ conv, onClose }: { conv: Conversation; onClose: () => void }) {
  const isGroup = conv.type === 'group';
  const isAdmin = conv.my_role === 'admin';
  const title = useConversationTitle(conv);
  const panelRef = useRef<HTMLElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const [editOpen, setEditOpen] = useState(false);
  const navigate = useNavigate();
  const me = myId();

  // focus the panel and let Escape close it (unless focus is in the message box)
  useEffect(() => {
    closeBtn.current?.focus({ preventScroll: true });
    const layer = pushLayer();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isTopLayer(layer)) return;
      const active = document.activeElement;
      if (active && active !== document.body && !panelRef.current?.contains(active)) return;
      e.preventDefault();
      closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      popLayer(layer);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const leave = async () => {
    if (!me) return;
    const ok = await confirmDialog({
      title: 'Leave this group?',
      body: "You'll stop getting messages from this group. An admin can add you back later.",
      confirmLabel: 'Leave group',
      danger: true,
    });
    if (!ok) return;
    try {
      await removeGroupMember(conv.id, me);
      toast('You left the group');
      navigate('/chats', { replace: true });
    } catch (e) {
      toastError(e, 'Could not leave the group');
    }
  };

  return (
    <aside
      ref={panelRef}
      aria-label={isGroup ? 'Group info' : 'Contact info'}
      className="absolute inset-0 z-20 flex flex-col bg-surface animate-fade-in xl:relative xl:inset-auto xl:z-auto xl:w-[360px] xl:shrink-0 xl:border-l xl:border-line"
    >
      <div className="shrink-0 border-b border-line pt-safe">
        <div className="flex h-16 items-center gap-2 px-2">
          <IconButton ref={closeBtn} label="Close details" onClick={onClose}>
            <X />
          </IconButton>
          <h2 className="min-w-0 flex-1 truncate font-display text-lg font-semibold text-ink">{isGroup ? 'Group info' : 'Contact info'}</h2>
          {isGroup && isAdmin && (
            <Button variant="ghost" size="sm" onClick={() => setEditOpen(true)}>
              <Pencil className="size-4" aria-hidden="true" /> Edit
            </Button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin pb-safe">
        {isGroup ? <GroupHero conv={conv} title={title} /> : <DirectHero conv={conv} />}

        <section className="border-t border-line px-4 py-1" aria-label="Chat settings">
          <Switch
            label="Mute notifications"
            description={conv.muted ? 'No sounds or alerts from this chat' : 'You get alerts for new messages'}
            checked={conv.muted}
            onChange={(v) => void setMuted(conv.id, v)}
          />
          <Switch
            label="Pin to top"
            description="Keep this chat at the top of your list"
            checked={conv.pinned}
            onChange={(v) => void setPinned(conv.id, v)}
          />
        </section>

        {isGroup && <MembersSection conv={conv} />}

        <SharedContent convId={conv.id} />

        {isGroup ? (
          <section className="border-t border-line px-4 py-4">
            <Button variant="danger-soft" block onClick={() => void leave()}>
              <LogOut className="size-4" aria-hidden="true" /> Leave group
            </Button>
          </section>
        ) : (
          <BlockSection conv={conv} />
        )}
      </div>

      {isGroup && isAdmin && <EditGroupModal conv={conv} open={editOpen} onClose={() => setEditOpen(false)} />}
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Hero sections                                                        */
/* ------------------------------------------------------------------ */

function DirectHero({ conv }: { conv: Conversation }) {
  const otherId = otherMemberId(conv);
  const other = useTeam((s) => (otherId ? s.profiles[otherId] : undefined));
  const online = useTeam((s) => (otherId ? Boolean(s.online[otherId]) : false));
  const presence = presenceOf(other, online);
  const status = other && !other.active ? 'Account deactivated' : online ? PRESENCE_LABEL[presence] : formatLastSeen(other?.last_seen_at);
  return (
    <section className="relative flex flex-col items-center overflow-hidden px-6 pb-6 pt-6 text-center">
      <span aria-hidden="true" className="pointer-events-none absolute -top-24 left-1/2 size-64 -translate-x-1/2 rounded-full bg-brand/20 blur-3xl" />
      <UserAvatar userId={otherId} size={96} className="relative" />
      <h3 className="relative mt-3 flex items-center gap-1.5 font-display text-2xl font-semibold text-ink">
        {other?.full_name ?? 'Unknown'}
        {other?.is_private && <Lock className="size-4 text-ink-3" aria-label="Private account" />}
      </h3>
      {other && <p className="text-sm text-ink-3">@{other.username}</p>}
      {(other?.role || other?.company) && <p className="mt-1.5 text-[15px] text-ink-2">{[other.role, other.company].filter(Boolean).join(' · ')}</p>}
      <p className={cn('mt-1 text-[13px]', online && presence === 'online' ? 'font-semibold text-brand-text' : 'text-ink-3')}>{status}</p>
      {other?.status_text && <p className="mt-2 rounded-full bg-surface-2 px-3 py-1 text-[13px] font-medium text-ink-2">{other.status_text}</p>}
      {other?.bio && <p className="mt-3 max-w-xs whitespace-pre-wrap text-sm text-ink-2">{other.bio}</p>}
      {otherId && (
        <Link
          to={`/u/${otherId}`}
          className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl border border-line px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-2"
        >
          <UserRound className="size-4" aria-hidden="true" /> View profile
        </Link>
      )}
    </section>
  );
}

function GroupHero({ conv, title }: { conv: Conversation; title: string }) {
  const creator = useTeam((s) => (conv.created_by ? s.profiles[conv.created_by] : undefined));
  return (
    <section className="flex flex-col items-center px-6 pb-6 pt-6 text-center">
      <GroupAvatar conversation={conv} size={96} />
      <h3 className="mt-3 break-words font-display text-2xl font-semibold text-ink">{title}</h3>
      <p className="text-sm text-ink-3">Group · {plural(conv.member_ids.length, 'member')}</p>
      {conv.description && <p className="mt-3 max-w-xs whitespace-pre-wrap break-words text-sm text-ink-2">{conv.description}</p>}
      {creator && (
        <p className="mt-3 text-xs text-ink-3">
          Created by {conv.created_by === myId() ? 'you' : creator.full_name} · {formatListTime(conv.created_at)}
        </p>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Members                                                              */
/* ------------------------------------------------------------------ */

function MembersSection({ conv }: { conv: Conversation }) {
  const me = myId();
  const members = useChat((s) => s.members[conv.id]);
  const profiles = useTeam((s) => s.profiles);
  const online = useTeam((s) => s.online);
  const isAdmin = conv.my_role === 'admin';
  const menu = useMenu();
  const [target, setTarget] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const navigate = useNavigate();

  const rows = useMemo(() => {
    const roles = new Map((members ?? []).map((m) => [m.user_id, m.role]));
    const states = new Map((members ?? []).map((m) => [m.user_id, m.state]));
    const ids = members ? members.map((m) => m.user_id) : conv.member_ids;
    return ids
      .map((id) => ({
        id,
        role: roles.get(id) ?? 'member',
        invited: (states.get(id) ?? (conv.pending_ids.includes(id) ? 'pending' : 'active')) === 'pending',
        p: profiles[id],
      }))
      .sort(
        (a, b) =>
          Number(b.id === me) - Number(a.id === me) ||
          Number(a.invited) - Number(b.invited) ||
          Number(b.role === 'admin') - Number(a.role === 'admin') ||
          (a.p?.full_name ?? '').localeCompare(b.p?.full_name ?? ''),
      );
  }, [members, conv.member_ids, conv.pending_ids, profiles, me]);
  const invitedCount = rows.filter((r) => r.invited).length;

  const targetRow = rows.find((r) => r.id === target);
  const targetName = targetRow?.p?.full_name ?? 'this person';

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    menu.close();
    try {
      await fn();
      if (done) toast(done, 'success');
    } catch (e) {
      toastError(e);
    }
  };

  return (
    <section className="border-t border-line px-2 py-3" aria-label="Members">
      <div className="flex items-center justify-between px-2 pb-1">
        <h4 className="text-xs font-bold uppercase tracking-wider text-ink-3">
          {plural(rows.length - invitedCount, 'member')}
          {invitedCount > 0 && ` · ${invitedCount} invited`}
        </h4>
        {isAdmin && (
          <Button variant="ghost" size="sm" onClick={() => setAddOpen(true)}>
            <UserPlus className="size-4" aria-hidden="true" /> Add people
          </Button>
        )}
      </div>
      <ul>
        {rows.map((r) => {
          const name = r.id === me ? 'You' : (r.p?.full_name ?? 'Unknown');
          return (
            <li key={r.id} className="flex items-center gap-1">
              <Link to={`/u/${r.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2">
                <Avatar profile={r.p ?? { id: r.id, full_name: '?', avatar_path: null }} size={40} online={Boolean(online[r.id])} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-ink">{name}</span>
                    {r.invited ? <Badge tone="muted">Invited</Badge> : r.role === 'admin' && <Badge>Admin</Badge>}
                  </span>
                  <span className="block truncate text-[13px] text-ink-3">
                    {[r.p?.role, r.p?.company].filter(Boolean).join(' · ') || (r.p ? `@${r.p.username}` : '')}
                  </span>
                </span>
              </Link>
              {isAdmin && r.id !== me && (
                <IconButton
                  label={`Options for ${name}`}
                  size="sm"
                  onClick={(e) => {
                    setTarget(r.id);
                    menu.toggle(e.currentTarget);
                  }}
                >
                  <MoreVertical />
                </IconButton>
              )}
            </li>
          );
        })}
      </ul>

      <Popover anchor={menu.anchor} open={menu.open && Boolean(targetRow)} onClose={menu.close} label={`Options for ${targetName}`}>
        {targetRow && (
          <>
            <MenuItem
              icon={<MessageCircle />}
              onClick={() =>
                void run(async () => {
                  const id = await openDirectWith(targetRow.id);
                  navigate(`/chats/${id}`);
                })
              }
            >
              Message {firstName(targetName)}
            </MenuItem>
            {targetRow.invited ? null : targetRow.role === 'admin' ? (
              <MenuItem
                icon={<ShieldOff />}
                onClick={() => void run(() => setGroupRole(conv.id, targetRow.id, 'member'), `${firstName(targetName)} is no longer an admin`)}
              >
                Remove as admin
              </MenuItem>
            ) : (
              <MenuItem
                icon={<ShieldCheck />}
                onClick={() => void run(() => setGroupRole(conv.id, targetRow.id, 'admin'), `${firstName(targetName)} is now an admin`)}
              >
                Make group admin
              </MenuItem>
            )}
            <MenuItem
              danger
              icon={<UserMinus />}
              onClick={() => {
                menu.close();
                void (async () => {
                  const ok = await confirmDialog(
                    targetRow.invited
                      ? { title: `Cancel ${firstName(targetName)}'s invite?`, confirmLabel: 'Cancel invite', danger: true }
                      : {
                          title: `Remove ${targetName}?`,
                          body: 'They will no longer see new messages in this group.',
                          confirmLabel: 'Remove',
                          danger: true,
                        },
                  );
                  if (ok)
                    await run(
                      () => removeGroupMember(conv.id, targetRow.id),
                      targetRow.invited ? 'Invite cancelled' : `${firstName(targetName)} was removed`,
                    );
                })();
              }}
            >
              {targetRow.invited ? 'Cancel invite' : 'Remove from group'}
            </MenuItem>
          </>
        )}
      </Popover>

      <AddMembersModal conv={conv} open={addOpen} onClose={() => setAddOpen(false)} />
    </section>
  );
}

function AddMembersModal({ conv, open, onClose }: { conv: Conversation; open: boolean; onClose: () => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const profiles = useTeam((s) => s.profiles);

  useEffect(() => {
    if (open) {
      setSelected([]);
      setBusy(false);
    }
  }, [open]);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const add = async () => {
    if (selected.length === 0) return;
    setBusy(true);
    try {
      await addGroupMembers(conv.id, selected);
      const invited = selected.filter((id) => profiles[id]?.is_private).length;
      const added = selected.length - invited;
      toast(
        [added > 0 && `Added ${plural(added, 'person', 'people')}`, invited > 0 && `invited ${plural(invited, 'person', 'people')}`]
          .filter(Boolean)
          .join(' · ')
          .replace(/^./, (c) => c.toUpperCase()),
        'success',
      );
      onClose();
    } catch (e) {
      toastError(e, 'Could not add people');
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add people"
      dismissible={!busy}
      footer={
        <Button onClick={() => void add()} disabled={selected.length === 0} loading={busy}>
          Add{selected.length ? ` (${selected.length})` : ''}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <SelectedChips ids={selected} onRemove={toggle} />
        <PeoplePicker
          mode="multi"
          selected={selected}
          onPick={toggle}
          exclude={conv.member_ids}
          autoFocus
          privateHint="Private account — they'll get an invite to join"
        />
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Edit group                                                           */
/* ------------------------------------------------------------------ */

function EditGroupModal({ conv, open, onClose }: { conv: Conversation; open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(conv.title ?? '');
    setDesc(conv.description ?? '');
    setPhoto(null);
    setRemovePhoto(false);
    setBusy(false);
    setError(null);
    // only when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const shownUrl = photoUrl ?? (removePhoto ? null : avatarUrl(conv.avatar_path));

  const save = async () => {
    const name = title.trim();
    if (!name) {
      setError('Give your group a name');
      return;
    }
    setBusy(true);
    try {
      let path = removePhoto ? null : conv.avatar_path;
      if (photo) path = await uploadGroupPhoto(photo);
      const old = conv.avatar_path;
      await updateGroup(conv.id, name, desc.trim() || null, path);
      const me = myId();
      if (old && old !== path && me && old.startsWith(`${me}/`)) void removeObjects(BUCKETS.avatars, [old]);
      toast('Group updated', 'success');
      onClose();
    } catch (e) {
      toastError(e, 'Could not save the group');
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit group"
      dismissible={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void save()} loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5 pt-1">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-dashed border-line bg-surface-2 text-ink-3 hover:border-brand-text hover:text-brand-text"
            aria-label="Change group photo"
          >
            {shownUrl ? <img src={shownUrl} alt="" className="size-full object-cover" /> : <Camera className="size-7" aria-hidden="true" />}
          </button>
          <div className="flex flex-col items-start gap-1">
            <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
              <Camera className="size-4" aria-hidden="true" /> {shownUrl ? 'Change photo' : 'Add photo'}
            </Button>
            {shownUrl && (
              <Button
                variant="ghost"
                size="sm"
                className="text-danger hover:text-danger"
                onClick={() => {
                  setPhoto(null);
                  setRemovePhoto(true);
                }}
              >
                <Trash2 className="size-4" aria-hidden="true" /> Remove photo
              </Button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) {
                setPhoto(f);
                setRemovePhoto(false);
              }
            }}
          />
        </div>
        <Field label="Group name" htmlFor="edit-group-title" error={error} required>
          <Input
            id="edit-group-title"
            value={title}
            maxLength={80}
            invalid={Boolean(error)}
            onChange={(e) => {
              setTitle(e.target.value);
              setError(null);
            }}
            data-autofocus
          />
        </Field>
        <Field label="Description" htmlFor="edit-group-desc" hint="Optional — what is this group about?">
          <Textarea id="edit-group-desc" value={desc} maxLength={500} rows={3} onChange={(e) => setDesc(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Shared photos, videos and files                                      */
/* ------------------------------------------------------------------ */

type SharedItem = { a: Attachment; m: Message };

function SharedContent({ convId }: { convId: string }) {
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [tab, setTab] = useState<'media' | 'files'>('media');
  const [showAll, setShowAll] = useState(false);
  // re-fetch when a message with attachments arrives or is deleted
  const version = useChat((s) => {
    const list = s.messages[convId];
    if (!list) return 0;
    let n = 0;
    for (const m of list) if (!m._status && !m.deleted_at && m.attachments.length > 0) n++;
    return n;
  });

  useEffect(() => {
    let alive = true;
    fetchSharedAttachments(convId)
      .then((rows) => alive && setMsgs(rows))
      .catch(() => alive && setMsgs((cur) => cur ?? []));
    return () => {
      alive = false;
    };
  }, [convId, version]);

  const media = useMemo<SharedItem[]>(
    () => (msgs ?? []).flatMap((m) => m.attachments.filter((a) => a.kind === 'image' || a.kind === 'video').map((a) => ({ a, m }))),
    [msgs],
  );
  const files = useMemo<SharedItem[]>(
    () => (msgs ?? []).flatMap((m) => m.attachments.filter((a) => a.kind === 'file' || a.kind === 'audio').map((a) => ({ a, m }))),
    [msgs],
  );

  const lightboxItems = useMemo<LightboxItem[]>(
    () =>
      media.map(({ a }) => ({
        bucket: BUCKETS.chat,
        path: a.path,
        kind: a.kind === 'video' ? 'video' : 'image',
        poster: a.poster ?? null,
        name: a.name,
      })),
    [media],
  );

  const LIMIT = 12;
  const shownMedia = showAll ? media : media.slice(0, LIMIT);
  const shownFiles = showAll ? files : files.slice(0, 6);
  const hidden = tab === 'media' ? media.length - shownMedia.length : files.length - shownFiles.length;

  return (
    <section className="border-t border-line px-4 py-3" aria-label="Shared media and files">
      <div className="mb-3 flex gap-1.5" role="tablist" aria-label="Shared content">
        {(
          [
            ['media', 'Media', media.length, ImageIcon],
            ['files', 'Files', files.length, FileText],
          ] as const
        ).map(([value, label, count, Icon]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => {
              setTab(value);
              setShowAll(false);
            }}
            className={cn(
              'flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors',
              tab === value ? 'bg-brand text-on-brand' : 'bg-surface-2 text-ink-2 hover:text-ink',
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
            {msgs !== null && <span className="tabular-nums opacity-80">{count}</span>}
          </button>
        ))}
      </div>

      {msgs === null ? (
        <div className="flex justify-center py-6 text-ink-3">
          <Spinner label="Loading shared files" />
        </div>
      ) : tab === 'media' ? (
        media.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-3">Photos and videos you share will show up here.</p>
        ) : (
          <ul className="grid grid-cols-3 gap-1">
            {shownMedia.map(({ a }, i) => (
              <li key={a.path}>
                <button
                  type="button"
                  onClick={() => openLightbox(lightboxItems, i)}
                  className="relative block aspect-square w-full overflow-hidden rounded-lg bg-surface-3"
                  aria-label={a.kind === 'video' ? 'Open video' : 'Open photo'}
                >
                  {a.kind === 'image' ? (
                    <SignedImage bucket={BUCKETS.chat} path={a.path} className="size-full" />
                  ) : a.poster ? (
                    <SignedImage bucket={BUCKETS.chat} path={a.poster} className="size-full" />
                  ) : (
                    <span className="grid size-full place-items-center bg-[#0b1213] text-white/80">
                      <Video className="size-6" aria-hidden="true" />
                    </span>
                  )}
                  {a.kind === 'video' && (
                    <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      <Play className="size-2.5 fill-white" aria-hidden="true" />
                      {a.duration ? formatDuration(a.duration) : 'Video'}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )
      ) : files.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-3">Documents and voice messages you share will show up here.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shownFiles.map(({ a, m }) => (
            <li key={a.path}>
              {a.kind === 'audio' ? (
                <div className="rounded-xl bg-surface-2 px-2 py-1.5">
                  <AudioPlayer bucket={BUCKETS.chat} path={a.path} duration={a.duration} />
                </div>
              ) : (
                <FileCard bucket={BUCKETS.chat} path={a.path} name={a.name} size={a.size} mime={a.mime} className="w-full" />
              )}
              <p className="mt-1 px-1 text-xs text-ink-3">
                {m.sender_id === myId() ? 'You' : profileName(m.sender_id)} · {formatListTime(m.created_at)}
              </p>
            </li>
          ))}
        </ul>
      )}

      {hidden > 0 && (
        <Button variant="ghost" size="sm" block className="mt-2" onClick={() => setShowAll(true)}>
          Show {hidden} more
        </Button>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Block                                                                */
/* ------------------------------------------------------------------ */

function BlockSection({ conv }: { conv: Conversation }) {
  const otherId = otherMemberId(conv);
  const other = useTeam((s) => (otherId ? s.profiles[otherId] : undefined));
  const blocked = useIsBlocked(otherId);
  const [busy, setBusy] = useState(false);
  if (!otherId || otherId === myId()) return null;
  const name = other?.full_name ?? 'this person';
  return (
    <section className="border-t border-line px-4 py-4">
      <Button
        variant={blocked ? 'secondary' : 'danger-soft'}
        block
        loading={busy}
        onClick={async () => {
          setBusy(true);
          if (blocked) await unblockPerson(otherId, name);
          else await askToBlock(otherId, name);
          setBusy(false);
        }}
      >
        {blocked ? <UserX className="size-4" aria-hidden="true" /> : <Ban className="size-4" aria-hidden="true" />}
        {blocked ? `Unblock ${firstName(name)}` : `Block ${firstName(name)}`}
      </Button>
      {!blocked && <p className="mt-2 text-center text-[12px] text-ink-3">They won't be able to message you or add you to groups.</p>}
    </section>
  );
}
