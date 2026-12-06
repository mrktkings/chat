import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { AlertTriangle, AtSign, Camera, Check, Eye, EyeOff, Globe, Lock, ShieldCheck, X } from 'lucide-react';
import { USERNAME_RE } from '../lib/config';
import { errorMessage } from '../lib/supabase';
import { cn } from '../lib/utils';
import { fetchSignupInfo, signIn, signUp, SignUpError } from '../stores/auth';
import { uploadMyAvatar } from '../stores/profile';
import { toast } from '../stores/toast';
import type { Gender } from '../types';
import { Button, Field, IconButton, Input, Segmented } from '../components/ui';
import { DesktopHero, MobileHero } from '../components/HeroScene';
import { markWelcome } from '../components/WelcomeModal';

type Mode = 'login' | 'signup';

export default function AuthPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const mode: Mode = location.pathname.startsWith('/signup') ? 'signup' : 'login';
  const setMode = (m: Mode) => navigate(m === 'signup' ? '/signup' : '/login', { replace: true });

  return (
    <div className="min-h-dvh bg-bg lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
      <DesktopHero />
      <MobileHero />
      <main className="relative flex flex-col items-center px-4 pb-10 pt-6 sm:px-8 lg:min-h-dvh lg:justify-center lg:py-10">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-24 hidden aspect-square w-full max-w-[420px] -translate-x-1/2 rounded-full bg-brand/15 blur-3xl dark:block"
        />
        <div className="relative w-full max-w-[440px] animate-rise">
          <div className="rounded-[1.75rem] border border-line bg-surface/90 p-5 shadow-pop backdrop-blur-xl sm:p-8">
            <div className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-surface-2 p-1" role="tablist" aria-label="Account">
              {(['login', 'signup'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={cn(
                    'h-10 rounded-xl text-[15px] font-semibold transition-[background-color,color,box-shadow] duration-200',
                    mode === m ? 'bg-brand-gradient text-white shadow-glow' : 'text-ink-2 hover:text-ink',
                  )}
                >
                  {m === 'login' ? 'Log in' : 'Create account'}
                </button>
              ))}
            </div>
            {mode === 'login' ? <LoginForm onSwitch={() => setMode('signup')} /> : <SignupForm onSwitch={() => setMode('login')} />}
          </div>
          <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-ink-3">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Private to your team · Only members can see chats and posts
          </p>
        </div>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  invalid,
  describedBy,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        invalid={invalid}
        aria-describedby={describedBy}
        className="pr-12"
      />
      <IconButton label={show ? 'Hide password' : 'Show password'} size="sm" className="absolute right-1 top-1" onClick={() => setShow((s) => !s)}>
        {show ? <EyeOff /> : <Eye />}
      </IconButton>
    </div>
  );
}

function cleanUsername(v: string) {
  return v.trim().replace(/^@+/, '').toLowerCase();
}

function LoginForm({ onSwitch }: { onSwitch: () => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const u = cleanUsername(username);
    if (!u || !password) {
      setError('Enter your username and password');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signIn(u, password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-[1.7rem] font-bold tracking-tight text-ink">Welcome back</h2>
        <p className="mt-1 text-[15px] text-ink-2">Log in with your username and password.</p>
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft px-3.5 py-3 text-sm text-danger">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error}
        </div>
      )}

      <Field label="Username" htmlFor="login-username">
        <div className="relative">
          <AtSign className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <Input
            id="login-username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="pl-9"
            data-autofocus
            autoFocus
          />
        </div>
      </Field>

      <Field label="Password" htmlFor="login-password">
        <PasswordInput id="login-password" value={password} onChange={setPassword} autoComplete="current-password" />
      </Field>

      <Button type="submit" size="lg" block loading={busy} className="mt-1">
        Log in
      </Button>

      <p className="text-center text-sm text-ink-2">
        New here?{' '}
        <button type="button" onClick={onSwitch} className="font-semibold text-brand-text hover:underline">
          Create an account
        </button>
      </p>
    </form>
  );
}

/* ------------------------------------------------------------------ */

interface SignupState {
  full_name: string;
  username: string;
  password: string;
  company: string;
  role: string;
  gender: Gender | null;
  is_private: boolean;
  invite_code: string;
}

const FIELD_ORDER: Array<keyof SignupState> = ['full_name', 'username', 'password', 'company', 'role', 'gender', 'invite_code'];

