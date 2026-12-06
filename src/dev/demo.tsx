/**
 * Dev-only UI preview (open /demo.html on the dev server).
 *
 * Renders the real app with made-up sample data. Every Supabase call is replaced by a promise that
 * never settles, so nothing is read from or written to the database, and nothing here is part of
 * the production build (Vite only builds index.html).
 *
 *   /demo.html#/home            any app route after the #
 *   /demo.html?theme=dark       force the dark theme (without saving it)
 *   /demo.html?signedout        the sign-in page
 */
import '../lib/console'; // first: runs before React loads
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import '../index.css';
import { supabase } from '../lib/supabase';
import { SUPABASE_URL } from '../lib/config';
import { tsKey } from '../lib/time';
import { applyAccent, applyTheme } from '../lib/theme';
import { useAuth } from '../stores/auth';
import { useTeam } from '../stores/team';
import { useChat } from '../stores/chat';
import { useFeed } from '../stores/feed';
import { useBlocks } from '../stores/blocks';
import type { Conversation, Member, Message, Post, Profile } from '../types';
import App from '../App';

/* ------------------------------------------------------------------ */
/* No network: every request waits forever                             */
/* ------------------------------------------------------------------ */

const never = new Promise<never>(() => undefined);

/** A chainable stand-in for any Supabase builder: every call returns itself, awaiting it never ends. */
function stub(): unknown {
  const target = function () {};
  const proxy: unknown = new Proxy(target, {
    get(_t, key) {
      if (key === 'then') return (res: () => void, rej: () => void) => never.then(res, rej);
      if (key === 'catch') return () => never;
      if (key === 'finally') return () => never;
      return proxy;
    },
    apply: () => proxy,
  });
  return proxy;
}

const client = supabase as unknown as Record<string, unknown>;
for (const key of ['from', 'rpc', 'channel', 'removeChannel', 'removeAllChannels', 'getChannels']) client[key] = () => stub();
for (const key of ['auth', 'storage', 'functions', 'realtime']) Object.defineProperty(client, key, { value: stub(), configurable: true });

const realFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return SUPABASE_URL && url.startsWith(SUPABASE_URL) ? never : realFetch(input, init);
};

/* ------------------------------------------------------------------ */
/* Sample data                                                          */
/* ------------------------------------------------------------------ */

const NOW = Date.now();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();
const dateOnly = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const ME = 'demo-me';

function person(id: string, full_name: string, role: string, extra: Partial<Profile> = {}): Profile {
  return {
    id,
    username: full_name.split(' ')[0].toLowerCase(),
    full_name,
    company: 'Northwind',
    role,
    joining_date: '2023-03-14',
    gender: null,
    avatar_path: null,
    bio: null,
    is_admin: false,
    active: true,
    last_seen_at: iso(2 * HOUR),
    created_at: iso(400 * DAY),
    is_private: false,
    presence: 'active',
    status_text: null,
    ...extra,
  };
}

const thisDayYearsAgo = new Date();
thisDayYearsAgo.setFullYear(thisDayYearsAgo.getFullYear() - 3);

const me = person(ME, 'Alex Rivera', 'Product Designer', {
  username: 'alex',
  is_admin: true,
  bio: 'Designing the bits you tap. Coffee first, pixels second.',
  joining_date: '2022-06-01',
});

const people: Profile[] = [
  me,
  person('priya', 'Priya Shah', 'Engineering Lead'),
  person('marcus', 'Marcus Chen', 'Backend Engineer', { presence: 'away', status_text: 'In a meeting' }),
  person('sofia', 'Sofia Alvarez', 'Marketing Manager', { presence: 'dnd', status_text: 'Focus time until 3pm' }),
  person('jonas', 'Jonas Weber', 'iOS Developer', { last_seen_at: iso(3 * HOUR) }),
  person('amara', 'Amara Okafor', 'People & Culture'),
  person('liam', "Liam O'Brien", 'Account Executive', { is_private: true, last_seen_at: iso(DAY) }),
  person('hana', 'Hana Kim', 'Data Analyst', { created_at: iso(3 * DAY), joining_date: dateOnly(new Date(NOW - 3 * DAY)) }),
  person('daniel', 'Daniel Novak', 'QA Engineer', { last_seen_at: iso(20 * MIN) }),
  person('grace', 'Grace Liu', 'CEO', { is_admin: true, joining_date: dateOnly(thisDayYearsAgo) }),
  person('omar', 'Omar Haddad', 'Customer Support'),
];
const online: Record<string, true> = { priya: true, marcus: true, sofia: true, amara: true, hana: true, omar: true };

