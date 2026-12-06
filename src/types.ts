export type Gender = 'male' | 'female';

/** what someone chose to show the team (online/offline comes from who is connected) */
export type Presence = 'active' | 'away' | 'dnd';

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  company: string | null;
  role: string | null;
  joining_date: string | null;
  gender: Gender | null;
  avatar_path: string | null;
  bio: string | null;
  is_admin: boolean;
  active: boolean;
  last_seen_at: string | null;
  created_at: string;
  /** private accounts must accept a message request before others can chat */
  is_private: boolean;
  presence: Presence;
  status_text: string | null;
}

export type AttachmentKind = 'image' | 'video' | 'audio' | 'file';

export interface Attachment {
  path: string;
  name: string;
  size: number;
  mime: string;
  kind: AttachmentKind;
  width?: number;
  height?: number;
  duration?: number;
  poster?: string | null;
}

export type ConversationType = 'direct' | 'group';

/** active = in the chat, pending = request/invite not answered yet, declined = request declined */
export type MemberState = 'active' | 'pending' | 'declined';

export interface Conversation {
  id: string;
  type: ConversationType;
  title: string | null;
  description: string | null;
  avatar_path: string | null;
  created_by: string | null;
  last_message_at: string;
  last_message_preview: string | null;
  last_message_kind: string | null;
  last_message_sender: string | null;
  created_at: string;
  my_role: 'admin' | 'member';
  muted: boolean;
  pinned: boolean;
  last_read_at: string;
  unread_count: number;
  member_ids: string[];
  my_state: MemberState;
  invited_by: string | null;
  /** members who have not accepted their invite yet */
  pending_ids: string[];
  /** direct chats: the other person's state (pending = they haven't accepted my request) */
  peer_state: MemberState | null;
  can_send: boolean;
  blocked_by_me: boolean;
  pinned_message_id: string | null;
  pinned_by: string | null;
  pinned_at: string | null;
  block_changed_at: string | null;
  /** newest message my app has received here (missing until the database is updated) */
  last_delivered_at?: string | null;
}

export interface Member {
  conversation_id: string;
  user_id: string;
  role: 'admin' | 'member';
  last_read_at: string;
  /** newest message their app has received (double ticks); missing until the database is updated */
  last_delivered_at?: string;
  muted: boolean;
  pinned: boolean;
  joined_at: string;
  state: MemberState;
  invited_by: string | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string | null;
  kind: 'text' | 'system';
  body: string | null;
  attachments: Attachment[];
  reply_to_id: string | null;
  reactions: Record<string, string[]>;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  forwarded?: boolean;
  /** client-only fields */
  _t?: number;
  _status?: 'sending' | 'failed';
  _progress?: number;
  _error?: string;
}

export type Visibility = 'everyone' | 'selected' | 'private';

export interface MediaItem {
  path: string;
  kind: 'image' | 'video';
  mime: string;
  size: number;
  name?: string;
  width?: number;
  height?: number;
  duration?: number;
  poster?: string | null;
}

export interface Post {
  id: string;
  author_id: string;
  body: string | null;
  media: MediaItem[];
  visibility: Visibility;
  created_at: string;
  edited_at: string | null;
  likes: string[];
  comment_count: number;
  audience: string[];
  pinned_at: string | null;
}

export interface Comment {
  id: string;
  post_id: string;
  author_id: string;
  body: string;
  created_at: string;
}
