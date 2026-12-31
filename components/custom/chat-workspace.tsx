'use client';

import { useChatHistory } from '@/hooks/use-chat-history';
import { useLayoutPreference } from '@/hooks/use-layout-preference';
import { useEffect, useState } from 'react';
import { useMediaQuery } from 'usehooks-ts';
import Chat from './chat';
import ChatHeader from './chat-header';
import ChatHistory from './chat-history';

export default function ChatWorkspace() {
  const { current, running } = useChatHistory();
  const desktop = useMediaQuery('(min-width: 1024px)', { initializeWithValue: false });
  const [expanded, setExpanded] = useLayoutPreference<boolean>('aipro:sidebar', false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const docked = desktop && expanded;
  const setHistoryOpen = desktop ? setExpanded : setDrawerOpen;

  useEffect(() => {
    if (desktop) setDrawerOpen(false);
  }, [desktop]);

  // Keep only the selected chat and unfinished requests. Background sessions
  // save their own progress but mount no composer, message list or iframe.
  const sessions = [...running.values()];
  if (current && !running.has(current.id)) sessions.push(current);

  return (
    <div className='relative flex h-dvh overflow-hidden'>
      {(docked || drawerOpen) && (
        <ChatHistory docked={docked} onClose={() => setHistoryOpen(false)} />
      )}
      <main className='grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] grid-rows-[minmax(0,1fr)_auto]'>
        <ChatHeader onOpenHistory={docked ? undefined : () => setHistoryOpen(true)} />
        {!current && <div role='status' className='sr-only'>Loading conversation…</div>}
        {sessions.map(session => (
          <Chat key={session.id} session={session} visible={current?.id === session.id} />
        ))}
      </main>
    </div>
  );
}
