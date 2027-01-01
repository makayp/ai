'use client';

import { useChatHistory } from '@/hooks/use-chat-history';
import { useParams } from 'next/navigation';
import { useLayoutEffect } from 'react';

// Both chat routes select a session in the shared layout. The actual chat
// stays in the layout so a route transition cannot tear down its request.
export default function ChatRoute() {
  const { id } = useParams<{ id?: string }>();
  const { selectRoute } = useChatHistory();
  useLayoutEffect(() => {
    selectRoute(id ?? null);
    if (id) return;
    const openLink = () => {
      const fragment = new URLSearchParams(location.hash.slice(1));
      if (fragment.has('start') || fragment.has('prompt')) selectRoute(null);
    };
    window.addEventListener('hashchange', openLink);
    return () => window.removeEventListener('hashchange', openLink);
  }, [id, selectRoute]);
  return null;
}