function conversation(id: string, extra: Partial<Conversation>): Conversation {
  return {
    id,
    type: 'direct',
    title: null,
    description: null,
    avatar_path: null,
    created_by: ME,
    last_message_at: iso(DAY),
    last_message_preview: null,
    last_message_kind: 'text',
    last_message_sender: null,
    created_at: iso(30 * DAY),
    my_role: 'member',
    muted: false,
    pinned: false,
    last_read_at: iso(0),
    unread_count: 0,
    member_ids: [ME],
    my_state: 'active',
    invited_by: null,
    pending_ids: [],
    peer_state: 'active',
    can_send: true,
    blocked_by_me: false,
    pinned_message_id: null,
    pinned_by: null,
    pinned_at: null,
    block_changed_at: null,
    last_delivered_at: iso(0),
    ...extra,
  };
}

const conversations: Conversation[] = [
  conversation('self', {
    type: 'group',
    title: 'My files',
    member_ids: [ME],
    last_message_at: iso(40 * MIN),
    last_message_preview: 'Q4-roadmap.pdf',
    last_message_kind: 'file',
    last_message_sender: ME,
    my_role: 'admin',
    peer_state: null,
  }),
  conversation('c-priya', {
    member_ids: [ME, 'priya'],
    last_message_at: iso(4 * MIN),
    last_message_preview: 'Can you review the onboarding flow before standup?',
    last_message_sender: 'priya',
    last_read_at: iso(26 * HOUR),
    unread_count: 2,
  }),
  conversation('c-design', {
    type: 'group',
    title: 'Design Team',
    description: 'Crits, files and moodboards',
    member_ids: [ME, 'priya', 'sofia', 'hana', 'jonas'],
    last_message_at: iso(18 * MIN),
    last_message_preview: 'Sharing the new moodboard 🎨',
    last_message_sender: 'sofia',
    unread_count: 5,
    last_read_at: iso(3 * HOUR),
    pinned: true,
    peer_state: null,
    pinned_message_id: 'd2',
    pinned_by: 'sofia',
  }),
  conversation('c-marcus', {
    member_ids: [ME, 'marcus'],
    last_message_at: iso(70 * MIN),
    last_message_preview: "Sounds good, I'll push the fix tonight",
    last_message_sender: ME,
  }),
  conversation('c-launch', {
    type: 'group',
    title: 'Q4 Launch 🚀',
    member_ids: [ME, 'priya', 'marcus', 'daniel', 'grace', 'omar'],
    last_message_at: iso(3 * HOUR),
    last_message_preview: 'Staging is green ✅',
    last_message_sender: 'daniel',
    unread_count: 12,
    muted: true,
    peer_state: null,
  }),
  conversation('c-amara', {
    member_ids: [ME, 'amara'],
    last_message_at: iso(DAY + 2 * HOUR),
    last_message_preview: 'Photo',
    last_message_kind: 'image',
    last_message_sender: 'amara',
  }),
  conversation('c-jonas', {
    member_ids: [ME, 'jonas'],
    last_message_at: iso(2 * DAY),
    last_message_preview: 'Thanks, that fixed it!',
    last_message_sender: 'jonas',
  }),
  conversation('c-hana', {
    member_ids: [ME, 'hana'],
    last_message_at: iso(3 * DAY),
    last_message_preview: "Hi Alex! I'm new on the data team 👋",
    last_message_sender: 'hana',
  }),
  conversation('c-liam', {
    member_ids: [ME, 'liam'],
    last_message_at: iso(5 * HOUR),
    last_message_preview: 'Hey, quick question about the pricing page',
    last_message_sender: 'liam',
    my_state: 'pending',
    invited_by: 'liam',
    unread_count: 1,
  }),
];

let seq = 0;
function msg(conv: string, sender: string | null, body: string | null, msAgo: number, extra: Partial<Message> = {}): Message {
  const created_at = iso(msAgo);
  return {
    id: extra.id ?? `${conv}-m${++seq}`,
    conversation_id: conv,
    sender_id: sender,
    kind: 'text',
    body,
    attachments: [],
    reply_to_id: null,
    reactions: {},
    edited_at: null,
    deleted_at: null,
    created_at,
    _t: tsKey(created_at),
    ...extra,
  };
}

