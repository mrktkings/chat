import { useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { AlertTriangle, LogOut, RefreshCw, WifiOff } from 'lucide-react';
import { APP_NAME, IS_CONFIGURED } from './lib/config';
import { appIsVisible } from './lib/utils';
import { registerNavigator, setAppBadge } from './lib/notify';
import { loadMyProfile, signOut, useAuth } from './stores/auth';
import { loadTeam } from './stores/team';
import { loadConversations, markRead, totalUnread, useChat } from './stores/chat';
import { loadBlocks } from './stores/blocks';
import { startRealtime, useConnection } from './stores/realtime';
import { toastError } from './stores/toast';
import { Button } from './components/ui';
import { Toaster } from './components/ui/Toaster';
import { ConfirmHost } from './components/ui/Confirm';
import { BottomNav, SideNav } from './components/Nav';
import { LogoMark } from './components/Logo';
import { WelcomeModal } from './components/WelcomeModal';
import { StarField } from './components/art';
import { LightboxHost } from './components/Lightbox';
import AuthPage from './pages/AuthPage';
import ChatsPage from './pages/ChatsPage';
import FeedPage from './pages/FeedPage';
import HomePage from './pages/HomePage';
import PeoplePage from './pages/PeoplePage';
import ProfilePage from './pages/ProfilePage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  const status = useAuth((s) => s.status);
  const problem = useAuth((s) => s.problem);
  const profile = useAuth((s) => s.profile);
  const navigate = useNavigate();

  useEffect(() => {
    registerNavigator((url) => navigate(url));
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; url?: string } | null;
      if (data?.type === 'fc-open' && typeof data.url === 'string') navigate(data.url);
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, [navigate]);

  let content;
  if (!IS_CONFIGURED) content = <SetupNeeded />;
  else if (status === 'loading') content = <Splash />;
  else if (status === 'signedOut') content = <AuthPage />;
  else if (problem) content = <ProblemScreen problem={problem} />;
  else if (!profile) content = <Splash />;
  else content = <Shell />;

  return (
    <>
      {content}
      <LightboxHost />
      <Toaster />
      <ConfirmHost />
    </>
  );
}

