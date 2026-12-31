'use client';

import { useChatHistory } from '@/hooks/use-chat-history';
import { useLayoutPreference } from '@/hooks/use-layout-preference';
import { useEffect, useState } from 'react';
import { SWRConfig } from 'swr';
import { useMediaQuery } from 'usehooks-ts';
import Chat from '../../components/custom/chat';
import ChatHistory from '../../components/custom/chat-history';

// Only the shared scroll controls use SWR. SDK 7 owns the current chat state.
const config = { provider: () => new Map() };

export default function Home() {
  const { current } = useChatHistory();
  const desktop = useMediaQuery('(min-width: 1024px)', { initializeWithValue: false });
  const [expanded, setExpanded] = useLayoutPreference<boolean>('aipro:sidebar', false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const docked = desktop && expanded;
  const setHistoryOpen = desktop ? setExpanded : setDrawerOpen;

  useEffect(() => {
    if (desktop) setDrawerOpen(false);
  }, [desktop]);

  return (
    <SWRConfig value={config}>
      <div className='relative flex h-dvh overflow-hidden'>
        {(docked || drawerOpen) && (
          <ChatHistory docked={docked} onClose={() => setHistoryOpen(false)} />
        )}
        {current ? (
          <Chat
            key={current.id}
            id={current.id}
            initialMessages={current.messages}
            onOpenHistory={docked ? undefined : () => setHistoryOpen(true)}
          />
        ) : (
          <div role='status' className='sr-only'>Loading conversation…</div>
        )}
      </div>
    </SWRConfig>
  );
}
