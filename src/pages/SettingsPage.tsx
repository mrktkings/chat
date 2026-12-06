import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Check,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  Monitor,
  Moon,
  MoreHorizontal,
  Pencil,
  ShieldCheck,
  ShieldOff,
  Sun,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { APP_NAME } from '../lib/config';
import { isIos, isStandalone, promptInstall, useInstall } from '../lib/install';
import { desktopEnabled, notificationsSupported, setDesktopEnabled, setSoundEnabled, soundEnabled } from '../lib/notify';
import { ACCENTS, WALLPAPERS, getThemePref, setAccent, setThemePref, setWallpaper, useLook, type ThemePref } from '../lib/theme';
import { cn } from '../lib/utils';
import { signOut, useAuth } from '../stores/auth';
import { changePassword, updateMyProfile, type ProfilePatch } from '../stores/profile';
import { useBlocks } from '../stores/blocks';
import { matchesQuery, useTeam } from '../stores/team';
import { toast, toastError } from '../stores/toast';
import type { Presence, Profile } from '../types';
import { confirmSetActive, confirmSetAdmin } from '../components/adminActions';
import { Avatar } from '../components/Avatar';
import { ChatWallpaper, StarField } from '../components/art';
import { unblockPerson } from '../components/blockActions';
import { EditProfileModal } from '../components/EditProfileModal';
import { SearchInput } from '../components/PeoplePicker';
import { Badge, Button, Field, IconButton, Input, Segmented, Switch } from '../components/ui';
import { confirmDialog } from '../components/ui/Confirm';
import { Modal } from '../components/ui/Modal';
import { MenuItem, Popover, useMenu } from '../components/ui/Popover';