const messages: Record<string, Message[]> = {
  'c-priya': [
    msg('c-priya', 'priya', 'Hey Alex! Do you have a minute to look at the new onboarding screens?', 27 * HOUR),
    msg('c-priya', ME, 'Sure, send them over', 26.9 * HOUR),
    msg('c-priya', ME, "I'm free after 5", 26.9 * HOUR - 20_000),
    msg('c-priya', 'priya', null, 26.6 * HOUR, {
      attachments: [{ path: 'demo/onboarding.pdf', name: 'Onboarding-flow-v3.pdf', size: 2_480_000, mime: 'application/pdf', kind: 'file' }],
    }),
    msg('c-priya', ME, 'Looks great overall. The second step feels a bit long, maybe split it in two?', 26.4 * HOUR, {
      reactions: { '👍': ['priya'] },
    }),
    msg('c-priya', 'priya', 'Good call, I’ll try that tomorrow 🙌', 26.3 * HOUR),
    msg('c-priya', 'priya', 'Morning! 👋', 6 * MIN, { id: 'p-morning' }),
    msg('c-priya', 'priya', 'Can you review the onboarding flow before standup? I split step two like you said: https://figma.com/file/onboarding', 4 * MIN),
  ],
  'c-design': [
    msg('c-design', null, 'Sofia added Hana Kim', 2 * DAY, { kind: 'system' }),
    msg('c-design', 'sofia', 'Welcome Hana! 🎉', 2 * DAY - MIN, { reactions: { '❤️': ['hana', 'priya', ME] } }),
    msg('c-design', 'hana', 'Thank you! Happy to be here', 2 * DAY - 2 * MIN),
    msg('c-design', 'jonas', 'Reminder: design crit moves to Thursday this week', 3 * HOUR, { id: 'd2' }),
    msg('c-design', ME, 'Works for me. I’ll bring the new settings screens', 2.9 * HOUR, { reply_to_id: 'd2' }),
    msg('c-design', 'priya', 'Can we also look at the empty states? They feel a bit bare on mobile.', 2.8 * HOUR),
    msg('c-design', 'sofia', 'Sharing the new moodboard 🎨', 18 * MIN),
    msg('c-design', 'sofia', 'Warmer neutrals, fewer borders, more breathing room. Thoughts welcome before Thursday!', 18 * MIN - 30_000, {
      reactions: { '🔥': ['hana', 'jonas'], '👀': ['priya'] },
    }),
  ],
};

const members: Record<string, Member[]> = Object.fromEntries(
  conversations.map((c) => [
    c.id,
    c.member_ids.map(
      (user_id): Member => ({
        conversation_id: c.id,
        user_id,
        role: user_id === ME ? c.my_role : 'member',
        last_read_at: iso(0),
        last_delivered_at: iso(0),
        muted: false,
        pinned: false,
        joined_at: c.created_at,
        state: 'active',
        invited_by: null,
      }),
    ),
  ]),
);

function post(id: string, author_id: string, body: string, msAgo: number, extra: Partial<Post> = {}): Post {
  return {
    id,
    author_id,
    body,
    media: [],
    visibility: 'everyone',
    created_at: iso(msAgo),
    edited_at: null,
    likes: [],
    comment_count: 0,
    audience: [],
    pinned_at: null,
    ...extra,
  };
}

const posts: Post[] = [
  post(
    'p-pinned',
    'grace',
    '📣 All-hands moves to Thursday at 3pm this week. We’ll share the Q4 plan and celebrate the launch team. Snacks on us!',
    5 * HOUR,
    { pinned_at: iso(5 * HOUR), likes: ['priya', 'marcus', 'sofia', 'hana', ME], comment_count: 4 },
  ),
  post('p1', 'priya', 'Shipped the new onboarding today 🚢 Huge thanks to Alex for the designs and Daniel for testing every edge case.', 2 * HOUR, {
    likes: ['marcus', 'sofia', 'daniel', 'grace', 'amara', 'hana'],
    comment_count: 3,
  }),
  post('p2', 'hana', 'First week done ✨ Thanks for the warm welcome, everyone! Still learning where the good coffee is.', 22 * HOUR, {
    likes: ['priya', 'amara', 'sofia', 'omar', 'grace', 'jonas', ME],
    comment_count: 6,
  }),
  post('p3', 'marcus', 'Heads-up: the API will be read-only for 10 minutes tonight at 11pm while we migrate the database.', 2 * DAY, {
    likes: ['daniel'],
    comment_count: 1,
  }),
];

/* ------------------------------------------------------------------ */
/* Seed the stores and render                                           */
/* ------------------------------------------------------------------ */

const params = new URLSearchParams(location.search);
const signedOut = params.has('signedout');

useAuth.setState({ status: signedOut ? 'signedOut' : 'signedIn', session: null, profile: signedOut ? null : me, problem: null });
useTeam.setState({ profiles: Object.fromEntries(people.map((p) => [p.id, p])), online, loaded: true });
useBlocks.setState({ ids: {}, loaded: true });
useChat.setState({
  conversations: Object.fromEntries(conversations.map((c) => [c.id, c])),
  loaded: true,
  loadError: null,
  messages,
  hasMore: Object.fromEntries(Object.keys(messages).map((id) => [id, false])),
  members,
});
const listFor = (ids: string[]) => ({ ids, hasMore: false, loading: false, loaded: true, error: null });
useFeed.setState({
  byId: Object.fromEntries(posts.map((p) => [p.id, p])),
  lists: {
    all: listFor(posts.map((p) => p.id)),
    ...Object.fromEntries(people.map((p) => [`user:${p.id}`, listFor(posts.filter((x) => x.author_id === p.id).map((x) => x.id))])),
  },
  pinned: ['p-pinned'],
  fresh: 0,
});

applyTheme();
applyAccent();
const forced = params.get('theme');
if (forced === 'dark' || forced === 'light') document.documentElement.classList.toggle('dark', forced === 'dark');

createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <App />
  </HashRouter>,
);
