import { useState } from 'react';
import { useParams } from 'react-router';
import { MessageCirclePlus } from 'lucide-react';
import { cn } from '../lib/utils';
import { ChatList } from '../components/chat/ChatList';
import { ConversationView } from '../components/chat/ConversationView';
import { NewChatModal } from '../components/chat/NewChatModal';
import { ChatsArt } from '../components/art';
import { Button } from '../components/ui';

export default function ChatsPage() {
  const { conversationId } = useParams();
  return (
    <div className="flex h-full min-h-0">
      <aside
        aria-label="Chats"
        className={cn(
          // phones: the list or the open chat; tablets and up: both side by side
          'h-full w-full shrink-0 border-line bg-surface md:block md:w-[300px] md:border-r lg:w-[340px] xl:w-[360px]',
          conversationId ? 'hidden' : 'block',
        )}
      >
        <ChatList activeId={conversationId} />
      </aside>
      <section className={cn('h-full min-w-0 flex-1', conversationId ? 'flex' : 'hidden md:flex')} aria-label="Conversation">
        {conversationId ? <ConversationView key={conversationId} convId={conversationId} /> : <NoChatSelected />}
      </section>
    </div>
  );
}

function NoChatSelected() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-chat px-6 text-center">
      <ChatsArt />
      <div>
        <h2 className="text-lg font-semibold text-ink">Your messages</h2>
        <p className="mt-1 max-w-xs text-sm text-ink-3">Pick a conversation from the list, or start a new one.</p>
      </div>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <MessageCirclePlus className="size-4" aria-hidden="true" /> New chat
      </Button>
      <NewChatModal open={open} onClose={() => setOpen(false)} />
    </div>
  );
}