export default function SettingsPage() {
  const me = useAuth((s) => s.profile);
  const [editOpen, setEditOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [theme, setTheme] = useState<ThemePref>(getThemePref);
  const [desktop, setDesktop] = useState(desktopEnabled);
  const [sound, setSound] = useState(soundEnabled);
  const installEvent = useInstall((s) => s.event);
  const standalone = isStandalone();

  const toggleDesktop = async (on: boolean) => {
    const ok = await setDesktopEnabled(on);
    setDesktop(ok);
    if (on && !ok) {
      toast(
        notificationsSupported() && Notification.permission === 'denied'
          ? 'Notifications are blocked — allow them in your browser’s site settings'
          : 'Notifications are not supported in this browser',
        'error',
      );
    }
  };

  const logout = async () => {
    const ok = await confirmDialog({
      title: 'Sign out?',
      body: 'You can sign back in any time with your username and password.',
      confirmLabel: 'Sign out',
    });
    if (ok) await signOut();
  };

  if (!me) return null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="shrink-0 border-b border-line bg-surface pt-safe md:border-transparent md:bg-transparent">
        <div className="mx-auto flex h-16 max-w-[640px] items-center px-4">
          <h1 className="font-display text-[1.75rem] font-bold tracking-tight text-ink">Settings</h1>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="mx-auto flex max-w-[640px] flex-col gap-4 px-3 pb-10 pt-3 sm:px-4 md:pt-1">
          <section className="animate-rise overflow-hidden rounded-3xl border border-line bg-surface shadow-soft" aria-label="Your profile">
            <div className="relative h-24 bg-hero">
              <StarField count={22} seed={13} />
            </div>
            <div className="-mt-10 flex items-end gap-4 px-4">
              <div className="rounded-full bg-surface p-1">
                <Avatar profile={me} size={80} ring online presence={me.presence === 'dnd' ? 'dnd' : me.presence === 'away' ? 'away' : 'online'} />
              </div>
              <div className="min-w-0 flex-1 pb-1">
                <p className="flex items-center gap-1.5 truncate font-display text-xl font-semibold text-ink">
                  {me.full_name}
                  {me.is_private && <Lock className="size-4 shrink-0 text-ink-3" aria-label="Private account" />}
                </p>
                <p className="truncate text-sm text-ink-3">
                  @{me.username}
                  {me.role ? ` · ${me.role}` : ''}
                </p>
              </div>
              {me.is_admin && <Badge className="mb-2">App admin</Badge>}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 px-4 pb-4">
              <Button variant="secondary" onClick={() => setEditOpen(true)}>
                <Pencil className="size-4" aria-hidden="true" /> Edit profile
              </Button>
              <Link
                to={`/u/${me.id}`}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-[15px] font-semibold text-ink transition-colors hover:bg-surface-2"
              >
                View profile
              </Link>
            </div>
          </section>

          <StatusSection me={me} />

          <PrivacySection me={me} />

          <Section title="Appearance">
            <div className="py-3">
              <p className="mb-2 text-[15px] font-medium text-ink">Theme</p>
              <Segmented<ThemePref>
                label="Theme"
                value={theme}
                onChange={(v) => {
                  setTheme(v);
                  setThemePref(v);
                }}
                options={[
                  { value: 'dark', label: 'Dark', icon: <Moon aria-hidden="true" /> },
                  { value: 'light', label: 'Light', icon: <Sun aria-hidden="true" /> },
                  { value: 'system', label: 'Auto', icon: <Monitor aria-hidden="true" /> },
                ]}
              />
            </div>
            <AccentPicker />
            <WallpaperPicker />
          </Section>

          <Section title="Notifications">
            <Switch
              label="Desktop notifications"
              description={
                notificationsSupported() ? 'Get an alert for new messages when the app is in the background' : 'Not supported in this browser'
              }
              checked={desktop}
              disabled={!notificationsSupported()}
              onChange={(v) => void toggleDesktop(v)}
            />
            <Switch
              label="Message sounds"
              description="A soft sound when a new message arrives"
              checked={sound}
              onChange={(v) => {
                setSound(v);
                setSoundEnabled(v);
              }}
            />
          </Section>

          {!standalone && (installEvent || isIos()) && (
            <Section title="Install the app">
              <div className="flex items-center gap-3 py-3">
                <p className="min-w-0 flex-1 text-sm text-ink-2">
                  {installEvent
                    ? `Add ${APP_NAME} to your home screen or desktop for quick access and a full-screen experience.`
                    : `On iPhone or iPad: tap the Share button in Safari, then “Add to Home Screen”.`}
                </p>
                {installEvent && (
                  <Button
                    size="sm"
                    onClick={async () => {
                      if (await promptInstall()) toast('Installed!', 'success');
                    }}
                  >
                    <Download className="size-4" aria-hidden="true" /> Install
                  </Button>
                )}
              </div>
            </Section>
          )}

          <Section title="Account">
            <Row icon={<KeyRound />} label="Change password" onClick={() => setPwOpen(true)} />
            <Row icon={<LogOut />} label="Sign out" danger onClick={() => void logout()} />
          </Section>

          {me.is_admin && <AdminMembers />}

          <p className="px-2 pt-2 text-center text-xs text-ink-3">
            {APP_NAME} · your team’s private space. Messages, files and posts are stored in your company’s own Supabase project.
          </p>
        </div>
      </div>

      <EditProfileModal open={editOpen} onClose={() => setEditOpen(false)} />
      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
    </div>
  );
}

