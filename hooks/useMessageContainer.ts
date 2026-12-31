import type { ChatStatus } from 'ai';
import { useLayoutEffect, useRef, useState } from 'react';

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
  const containerRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [isAtBottom, setIsAtBottom] = useState(true);
  useLayoutEffect(() => {
    const end = endRef.current;
    if (!end) return;
    const observer = new IntersectionObserver(([entry]) => setIsAtBottom(entry.isIntersecting), {
      root: containerRef.current,
    });
    observer.observe(end);
    return () => observer.disconnect();
  }, []);

  const scrollToBottom = () => {
    const element = containerRef.current;
    element?.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
  };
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
    scrollToBottom,
  };
}
