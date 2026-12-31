import type { ChatStatus, UIMessage } from 'ai';
import { isImageRequest } from '@/lib/ai/image-request';
import Message from './message';
import { Fragment, memo } from 'react';
import { dayKey, formatDay, messageDate } from '@/lib/ai/message-time';
import ChatError from './error';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown } from 'lucide-react';
import { Button } from '../ui/button';
import { useMessagesContainer } from '@/hooks/useMessageContainer';
import Overview from './overview';

// Render the same reply slot before the SDK supplies the first assistant part.
// This placeholder never enters saved history or the API request.
const emptyReply: UIMessage = { id: 'pending', role: 'assistant', parts: [] };

type MessagesProps = {
  chatId: string;
  reasoningEnabled: boolean;
  append: (text: string) => Promise<void>;
  messages: Array<UIMessage>;
  status: ChatStatus;
  error: Error | undefined;
  reload: () => Promise<void>;
};

function Messages({
  messages,
  reasoningEnabled,
  status,
  append,
  reload,
  chatId,
  error,
}: MessagesProps) {
  const { containerRef, endRef, isMessageSent, isAtBottom, scrollToBottom } =
    useMessagesContainer({
      chatId,
      status,
      shouldScrollToBottom: messages.length > 0,
    });

  const pending = status === 'submitted' || status === 'streaming';

  const last = messages.at(-1);
  const partial = last?.role === 'assistant' && last.parts.some(part =>
    (part.type === 'text' && part.text.trim()) || part.type === 'file' || part.type === 'tool-createArtifact');
  const rows = pending && messages.at(-1)?.role === 'user'
    ? [...messages, emptyReply]
    : messages;

  let previousDay: string | undefined;

  return (
    <>
      <div
        ref={containerRef}
        className='w-full flex-1 flex flex-col pt-14 pb-12 -mb-5 overflow-y-auto [overflow-anchor:none] [scrollbar-gutter:stable]'
      >
        {messages.length === 0 && <Overview chatId={chatId} append={append} />}

        <div className='w-[calc(100%-32px)] max-w-3xl sm:w-[calc(100%-70px)] mx-auto'>
          {rows.map((message, index) => {
            const isLastMessage = rows.length - 1 === index;
            const previous = rows[index - 1];
            const key = message.role === 'assistant' && previous?.role === 'user'
              ? `reply-to-${previous.id}`
              : message.id;
            const imageReply = isImageRequest(previous);
            const date = messageDate(message);
            const day = date && dayKey(date);
            const showDate = day && day !== previousDay;
            if (day) previousDay = day;
            return (
              <Fragment key={key}>
                {date && showDate && (
                  <div className='flex items-center gap-4 pb-2 pt-5 text-xs text-muted-foreground'>
                    <span className='h-px flex-1 bg-border/70' />
                    <time dateTime={day}>{formatDay(date)}</time>
                    <span className='h-px flex-1 bg-border/70' />
                  </div>
                )}
                <Message
                  message={message}
                  reload={reload}
                  animateEntry={status === 'submitted' && index === messages.length - 1}
                  isLoading={pending && isLastMessage}
                  imageReply={imageReply}
                  showInitialThinking={!imageReply && reasoningEnabled && pending && isLastMessage &&
                    message.parts.every(part => part.type === 'step-start')}
                  actionsEnabled={!isLastMessage || status === 'ready'}
                  isLastMessage={isLastMessage}
                  requiresScrollPadding={!error && (isMessageSent || pending) && isLastMessage}
                />
              </Fragment>
            );
          })}
          {error && (
            <ChatError
              key={last?.id}
              error={error}
              partial={partial}
              image={isImageRequest(messages.findLast(m => m.role === 'user'))}
              reload={reload}
            />
          )}
        </div>
        <div
          ref={endRef}
          className='shrink-0 min-w-[24px] min-h-[24px]'
        />
      </div>
      <div className='relative shrink-0'>
        <AnimatePresence>
          {!isAtBottom && (
            <motion.span
              initial={{ opacity: 0, top: -30 }}
              animate={{ opacity: 1, top: -50 }}
              exit={{ opacity: 0, top: -30, transition: { duration: 0.2 } }}
              transition={{
                duration: 0.2,
                type: 'spring',
                stiffness: 200,
                damping: 10,
              }}
              className='absolute z-20 rounded-full left-1/2 -translate-x-1/2 top-full'
            >
              <Button
                variant='outline'
                size='icon'
                className='rounded-full'
                aria-label='Scroll to bottom'
                onClick={scrollToBottom}
              >
                <ArrowDown />
              </Button>
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </>
  );
}
export default memo(Messages);