function Shell() {
  const meId = useAuth((s) => s.profile?.id);
  const location = useLocation();
  const unread = useChat((s) => totalUnread(s.conversations));

  useEffect(() => {
    if (!meId) return;
    loadTeam().catch((e) => toastError(e, 'Could not load your team'));
    void loadConversations();
    void loadBlocks();
    void startRealtime();
  }, [meId]);

  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) ${APP_NAME}` : APP_NAME;
    setAppBadge(unread);
  }, [unread]);

  useEffect(() => {
    const onFocus = () => {
      const { activeId, conversations } = useChat.getState();
      if (activeId && appIsVisible() && conversations[activeId]?.unread_count) markRead(activeId);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  const inConversation = /^\/chats\/[^/]+/.test(location.pathname);

  return (
    <div className="flex h-dvh overflow-hidden bg-bg">
      <SideNav />
      <div className="flex min-w-0 flex-1 flex-col">
        <ConnectionBanner />
        <main className="min-h-0 flex-1">
          <Routes>
            <Route path="/home" element={<HomePage />} />
            <Route path="/chats" element={<ChatsPage />} />
            <Route path="/chats/:conversationId" element={<ChatsPage />} />
            <Route path="/feed" element={<FeedPage />} />
            <Route path="/people" element={<PeoplePage />} />
            <Route path="/u/:userId" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/home" replace />} />
          </Routes>
        </main>
        {!inConversation && <BottomNav />}
      </div>
      <WelcomeModal />
    </div>
  );
}

function ConnectionBanner() {
  const connected = useConnection((s) => s.connected);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  const problem = !online || !connected;
  useEffect(() => {
    if (!problem) {
      setShow(false);
      return;
    }
    const t = setTimeout(() => setShow(true), 2500);
    return () => clearTimeout(t);
  }, [problem]);

  if (!show) return null;
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-ink px-3 py-1.5 text-center text-[13px] font-medium text-surface">
      {online ? <RefreshCw className="size-3.5 animate-spin" aria-hidden="true" /> : <WifiOff className="size-3.5" aria-hidden="true" />}
      {online ? 'Reconnecting…' : "You're offline — messages will sync when you're back"}
    </div>
  );
}

function Splash() {
  return (
    <div role="status" className="relative flex h-dvh flex-col items-center justify-center gap-5 overflow-hidden bg-bg">
      <StarField count={24} tone="brand" />
      <span aria-hidden="true" className="absolute size-72 rounded-full bg-brand/25 blur-3xl" />
      <div className="relative animate-float" style={{ '--tilt': '-4deg' } as React.CSSProperties}>
        <LogoMark size={68} className="drop-shadow-[0_14px_30px_color-mix(in_oklab,var(--fc-brand)_55%,transparent)]" />
      </div>
      <p className="relative font-display text-2xl font-semibold text-ink">{APP_NAME}</p>
      <span className="relative flex gap-1.5" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-2 animate-typing rounded-full bg-brand-text" style={{ animationDelay: `${i * 0.18}s` }} />
        ))}
      </span>
      <span className="sr-only">Loading</span>
    </div>
  );
}

function ProblemScreen({ problem }: { problem: 'no-profile' | 'inactive' | 'error' }) {
  const [busy, setBusy] = useState(false);
  const text = {
    'no-profile': {
      title: 'This account has no profile',
      body: `Your login works, but there is no ${APP_NAME} profile for it. Please create a new account or ask your admin.`,
    },
    inactive: {
      title: 'Your account is deactivated',
      body: 'An admin has turned off access for this account. Contact your admin if you think this is a mistake.',
    },
    error: {
      title: 'Could not load your profile',
      body: 'Check your connection and try again. If it keeps happening, the database may not be set up yet (see README).',
    },
  }[problem];
  return (
    <div className="flex h-dvh items-center justify-center bg-bg p-6">
      <div className="w-full max-w-md rounded-3xl border border-line bg-surface p-8 text-center shadow-soft">
        <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-danger-soft text-danger">
          <AlertTriangle className="size-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-semibold text-ink">{text.title}</h1>
        <p className="mt-2 text-[15px] text-ink-2">{text.body}</p>
        <div className="mt-6 flex justify-center gap-2">
          {problem === 'error' && (
            <Button
              variant="secondary"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                await loadMyProfile();
                setBusy(false);
              }}
            >
              <RefreshCw className="size-4" aria-hidden="true" /> Try again
            </Button>
          )}
          <Button onClick={() => void signOut()}>
            <LogOut className="size-4" aria-hidden="true" /> Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}

function SetupNeeded() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg p-6">
      <div className="w-full max-w-lg rounded-3xl border border-line bg-surface p-8 shadow-soft">
        <LogoMark size={48} />
        <h1 className="mt-4 font-display text-3xl font-semibold text-ink">Almost there</h1>
        <p className="mt-2 text-[15px] text-ink-2">
          {APP_NAME} is not connected to Supabase yet. Create a <code className="rounded bg-surface-2 px-1.5 py-0.5">.env</code> file (copy{' '}
          <code className="rounded bg-surface-2 px-1.5 py-0.5">.env.example</code>) and set:
        </p>
        <pre className="mt-4 overflow-x-auto rounded-xl bg-surface-2 p-4 text-sm text-ink">
          {'VITE_SUPABASE_URL=https://<project>.supabase.co\nVITE_SUPABASE_ANON_KEY=<anon or publishable key>'}
        </pre>
        <p className="mt-4 text-sm text-ink-3">
          On Cloudflare Pages add the same two variables under Settings → Environment variables, then redeploy. Full steps are in README.md.
        </p>
      </div>
    </div>
  );
}
