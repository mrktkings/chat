import { useState } from 'react';
import { useParams } from 'react-router';
import { MessageCirclePlus } from 'lucide-react';
import { APP_NAME } from '../lib/config';
import { cn } from '../lib/utils';
import { ChatList } from '../components/chat/ChatList';
import { ConversationView } from '../components/chat/ConversationView';
import { NewChatModal } from '../components/chat/NewChatModal';
import { ChatsArt, StarField } from '../components/art';
import { Button } from '../components/ui';

export default function ChatsPage() {
  const { conversationId } = useParams();
  return (
    <div className="flex h-full min-h-0">
      <aside
        aria-label="Chats"
        className={cn('h-full w-full shrink-0 border-line bg-surface lg:block lg:w-[360px] lg:border-r', conversationId ? 'hidden' : 'block')}
      >
        <ChatList activeId={conversationId} />
      </aside>
      <section className={cn('h-full min-w-0 flex-1', conversationId ? 'flex' : 'hidden lg:flex')} aria-label="Conversation">
        {conversationId ? <ConversationView key={conversationId} convId={conversationId} /> : <NoChatSelected />}
      </section>
    </div>
  );
}

function NoChatSelected() {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center gap-4 overflow-hidden bg-chat px-6 text-center">
      <StarField count={40} tone="brand" seed={21} />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 size-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/10 blur-3xl"
      />
      <ChatsArt className="relative w-[260px]" />
      <div className="relative animate-rise">
        <h2 className="font-display text-3xl font-bold tracking-tight text-ink">
          Welcome to <span className="text-gradient animate-gradient dark:inline hidden">{APP_NAME}</span>
          <span className="text-brand-text dark:hidden">{APP_NAME}</span>
        </h2>
        <p className="mt-2 max-w-sm text-[15px] text-ink-2">Pick a chat on the left, or start a new conversation with your team.</p>
      </div>
      <Button size="lg" className="relative" onClick={() => setOpen(true)}>
        <MessageCirclePlus className="size-4" aria-hidden="true" /> New chat
      </Button>
      <NewChatModal open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
