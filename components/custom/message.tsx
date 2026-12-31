import { useIsMobile } from '@/hooks/use-mobile';
import { messageText } from '@/lib/ai/messages';
import { cn } from '@/lib/utils';
import type { UIMessage } from 'ai';
import ReactMarkdown from 'react-markdown';
import clsx from 'clsx';
import { motion } from 'framer-motion';
import { isLeadingSummary } from '@/lib/ai/progress';
import { ChevronDown, Brain } from 'lucide-react';
import { memo, useEffect, useId, useRef, useState } from 'react';
import ArtifactCard from './artifact-card';
import Markdown from './markdown';
import MessageActions from './message-actions';
import PreviewAttachment from './preview-attachment';

type MessageProps = {
  message: UIMessage;
  isLastMessage: boolean;
  showInitialThinking: boolean;
  isLoading: boolean;
  actionsEnabled: boolean;
  reload: () => Promise<void>;
  requiresScrollPadding?: boolean;
};

function Message({
  message,
  isLastMessage,
  isLoading,
  showInitialThinking,
  actionsEnabled,
  reload,
  requiresScrollPadding,
}: MessageProps) {
  const isMobile = useIsMobile();
  const text = messageText(message);
  const hasArtifact = message.parts.some(part =>
    part.type === 'tool-createArtifact' && part.state === 'output-available'
  );
  const files = message.parts.filter((part) => part.type === 'file');

  return (
    <motion.div
      initial={message.role === 'user' ? { y: 5, opacity: 0 } : false}
      animate={{ y: 0, opacity: 1 }}
      transition={isLoading ? { duration: 0 } : {}}
      className='relative text-gray-900 w-full data-[role=user]:my-5 group/message mt-10 scroll-mt-20'
      data-role={message.role}
      data-chat-question={message.role === 'user' ? '' : undefined}
    >
      {message.role === 'user' && (
        <div
          key={message.id}
          className='overflow-hidden ml-auto max-w-[80%] w-fit'
        >
          {files.length > 0 && (
              <div className='flex flex-row justify-end gap-2'>
                {files.map((attachment, index) => (
                  <PreviewAttachment
                    id={index}
                    key={attachment.url}
                    attachment={{ name: attachment.filename, contentType: attachment.mediaType, url: attachment.url }}
                  />
                ))}
              </div>
            )}

          <article data-role={message.role}>
            <div className='whitespace-pre-wrap bg-secondary rounded-2xl px-4 py-3 mt-4'>
              {message.parts.map((part) => part.type === 'text' && part.text)}
            </div>
          </article>
        </div>
      )}

      {message.role === 'assistant' && (
        <div
          className={cn('w-full', {
            'min-h-[calc(100dvh-320px)]': requiresScrollPadding,
          })}
        >
          <div className='flex flex-col w-full overflow-hidden'>
            <article className='flex flex-col w-full overflow-hidden'>
              {showInitialThinking && <ResponseProgress thinking summary='' />}
              {message.parts.map((part, index) => {
                if (part.type === 'reasoning') {
                  const streaming = isLoading && part.state === 'streaming';
                  return (
                    <ResponseProgress
                      key={`summary-${part.id ?? index}-${streaming}`}
                      thinking={streaming}
                      summary={part.text.trim()}
                      autoExpand={isLeadingSummary(message.parts, index)}
                    />
                  );
                }

                // Previously saved replies have one combined summary.
                if (part.type === 'data-summary' && typeof part.data === 'string') {
                  return <ResponseProgress key={`legacy-${index}`} thinking={false} summary={part.data} />;
                }

                if (part.type === 'text') {
                  return (
                    <Markdown key={`message-part-${index}`}>
                      {part.text}
                    </Markdown>
                  );
                }

                if (part.type === 'tool-createArtifact') {
                  return (
                    <ArtifactCard
                      key={part.toolCallId}
                      toolInvocation={part}
                      isLoading={isLoading}
                    />
                  );
                }
              })}
            </article>
            <div
              className={clsx('mt-2 min-h-7 transition-opacity duration-200', {
                'opacity-0 focus-within:opacity-100 group-hover/message:opacity-100':
                  !isLastMessage,
                'opacity-100': isMobile,
              })}
            >
              {actionsEnabled && (text.trim() || (isLastMessage && hasArtifact)) && (
                <MessageActions
                  message={text}
                  showReload={isLastMessage}
                  reload={reload}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}

export default memo(Message);

function ResponseProgress({
  thinking,
  summary,
  autoExpand = false,
}: {
  thinking: boolean;
  summary: string;
  autoExpand?: boolean;
}) {
  // Each section owns its toggle. Only that section's end resets it.
  const [expanded, setExpanded] = useState(thinking && autoExpand);
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const follow = useRef(true);

  useEffect(() => {
    const el = panel.current;
    if (el && thinking && expanded && follow.current) el.scrollTop = el.scrollHeight;
  }, [summary, thinking, expanded]);

  if (!thinking && !summary) return null;

  return (
    <div className='mb-3 text-sm text-muted-foreground [&:not(:first-child)]:mt-3'>
      <button
        type='button'
        disabled={!summary}
        aria-label={summary ? 'Reasoning summary' : 'Thinking'}
        aria-expanded={summary ? expanded : undefined}
        aria-controls={summary ? panelId : undefined}
        className='flex h-8 items-center gap-2 rounded-md transition-colors enabled:hover:text-foreground focus-visible:outline-offset-4'
        onClick={() => setExpanded(open => !open)}
      >
        <Brain className='size-4' aria-hidden />
        <span className={cn(thinking && 'motion-safe:animate-pulse')}>
          {thinking ? 'Thinking…' : 'Reasoning summary'}
        </span>
        {summary && (
          <ChevronDown
            aria-hidden
            className={cn('size-3.5 motion-safe:transition-transform', !expanded && '-rotate-90')}
          />
        )}
      </button>
      {summary && (
        <div
          ref={panel}
          id={panelId}
          role='region'
          aria-label='Reasoning summary'
          hidden={!expanded}
          onScroll={event => {
            const el = event.currentTarget;
            follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 12;
          }}
          className={cn(
            'mt-1 whitespace-pre-wrap break-words border-l-2 pl-3 text-sm leading-6',
            thinking && 'max-h-40 overflow-y-auto'
          )}
        >
          {expanded && (
            <ReactMarkdown
              allowedElements={['p', 'strong', 'em', 'code', 'br']}
              unwrapDisallowed
              className='space-y-1'
            >
              {summary}
            </ReactMarkdown>
          )}
        </div>
      )}
    </div>
  );
}
