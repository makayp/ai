'use client';

import Link from 'next/link';
import { chatPath, useChatHistory } from '@/hooks/use-chat-history';
import { cn } from '@/lib/utils';
import { format, isToday, isYesterday } from 'date-fns';
import { Laptop, MessageSquare, Plus, Search, Trash2, X } from 'lucide-react';
import { SidebarIcon } from './icons';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '../ui/button';

function dateGroup(timestamp: number) {
  if (isToday(timestamp)) return 'Today';
  if (isYesterday(timestamp)) return 'Yesterday';
  return format(timestamp, 'MMM d, yyyy');
}

export default function ChatHistory({ docked, onClose }: { docked: boolean; onClose: () => void }) {
  const { chats, activeId, isLoading, running, deleteChat, newChat, storageError } =
    useChatHistory();
  const drawer = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const term = query.trim().toLowerCase();
  const results = term
    ? chats.filter((chat) => chat.title.toLowerCase().includes(term))
    : chats;

  async function remove(id: string) {
    setDeleting(true);
    try {
      await deleteChat(id);
      setConfirmId(null);
    } catch {
      toast.error('Could not delete this chat. Please try again.');
    } finally {
      setDeleting(false);
    }
  }

  useEffect(() => {
    if (!docked) drawer.current?.showModal();
  }, [docked]);

  const panel = (
    <div className='flex h-full flex-col'>
      <div className='flex h-14 shrink-0 items-center justify-between pl-5 pr-3'>
        <h2 id='history-title' className='text-base font-semibold'>Chat history</h2>
        <Button
          variant='ghost'
          size='icon'
          aria-label={docked ? 'Collapse chat history' : 'Close chat history'}
          title={docked ? 'Collapse chat history' : 'Close chat history'}
          className='rounded-full'
          onClick={onClose}
        >
          {docked ? <SidebarIcon expanded /> : <X />}
        </Button>
      </div>
      <div className='space-y-3 px-4 pb-2 pt-1'>
        {!docked && (
          <Button
            className='w-full justify-start rounded-xl shadow-none'
            onClick={() => {
              onClose();
              newChat();
            }}
            disabled={isLoading}
          >
            <Plus /> New chat
          </Button>
        )}
        {chats.length > 0 && (
          <label className='flex h-10 items-center gap-2.5 rounded-xl border bg-background px-3 text-muted-foreground focus-within:ring-1 focus-within:ring-ring'>
            <Search className='size-4 shrink-0' />
            <input
              type='search'
              aria-label='Search chat titles'
              placeholder='Search chat titles'
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setConfirmId(null);
              }}
              className='min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none'
            />
          </label>
        )}
      </div>
      <nav aria-label='Saved chats' className='min-h-0 flex-1 overflow-y-auto px-3 pb-5'>
        {isLoading ? (
          <p className='px-2 py-5 text-sm text-muted-foreground'>Loading chats…</p>
        ) : results.length === 0 ? (
          <div className='flex flex-col items-center gap-2 px-5 pt-16 text-center text-sm'>
            <MessageSquare className='mb-1 size-6 text-muted-foreground' />
            <p className='font-medium'>{term ? 'No matching chats' : 'No chats yet'}</p>
            <p className='text-muted-foreground'>
              {term ? 'Try another title.' : 'Send your first message to start a conversation.'}
            </p>
          </div>
        ) : results.map((chat, index) => {
          const group = dateGroup(chat.updatedAt);
          const current = activeId === chat.id;
          const streaming = running.has(chat.id);
          const indicator = streaming ? 'Generating reply' : chat.unread && !current ? 'Unread reply' : null;
          return (
            <div key={chat.id}>
              {(index === 0 || group !== dateGroup(results[index - 1].updatedAt)) && (
                <h3 className='px-3 pb-1.5 pt-5 text-xs font-medium text-muted-foreground'>
                  {group}
                </h3>
              )}
              {confirmId === chat.id ? (
                <div className='rounded-xl border p-3 text-sm'>
                  <p className='break-words'>Delete “{chat.title}” from this browser?</p>
                  <div className='mt-3 flex justify-end gap-1.5'>
                    <Button variant='ghost' size='sm' disabled={deleting}
                      onClick={() => setConfirmId(null)}>Cancel</Button>
                    <Button variant='destructive' size='sm' disabled={deleting}
                      onClick={() => remove(chat.id)}>Delete</Button>
                  </div>
                </div>
              ) : (
                <div className={cn('group flex items-center rounded-xl pr-1 hover:bg-muted/70',
                  current && 'bg-zinc-200/70 font-medium dark:bg-zinc-800')}>
                  <Link
                    href={chatPath(chat.id)}
                    prefetch={false}
                    scroll={false}
                    aria-current={current ? 'page' : undefined}
                    className='flex h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-3 text-left text-sm'
                    title={chat.title}
                    onClick={() => {
                      if (!docked) onClose();
                    }}
                  >
                    {indicator ? (
                      <span className='grid size-4 shrink-0 place-items-center' title={indicator}>
                        <span className={cn('size-2 rounded-full bg-blue-500', streaming && 'motion-safe:animate-pulse')} />
                        <span className='sr-only'>{indicator}</span>
                      </span>
                    ) : <MessageSquare className='size-4 shrink-0 text-muted-foreground' />}
                    <span className='truncate'>{chat.title}</span>
                  </Link>
                  <Button
                    variant='ghost'
                    size='icon'
                    className='size-9 touch:size-11 shrink-0 rounded-lg text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100'
                    aria-label={`Delete ${chat.title}`}
                    onClick={() => setConfirmId(chat.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </nav>
      <div className='flex items-center gap-2 border-t p-4 text-xs text-muted-foreground'>
        <Laptop className='size-4 shrink-0' />
        {storageError ? <span role='alert'>{storageError}</span> : 'Saved in this browser only'}
      </div>
    </div>
  );

  if (docked) {
    return (
      <aside
        data-canvas-background
        aria-labelledby='history-title'
        className='h-full w-[264px] shrink-0 border-r bg-muted/30 motion-safe:animate-in motion-safe:slide-in-from-left-4 motion-safe:duration-200'
      >
        {panel}
      </aside>
    );
  }

  return (
    <dialog
      ref={drawer}
      aria-labelledby='history-title'
      className='history-drawer fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-[22rem] max-w-[92vw] bg-background p-0 text-foreground shadow-lg motion-safe:open:animate-in motion-safe:open:slide-in-from-left motion-safe:open:duration-200 motion-safe:open:ease-out'
      onCancel={onClose}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {panel}
    </dialog>
  );
}