function AccentPicker() {
  const accent = useLook((s) => s.accent);
  return (
    <div className="border-t border-line py-3">
      <p className="text-[15px] font-medium text-ink">Colour vibe</p>
      <p className="mb-3 text-[13px] text-ink-3">Repaints buttons, bubbles and highlights. Saved on this device.</p>
      <div role="radiogroup" aria-label="Colour vibe" className="grid grid-cols-5 gap-2">
        {ACCENTS.map((a) => {
          const on = a.value === accent;
          return (
            <button
              key={a.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setAccent(a.value)}
              className="group flex flex-col items-center gap-1.5 rounded-2xl py-1.5 transition-colors hover:bg-surface-2"
            >
              <span
                className={cn(
                  'grid size-11 place-items-center rounded-full text-white shadow-soft ring-offset-2 ring-offset-surface transition-transform duration-200 group-hover:scale-110',
                  on && 'ring-2 ring-ink',
                )}
                style={{ backgroundImage: a.swatch }}
              >
                {on && <Check className="size-5 animate-pop-in" strokeWidth={3} aria-hidden="true" />}
              </span>
              <span className={cn('text-xs font-semibold', on ? 'text-ink' : 'text-ink-3')}>{a.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WallpaperPicker() {
  const wallpaper = useLook((s) => s.wallpaper);
  return (
    <div className="border-t border-line py-3">
      <p className="mb-3 text-[15px] font-medium text-ink">Chat wallpaper</p>
      <div role="radiogroup" aria-label="Chat wallpaper" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {WALLPAPERS.map((w) => {
          const on = w.value === wallpaper;
          return (
            <button
              key={w.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setWallpaper(w.value)}
              className={cn(
                'group overflow-hidden rounded-2xl border text-left transition-[border-color,box-shadow] duration-200',
                on ? 'border-brand-text shadow-glow' : 'border-line hover:border-brand-text/50',
              )}
            >
              <span className="relative block h-20 overflow-hidden bg-chat">
                <ChatWallpaper kind={w.value} />
                <span className="absolute left-2 top-3 h-4 w-14 rounded-full rounded-bl-sm bg-bubble-in shadow-soft" />
                <span className="absolute right-2 top-9 h-4 w-12 rounded-full rounded-br-sm bg-brand-gradient" />
                <span className="absolute left-2 top-[3.75rem] h-3.5 w-9 rounded-full rounded-bl-sm bg-bubble-in shadow-soft" />
              </span>
              <span className="flex items-center justify-between px-2.5 py-1.5 text-xs font-semibold text-ink">
                {w.label}
                {on && <Check className="size-3.5 text-brand-text" strokeWidth={3} aria-hidden="true" />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="animate-rise rounded-2xl border border-line bg-surface px-4 py-1 shadow-soft" aria-label={title}>
      <h2 className="pb-1 pt-3 text-xs font-bold uppercase tracking-wider text-ink-3">{title}</h2>
      <div className="divide-y divide-line">{children}</div>
    </section>
  );
}

function Row({ icon, label, onClick, danger }: { icon: ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        '-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-3 text-left text-[15px] font-medium transition-colors hover:bg-surface-2 [&>svg]:size-5',
        danger ? 'text-danger' : 'text-ink',
      )}
    >
      <span
        className={cn('grid size-9 place-items-center rounded-xl [&_svg]:size-[18px]', danger ? 'bg-danger-soft' : 'bg-surface-2 text-ink-2')}
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="flex-1">{label}</span>
      {!danger && <ChevronRight className="text-ink-3" aria-hidden="true" />}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Status: availability + a short custom status                         */
/* ------------------------------------------------------------------ */

const AVAILABILITY: Array<{ value: Presence; label: string; hint: string; dot: string }> = [
  { value: 'active', label: 'Active', hint: 'Shown as online when the app is open', dot: 'bg-online' },
  { value: 'away', label: 'Away', hint: 'Let people know you may reply later', dot: 'bg-away' },
  { value: 'dnd', label: 'Do not disturb', hint: 'Silences message sounds and pop-ups', dot: 'bg-dnd' },
];

const STATUS_PRESETS = ['In a meeting', 'Working from home', 'On a break', 'Commuting', 'Out sick', 'On holiday'];
const STATUS_MAX = 80;

function StatusSection({ me }: { me: Profile }) {
  const [text, setText] = useState(me.status_text ?? '');
  const [saving, setSaving] = useState(false);
  const saved = me.status_text ?? '';
  const dirty = text.trim() !== saved;

  const save = async (patch: ProfilePatch, done?: string) => {
    try {
      await updateMyProfile(patch);
      if (done) toast(done, 'success');
    } catch (e) {
      toastError(e, 'Could not update your status');
    }
  };

  const saveText = async (value: string) => {
    const clean = value.trim().slice(0, STATUS_MAX);
    setText(clean);
    setSaving(true);
    await save({ status_text: clean || null }, clean ? 'Status updated' : 'Status cleared');
    setSaving(false);
  };

  return (
    <Section title="Your status">
      <div className="py-3">
        <p className="mb-2 text-[15px] font-medium text-ink">Availability</p>
        <div role="radiogroup" aria-label="Availability" className="grid gap-2 sm:grid-cols-3">
          {AVAILABILITY.map((a) => {
            const selected = (me.presence ?? 'active') === a.value;
            return (
              <button
                key={a.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => !selected && void save({ presence: a.value })}
                className={cn(
                  'flex items-start gap-2.5 rounded-2xl border p-3 text-left transition-[border-color,background-color,box-shadow] duration-200',
                  selected ? 'border-brand-text bg-brand-soft shadow-glow' : 'border-line hover:border-ink-3',
                )}
              >
                <span className={cn('mt-1 size-3 shrink-0 rounded-full ring-2 ring-surface', a.dot)} aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block text-[15px] font-semibold text-ink">{a.label}</span>
                  <span className="block text-[12.5px] leading-snug text-ink-2">{a.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <form
        className="py-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (dirty) void saveText(text);
        }}
      >
        <label htmlFor="status-text" className="mb-2 block text-[15px] font-medium text-ink">
          Custom status
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Input
              id="status-text"
              value={text}
              maxLength={STATUS_MAX}
              placeholder="What are you up to?"
              onChange={(e) => setText(e.target.value)}
              className="pr-10"
            />
            {text && (
              <IconButton label="Clear status" size="sm" className="absolute right-1 top-1" onClick={() => void saveText('')}>
                <X />
              </IconButton>
            )}
          </div>
          <Button type="submit" disabled={!dirty} loading={saving}>
            <Check className="size-4" aria-hidden="true" /> Save
          </Button>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {STATUS_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => void saveText(p)}
              className={cn(
                'relative h-8 rounded-full px-3 text-[13px] font-medium transition-colors pointer-coarse:after:absolute pointer-coarse:after:-inset-y-1.5 pointer-coarse:after:inset-x-0',
                saved === p ? 'bg-brand-gradient text-white' : 'bg-surface-2 text-ink-2 hover:text-ink',
              )}
            >
              {p}
            </button>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-ink-3">Shown on your profile and in chats. Everyone on the team can see it.</p>
      </form>
    </Section>
  );
}

/* ------------------------------------------------------------------ */
/* Privacy: private account + blocked people                            */
/* ------------------------------------------------------------------ */

function PrivacySection({ me }: { me: Profile }) {
  const blockedIds = useBlocks((s) => s.ids);
  const profiles = useTeam((s) => s.profiles);
  const [busyId, setBusyId] = useState<string | null>(null);
  const blocked = Object.keys(blockedIds)
    .map((id) => profiles[id] ?? ({ id, full_name: 'Unknown', avatar_path: null, username: '' } as unknown as Profile))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const setPrivate = async (on: boolean) => {
    try {
      await updateMyProfile({ is_private: on });
      toast(on ? 'Your account is private — new people send a request first' : 'Your account is public', 'success');
    } catch (e) {
      toastError(e, 'Could not change your privacy');
    }
  };

  return (
    <Section title="Privacy">
      <Switch
        label="Private account"
        description={
          me.is_private
            ? 'People you haven’t chatted with send a message request, and group invites need your OK.'
            : 'Anyone on the team can message you and add you to groups.'
        }
        checked={me.is_private}
        onChange={(v) => void setPrivate(v)}
      />
      <div className="py-3">
        <p className="text-[15px] font-medium text-ink">Blocked people</p>
        {blocked.length === 0 ? (
          <p className="mt-1 text-[13px] text-ink-3">You haven’t blocked anyone. Blocked people can’t message you or add you to groups.</p>
        ) : (
          <ul className="mt-2 flex flex-col gap-1">
            {blocked.map((p) => (
              <li key={p.id} className="flex items-center gap-3 py-1.5">
                <Avatar profile={p} size={36} />
                <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">{p.full_name}</span>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busyId === p.id}
                  onClick={async () => {
                    setBusyId(p.id);
                    await unblockPerson(p.id, p.full_name);
                    setBusyId(null);
                  }}
                >
                  Unblock
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ */

function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ current?: string; next?: string; confirm?: string }>({});

  const reset = () => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setShow(false);
    setBusy(false);
    setErrors({});
  };

  const close = () => {
    reset();
    onClose();
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const errs: typeof errors = {};
    if (!current) errs.current = 'Enter your current password';
    if (next.length < 6) errs.next = 'Use at least 6 characters';
    else if (next.length > 72) errs.next = 'Use 72 characters or fewer';
    else if (next === current) errs.next = 'Choose a different password';
    if (!errs.next && confirm !== next) errs.confirm = "Passwords don't match";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await changePassword(current, next);
      toast('Password changed', 'success');
      close();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/current password/i.test(msg)) setErrors({ current: msg });
      else toastError(err, 'Could not change the password');
      setBusy(false);
    }
  };

  const type = show ? 'text' : 'password';
  return (
    <Modal
      open={open}
      onClose={close}
      title="Change password"
      size="sm"
      dismissible={!busy}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            Change password
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4" noValidate>
        <Field label="Current password" htmlFor="pw-current" error={errors.current}>
          <Input
            id="pw-current"
            type={type}
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
            invalid={Boolean(errors.current)}
            data-autofocus
          />
        </Field>
        <Field label="New password" htmlFor="pw-next" error={errors.next} hint="At least 6 characters">
          <div className="relative">
            <Input
              id="pw-next"
              type={type}
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoComplete="new-password"
              invalid={Boolean(errors.next)}
              className="pr-12"
            />
            <IconButton
              label={show ? 'Hide passwords' : 'Show passwords'}
              size="sm"
              className="absolute right-1 top-1"
              onClick={() => setShow((s) => !s)}
            >
              {show ? <EyeOff /> : <Eye />}
            </IconButton>
          </div>
        </Field>
        <Field label="Repeat new password" htmlFor="pw-confirm" error={errors.confirm}>
          <Input
            id="pw-confirm"
            type={type}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
            invalid={Boolean(errors.confirm)}
          />
        </Field>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------ */
/* Admin: manage members                                                */
/* ------------------------------------------------------------------ */

function AdminMembers() {
  const profiles = useTeam((s) => s.profiles);
  const meId = useAuth((s) => s.profile?.id);
  const [q, setQ] = useState('');
  const [target, setTarget] = useState<Profile | null>(null);
  const menu = useMenu();

  const list = useMemo(
    () =>
      Object.values(profiles)
        .filter((p) => matchesQuery(p, q))
        .sort((a, b) => Number(a.active) - Number(b.active) || Number(b.is_admin) - Number(a.is_admin) || a.full_name.localeCompare(b.full_name)),
    [profiles, q],
  );
  const deactivated = Object.values(profiles).filter((p) => !p.active).length;

  return (
    <Section title="Admin · Members">
      <div className="py-3">
        <p className="mb-3 text-sm text-ink-2">
          Deactivate people who left the team, or give someone admin rights.
          {deactivated > 0 && ` ${deactivated} deactivated.`}
        </p>
        <SearchInput value={q} onChange={setQ} placeholder="Search members" />
        <ul className="mt-2 max-h-[420px] overflow-y-auto scroll-thin">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <Link to={`/u/${p.id}`} className={cn('flex min-w-0 flex-1 items-center gap-3', !p.active && 'opacity-60')}>
                <Avatar profile={p} size={40} />
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[15px] font-semibold text-ink">{p.full_name}</span>
                    {p.is_admin && <Badge>Admin</Badge>}
                    {!p.active && <Badge tone="danger">Deactivated</Badge>}
                  </span>
                  <span className="block truncate text-[13px] text-ink-3">
                    @{p.username}
                    {p.role ? ` · ${p.role}` : ''}
                  </span>
                </span>
              </Link>
              {p.id === meId ? (
                <span className="px-2 text-xs font-medium text-ink-3">You</span>
              ) : (
                <IconButton
                  label={`Manage ${p.full_name}`}
                  size="sm"
                  onClick={(e) => {
                    setTarget(p);
                    menu.toggle(e.currentTarget);
                  }}
                >
                  <MoreHorizontal />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      </div>

      <Popover anchor={menu.anchor} open={menu.open && Boolean(target)} onClose={menu.close} label="Manage member">
        {target && (
          <>
            {target.is_admin ? (
              <MenuItem
                icon={<ShieldOff />}
                onClick={() => {
                  menu.close();
                  void confirmSetAdmin(target, false);
                }}
              >
                Remove admin rights
              </MenuItem>
            ) : (
              <MenuItem
                icon={<ShieldCheck />}
                onClick={() => {
                  menu.close();
                  void confirmSetAdmin(target, true);
                }}
              >
                Make app admin
              </MenuItem>
            )}
            {target.active ? (
              <MenuItem
                danger
                icon={<UserX />}
                onClick={() => {
                  menu.close();
                  void confirmSetActive(target, false);
                }}
              >
                Deactivate account
              </MenuItem>
            ) : (
              <MenuItem
                icon={<UserCheck />}
                onClick={() => {
                  menu.close();
                  void confirmSetActive(target, true);
                }}
              >
                Reactivate account
              </MenuItem>
            )}
          </>
        )}
      </Popover>
    </Section>
  );
}