function SignupForm({ onSwitch }: { onSwitch: () => void }) {
  const [form, setForm] = useState<SignupState>({
    full_name: '',
    username: '',
    password: '',
    company: '',
    role: '',
    gender: null,
    is_private: false,
    invite_code: '',
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<keyof SignupState, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<{ reachable: boolean; inviteRequired: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    void fetchSignupInfo().then((i) => alive && setInfo(i));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!photo) {
      setPhotoUrl(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const update = <K extends keyof SignupState>(key: K, value: SignupState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  const validate = (): Partial<Record<keyof SignupState, string>> => {
    const e: Partial<Record<keyof SignupState, string>> = {};
    const name = form.full_name.trim();
    if (!name) e.full_name = 'Enter your full name';
    else if (name.length > 80) e.full_name = 'Keep it under 80 characters';
    const u = cleanUsername(form.username);
    if (!u) e.username = 'Choose a username';
    else if (u.length < 3 || u.length > 24 || !USERNAME_RE.test(u)) {
      e.username = 'Use 3–24 letters or numbers (dot and underscore allowed in between)';
    }
    if (form.password.length < 6) e.password = 'Use at least 6 characters';
    else if (form.password.length > 72) e.password = 'Use 72 characters or fewer';
    if (!form.company.trim()) e.company = 'Enter your company';
    if (!form.gender) e.gender = 'Choose one';
    if (info?.inviteRequired && !form.invite_code.trim()) e.invite_code = 'Enter the invite code from your admin';
    return e;
  };

  const focusFirst = (e: Partial<Record<keyof SignupState, string>>) => {
    const first = FIELD_ORDER.find((k) => e[k]);
    if (first) document.getElementById(`su-${first}`)?.focus();
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      focusFirst(e);
      return;
    }
    setBusy(true);
    markWelcome(true); // the welcome card opens once the app has loaded
    try {
      await signUp({
        full_name: form.full_name.trim().replace(/\s+/g, ' '),
        username: cleanUsername(form.username),
        password: form.password,
        company: form.company.trim(),
        role: form.role.trim() || undefined,
        gender: form.gender as Gender,
        is_private: form.is_private,
        invite_code: form.invite_code.trim() || undefined,
      });
      if (photo) {
        // continues in the background after the app opens
        uploadMyAvatar(photo).catch(() => toast('Your photo could not be uploaded — add it from Settings', 'error'));
      }
    } catch (err) {
      markWelcome(false);
      setBusy(false);
      if (err instanceof SignUpError) {
        const fe = err.fieldErrors as Partial<Record<keyof SignupState, string>>;
        setErrors(fe);
        setFormError(err.message);
        focusFirst(fe);
      } else {
        setFormError(errorMessage(err));
      }
    }
  };

  const err = (k: keyof SignupState) => errors[k];
  const described = (k: keyof SignupState) => (errors[k] ? `su-${k}-error` : undefined);

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-[1.7rem] font-bold tracking-tight text-ink">Create your account</h2>
        <p className="mt-1 text-[15px] text-ink-2">Takes less than a minute.</p>
      </div>

      {info && !info.reachable && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft px-3.5 py-3 text-sm text-danger">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Sign-up isn't set up yet — the <b>fc-signup</b> function is not reachable. Ask your admin (see README).
          </span>
        </div>
      )}
      {formError && (
        <div role="alert" className="flex items-start gap-2 rounded-xl bg-danger-soft px-3.5 py-3 text-sm text-danger">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {formError}
        </div>
      )}

      {/* photo */}
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="group relative grid size-20 shrink-0 place-items-center overflow-hidden rounded-full border-2 border-dashed border-brand-text/50 bg-brand-soft text-brand-text transition-[border-color,transform] duration-200 hover:scale-105 hover:border-brand-text"
          aria-label={photo ? 'Change profile photo' : 'Add profile photo'}
        >
          {photoUrl ? <img src={photoUrl} alt="" className="size-full object-cover" /> : <Camera className="size-7" aria-hidden="true" />}
        </button>
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink">Profile photo</p>
          <p className="text-[13px] text-ink-3">Optional — helps your team recognise you.</p>
          <div className="mt-1.5 flex gap-3">
            <button type="button" onClick={() => fileRef.current?.click()} className="text-sm font-semibold text-brand-text hover:underline">
              {photo ? 'Change' : 'Upload photo'}
            </button>
            {photo && (
              <button
                type="button"
                onClick={() => setPhoto(null)}
                className="inline-flex items-center gap-1 text-sm font-semibold text-ink-2 hover:text-danger"
              >
                <X className="size-3.5" aria-hidden="true" /> Remove
              </button>
            )}
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            if (!f.type.startsWith('image/')) {
              toast('Please choose an image', 'error');
              return;
            }
            setPhoto(f);
          }}
        />
      </div>

      <Field label="Full name" htmlFor="su-full_name" error={err('full_name')} required>
        <Input
          id="su-full_name"
          value={form.full_name}
          onChange={(e) => update('full_name', e.target.value)}
          autoComplete="name"
          invalid={!!err('full_name')}
          aria-describedby={described('full_name')}
          maxLength={80}
        />
      </Field>

      <Field label="Username" htmlFor="su-username" error={err('username')} hint="You'll use this to log in." required>
        <div className="relative">
          <AtSign className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
          <Input
            id="su-username"
            value={form.username}
            onChange={(e) => update('username', e.target.value.replace(/\s+/g, '').toLowerCase())}
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="pl-9"
            invalid={!!err('username')}
            aria-describedby={described('username')}
            maxLength={24}
          />
        </div>
      </Field>

      <Field label="Password" htmlFor="su-password" error={err('password')} hint="At least 6 characters." required>
        <PasswordInput
          id="su-password"
          value={form.password}
          onChange={(v) => update('password', v)}
          autoComplete="new-password"
          invalid={!!err('password')}
          describedBy={described('password')}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company" htmlFor="su-company" error={err('company')} required>
          <Input
            id="su-company"
            value={form.company}
            onChange={(e) => update('company', e.target.value)}
            autoComplete="organization"
            invalid={!!err('company')}
            aria-describedby={described('company')}
            maxLength={80}
          />
        </Field>
        <Field
          label={
            <>
              Role <span className="font-normal text-ink-3">(optional)</span>
            </>
          }
          htmlFor="su-role"
          error={err('role')}
        >
          <Input
            id="su-role"
            value={form.role}
            onChange={(e) => update('role', e.target.value)}
            autoComplete="organization-title"
            placeholder="e.g. Designer"
            invalid={!!err('role')}
            aria-describedby={described('role')}
            maxLength={80}
          />
        </Field>
      </div>

      <div>
        <Field label="Gender" htmlFor="su-gender" error={err('gender')} required>
          <div id="su-gender" tabIndex={-1} className="outline-none">
            <Segmented<Gender>
              label="Gender"
              value={form.gender}
              onChange={(v) => update('gender', v)}
              invalid={!!err('gender')}
              options={[
                { value: 'male', label: 'Male' },
                { value: 'female', label: 'Female' },
              ]}
            />
          </div>
        </Field>
      </div>

      <AccountType value={form.is_private} onChange={(v) => update('is_private', v)} />

      {info?.inviteRequired && (
        <Field label="Team invite code" htmlFor="su-invite_code" error={err('invite_code')} hint="Ask your admin for this code." required>
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
            <Input
              id="su-invite_code"
              value={form.invite_code}
              onChange={(e) => update('invite_code', e.target.value)}
              autoComplete="off"
              className="pl-9"
              invalid={!!err('invite_code')}
              aria-describedby={described('invite_code')}
            />
          </div>
        </Field>
      )}

      <Button type="submit" size="lg" block loading={busy} className="mt-1">
        {busy ? 'Creating your account…' : 'Create account'}
      </Button>

      <p className="text-center text-sm text-ink-2">
        Already have an account?{' '}
        <button type="button" onClick={onSwitch} className="font-semibold text-brand-text hover:underline">
          Log in
        </button>
      </p>
    </form>
  );
}

