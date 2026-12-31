'use client';

import type { Ref } from 'react';
import { Plus } from 'lucide-react';
import HeaderAction from './header-action';
import { SidebarIcon } from './icons';
import { useChatHistory } from '@/hooks/use-chat-history';
import { Button } from '../ui/button';

export default function ChatHeader({ onOpenHistory, artifactSlot }: {
  onOpenHistory?: () => void;
  artifactSlot: Ref<HTMLDivElement>;
}) {
  const { newChat, storageError } = useChatHistory();
  return (
    <header data-canvas-background className='relative col-start-1 row-start-1 z-10 flex h-14 items-center justify-between bg-background px-4 md:px-6 [container-type:inline-size]'>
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
            <SidebarIcon />
            {storageError && <span className='absolute right-1 top-1 size-2 rounded-full bg-amber-500' />}
          </Button>
        )}
        <h1 className='text-foreground/80 text-lg font-bold tracking-wider'>
          AIPRO
        </h1>
      </div>

      <div className='flex items-center gap-2'>
        <div ref={artifactSlot} className='empty:hidden' />
        <HeaderAction label='New chat' className='bg-black text-white hover:bg-zinc-800' onClick={newChat}>
          <Plus aria-hidden />
        </HeaderAction>
      </div>
    </header>
  );
}
