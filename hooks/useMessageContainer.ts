import type { ChatStatus } from 'ai';
import { useLayoutEffect, useState } from 'react';
import { useScrollToBottom } from './use-scroll-to-bottom';

interface UseMessagesContainerProps {
  chatId: string;
  status: ChatStatus;
  shouldScrollToBottom?: boolean;
}

export function useMessagesContainer({
  chatId,
  status,
  shouldScrollToBottom = true,
}: UseMessagesContainerProps) {
  const { isAtBottom, setIsAtBottom, scrollToBottom, containerRef, endRef } =
    useScrollToBottom();

  const [isMessageSent, setIsMessageSent] = useState(false);

  useLayoutEffect(() => {
    if (chatId && shouldScrollToBottom && containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [chatId, containerRef, shouldScrollToBottom]);

  useLayoutEffect(() => {
    if (status !== 'submitted') return;
    setIsMessageSent(true);
    // Anchor the user message before painting the initial thinking row.
    // Scrolling to the end during streaming would move that row as it grows.
    const questions = containerRef.current?.querySelectorAll('[data-chat-question]');
    questions?.[questions.length - 1]?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [containerRef, status]);

  return {
    containerRef,
    endRef,
    isMessageSent,
    isAtBottom,
    setIsAtBottom,
    scrollToBottom,
  };
}
