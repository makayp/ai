'use client';

import { useChatHistory } from '@/hooks/use-chat-history';
import { SWRConfig } from 'swr';
import Chat from '../../components/custom/chat';

// Only the shared scroll controls use SWR. SDK 7 owns the current chat state.
const config = { provider: () => new Map() };

export default function Home() {
  const { current } = useChatHistory();
  return (
    <SWRConfig value={config}>
      <div className='relative min-h-dvh overflow-hidden'>
        {current ? (
          <Chat key={current.id} id={current.id} initialMessages={current.messages} />
        ) : (
          <div role='status' className='sr-only'>Loading conversation…</div>
        )}
      </div>
    </SWRConfig>
  );
}