/* ------------------------------------------------------------------ */

const ACCOUNT_TYPES = [
  { value: false, icon: Globe, title: 'Public', text: 'Anyone on the team can message you.' },
  { value: true, icon: Lock, title: 'Private', text: 'People send a request first — you choose who can chat.' },
];

/** Public or private account; can be changed any time in Settings. */
function AccountType({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-ink">Account type</legend>
      <div role="radiogroup" aria-label="Account type" className="grid grid-cols-2 gap-2">
        {ACCOUNT_TYPES.map(({ value: v, icon: Icon, title, text }) => {
          const selected = value === v;
          return (
            <button
              key={title}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(v)}
              className={cn(
                'relative flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition-[border-color,background-color,box-shadow] duration-200',
                selected ? 'border-brand-text bg-brand-soft shadow-glow' : 'border-line bg-surface hover:border-ink-3',
              )}
            >
              <span
                className={cn('grid size-8 place-items-center rounded-full', selected ? 'bg-brand-gradient text-white' : 'bg-surface-2 text-ink-2')}
              >
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="text-[15px] font-semibold text-ink">{title}</span>
              <span className="text-[12.5px] leading-snug text-ink-2">{text}</span>
              {selected && (
                <span className="absolute right-2.5 top-2.5 grid size-5 animate-pop-in place-items-center rounded-full bg-brand-gradient text-white">
                  <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="text-[13px] text-ink-3">You can change this any time in Settings.</p>
    </fieldset>
  );
}
