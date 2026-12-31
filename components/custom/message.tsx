import { messageDate } from '@/lib/ai/message-time';
import { messageText } from '@/lib/ai/messages';
import { cn } from '@/lib/utils';
import type { UIMessage } from 'ai';
import ReactMarkdown from 'react-markdown';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { assistantDisplayParts, summaryTitle } from '@/lib/ai/progress';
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
  imageReply: boolean;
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
  imageReply,
  actionsEnabled,
  reload,
  requiresScrollPadding,
}: MessageProps) {
  const date = messageDate(message);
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
      className='relative w-full scroll-mt-28 text-gray-900 mt-1 data-[role=user]:mt-3'
      data-role={message.role}
      data-chat-question={message.role === 'user' ? '' : undefined}
    >
      {message.role === 'user' && (
        <div
          key={message.id}
          className='group/message flex flex-col items-end ml-auto max-w-[80%] w-fit'
        >
          {files.length > 0 && (
            <div className='flex max-w-full flex-wrap justify-end gap-2'>
              {files.map((attachment, index) => (
                <PreviewAttachment
                  id={index}
                  key={attachment.url}
                  attachment={{ name: attachment.filename, contentType: attachment.mediaType, url: attachment.url }}
                />
              ))}
            </div>
          )}

          <article
            data-role={message.role}
            className={cn('max-w-full whitespace-pre-wrap break-words rounded-2xl bg-secondary px-4 py-3', files.length > 0 && 'mt-2')}
          >
            {text}
          </article>
          <MessageActions user message={text} date={date} />
        </div>
      )}

      {message.role === 'assistant' && (
        <div
          className={cn('w-full', {
            'min-h-[calc(100dvh-320px)]': requiresScrollPadding,
          })}
        >
          <div className='group/message flex flex-col w-full'>
            <article className='flex flex-col w-full overflow-hidden'>
              {isLoading && !files.length && ((imageReply && !text) || message.parts.some(part =>
                part.type === 'tool-generateImage' && part.state === 'input-available')) && (
                <p role='status' className='py-3 text-sm text-muted-foreground motion-safe:animate-pulse'>Creating image…</p>
              )}
              {files.map(file => file.url.startsWith('data:image/') && (
                <figure key={file.mediaType} className='my-2 w-full max-w-md'>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={file.url} alt='Generated image' className='aspect-square w-full rounded-2xl border' />
                  <a href={file.url} download='aipro-image.webp' className='inline-flex min-h-11 items-center text-sm text-muted-foreground hover:underline'>
                    Download image
                  </a>
                </figure>
              ))}
              {showInitialThinking && <ResponseProgress thinking summary='' />}
              {assistantDisplayParts(message.parts).map((part, index) => {
                if (part.type === 'reasoning') {
                  const streaming = isLoading && part.state === 'streaming';
                  return (
                    <ResponseProgress
                      key={`summary-${part.id ?? index}-${streaming}`}
                      thinking={streaming}
                      summary={part.text.trim()}
                      autoExpand={index === 0}
                    />
                  );
                }

                if (part.type === 'text') {
                  return (
                    <Markdown key={`message-part-${index}`} streaming={isLoading && part.state === 'streaming'}>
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
            {actionsEnabled && (text.trim() || hasArtifact || files.length > 0) ? (
              <MessageActions
                message={text}
                date={date}
                reload={isLastMessage && !imageReply && !files.length ? reload : undefined}
              />
            ) : (
              <div aria-hidden className='mt-0.5 h-8 touch:h-11' />
            )}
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
  const reduceMotion = useReducedMotion();
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const follow = useRef(true);

  useEffect(() => {
    const el = panel.current;
    if (el && thinking && expanded && follow.current) el.scrollTop = el.scrollHeight;
  }, [summary, thinking, expanded]);

  if (!thinking && !summary) return null;
  const title = thinking ? summaryTitle(summary) : '';
  const label = thinking ? title || 'Thinking…' : 'Reasoning summary';

  return (
    <div className='mb-3 text-sm text-muted-foreground [&:not(:first-child)]:mt-3'>
      <button
        type='button'
        disabled={!summary}
        aria-label={summary ? 'Reasoning summary' : 'Thinking'}
        title={title || undefined}
        aria-expanded={summary ? expanded : undefined}
        aria-controls={summary ? panelId : undefined}
        className='flex h-8 max-w-full items-center gap-2 rounded-md transition-colors enabled:hover:text-foreground focus-visible:outline-offset-4'
        onClick={() => setExpanded(open => !open)}
      >
        <Brain className='size-4 shrink-0' aria-hidden />
        <span className={cn('relative min-w-0 overflow-hidden text-left', thinking && 'motion-safe:animate-pulse')}>
          <AnimatePresence initial={false} mode='popLayout'>
            <motion.span
              key={label}
              className='block truncate'
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: reduceMotion ? 0 : 0.16 }}
            >
              {label}
            </motion.span>
          </AnimatePresence>
        </span>
        {summary && (
          <ChevronDown
            aria-hidden
            className={cn('size-3.5 shrink-0 motion-safe:transition-transform', !expanded && '-rotate-90')}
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
