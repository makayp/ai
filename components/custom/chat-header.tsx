'use client';

import { PanelLeftOpen, Plus } from 'lucide-react';
import { useChatHistory } from '@/hooks/use-chat-history';
import { Button } from '../ui/button';

export default function ChatHeader({ onOpenHistory }: { onOpenHistory?: () => void }) {
  const { newChat, storageError } = useChatHistory();
  return (
    <header className='absolute inset-x-0 top-0 z-10 flex h-14 items-center justify-between bg-background px-4 md:px-6'>
      <div className='flex items-center gap-2'>
        {onOpenHistory && (
          <Button
            variant='ghost'
            size='icon'
            aria-label='Open chat history'
            title='Open chat history'
            className='relative -ml-2 size-9 rounded-full'
            onClick={onOpenHistory}
          >
            <PanelLeftOpen className='!size-[19px]' />
            {storageError && <span className='absolute right-1 top-1 size-2 rounded-full bg-amber-500' />}
          </Button>
        )}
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
