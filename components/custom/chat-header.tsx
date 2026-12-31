'use client';

import { Plus } from 'lucide-react';
import { useChatHistory } from '@/hooks/use-chat-history';
import ChatHistory from './chat-history';
import { Button } from '../ui/button';
import { cn } from '@/lib/utils';
import type { UIMessage } from 'ai';

export default function ChatHeader({ messages }: { messages: UIMessage[] }) {
  const { newChat } = useChatHistory();
  return (
    <header
      className={cn(
        'flex items-center justify-between absolute left-0 right-0 z-10 px-4 md:px-6 h-14 bg-background/90 backdrop-blur border-b border-muted xl:border-none xl:bg-transparent xl:backdrop-blur-none',
        {
          'border-none': messages.length === 0,
        }
      )}
    >
      <div className='-ml-2 flex items-center gap-2'>
        <ChatHistory />
        <h1 className='text-foreground/80 text-lg font-bold tracking-wider'>
          AIPRO
        </h1>
      </div>

      <Button
        variant='outline'
        className='shadow-none px-3 rounded-3xl'
        onClick={newChat}
      >
        <Plus className='size-4' />
        <span>New chat</span>
      </Button>
    </header>
  );
}
