import { create } from 'zustand';
import type { Session } from '@supabase/supabase-js';
import { supabase, errorMessage } from '../lib/supabase';
import { AUTH_EMAIL_DOMAIN, SIGNUP_FUNCTION } from '../lib/config';
import type { Gender, Profile } from '../types';

type Problem = null | 'no-profile' | 'inactive' | 'error';

interface AuthState {
  status: 'loading' | 'signedOut' | 'signedIn';
  session: Session | null;
  profile: Profile | null;
  problem: Problem;
}

export const useAuth = create<AuthState>(() => ({
  status: 'loading',
  session: null,
  profile: null,
  problem: null,
}));

export function myId(): string | null {
  return useAuth.getState().profile?.id ?? null;
}

const resetHandlers: Array<() => void> = [];
/** Stores register here so all cached data is wiped on sign-out. */
export function onSignOut(fn: () => void) {
  resetHandlers.push(fn);
}

const leaveHandlers: Array<() => Promise<unknown>> = [];
/** Runs while still signed in, just before signing out (e.g. to stop push notifications to this device). */
export function beforeSignOut(fn: () => Promise<unknown>) {
  leaveHandlers.push(fn);
}

let loadedFor: string | null = null;

async function applySession(session: Session | null) {
  if (!session) {
    loadedFor = null;
    useAuth.setState({ status: 'signedOut', session: null, profile: null, problem: null });
    resetHandlers.forEach((fn) => fn());
    return;
  }
  if (loadedFor === session.user.id && useAuth.getState().status === 'signedIn') {
    useAuth.setState({ session });
    return;
  }
  loadedFor = session.user.id;
  useAuth.setState({ session });
  await loadMyProfile();
}

export async function loadMyProfile() {
  const session = useAuth.getState().session;
  if (!session) return;
  const { data, error } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  if (error) {
    // offline or a hiccup: keep showing the copy saved on this device, if there is one
    if (useAuth.getState().profile?.id === session.user.id) return;
    useAuth.setState({ status: 'signedIn', problem: 'error' });
    return;
  }
  if (!data) {
    useAuth.setState({ status: 'signedIn', profile: null, problem: 'no-profile' });
    return;
  }
  const profile = data as Profile;
  useAuth.setState({ status: 'signedIn', profile, problem: profile.active ? null : 'inactive' });
}

export function setMyProfile(profile: Profile) {
  const cur = useAuth.getState().profile;
  if (!cur || cur.id !== profile.id) return;
  useAuth.setState({ profile, problem: profile.active ? null : 'inactive' });
}

let started = false;
export function initAuth() {
  if (started) return;
  started = true;
  supabase.auth.onAuthStateChange((event, session) => {
    // never await Supabase calls inside this callback (it can deadlock) — defer instead
    setTimeout(() => {
      if (event === 'SIGNED_OUT') void applySession(null);
      else if (event === 'INITIAL_SESSION' || event === 'SIGNED_IN') void applySession(session);
      else if (session) useAuth.setState({ session });
    }, 0);
  });
}

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${AUTH_EMAIL_DOMAIN}`;
}

export async function signIn(username: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password });
  if (error) {
    if (/invalid login credentials/i.test(error.message)) throw new Error('Wrong username or password');
    if (/rate limit|too many/i.test(error.message)) throw new Error('Too many attempts — wait a minute and try again');
    throw new Error(errorMessage(error));
  }
}

export interface SignUpInput {
  username: string;
  password: string;
  full_name: string;
  company: string;
  /** optional */
  role?: string;
  /** optional (the sign-up form no longer asks for it; it can be added later in Edit profile) */
  joining_date?: string;
  gender: Gender;
  /** private accounts must accept message requests */
  is_private: boolean;
  invite_code?: string;
}

export class SignUpError extends Error {
  fieldErrors: Record<string, string>;
  constructor(message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.fieldErrors = fieldErrors;
  }
}

/** Ask the sign-up function whether an invite code is needed (also warms it up). */
export async function fetchSignupInfo(): Promise<{ reachable: boolean; inviteRequired: boolean }> {
  try {
    const { data, error } = await supabase.functions.invoke(SIGNUP_FUNCTION, { method: 'GET' });
    if (error || !data) return { reachable: false, inviteRequired: false };
    return { reachable: true, inviteRequired: Boolean((data as { inviteRequired?: boolean }).inviteRequired) };
  } catch {
    return { reachable: false, inviteRequired: false };
  }
}

export async function signUp(input: SignUpInput): Promise<void> {
  const { data, error } = await supabase.functions.invoke(SIGNUP_FUNCTION, { body: input });
  if (error) {
    let body: { error?: string; fieldErrors?: Record<string, string> } | null = null;
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try {
        body = await ctx.json();
      } catch {
        body = null;
      }
    }
    if (body?.error) throw new SignUpError(body.error, body.fieldErrors ?? {});
    const name = (error as { name?: string }).name;
    if (name === 'FunctionsFetchError' || name === 'FunctionsRelayError' || ctx?.status === 404) {
      throw new SignUpError('The sign-up service is not reachable. Ask your admin to deploy the "fc-signup" function (see README).');
    }
    throw new SignUpError(errorMessage(error, 'Could not create your account'));
  }
  if (!data || (data as { ok?: boolean }).ok !== true) {
    throw new SignUpError((data as { error?: string })?.error ?? 'Could not create your account');
  }
  await signIn(input.username, input.password);
}

export async function signOut() {
  // don't let a slow network keep someone from signing out
  await Promise.race([Promise.allSettled(leaveHandlers.map((fn) => fn())), new Promise((r) => setTimeout(r, 3000))]);
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } finally {
    void applySession(null);
  }
}
