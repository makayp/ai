'use client';

import { useChatHistory } from '@/hooks/use-chat-history';
import { SWRConfig, type State } from 'swr';
import Chat from '../../components/custom/chat';

// Keep one provider alive while switching chats so a late stream/scroll callback
// can finish. Each visit has its own SDK cache keys; evict stale entries.
class ChatCache extends Map<string, State> {
  set(key: string, value: State) {
    this.delete(key);
    super.set(key, value);
    if (this.size > 12) this.delete(this.keys().next().value!);
    return this;
  }
}

const config = { provider: () => new ChatCache() };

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
