import { useIsMobile } from '@/hooks/use-mobile';
import { messageText } from '@/lib/ai/messages';
import { cn } from '@/lib/utils';
import type { UIMessage } from 'ai';
import ReactMarkdown from 'react-markdown';
import clsx from 'clsx';
import { motion } from 'framer-motion';
import { reasoningSummary, type Progress } from '@/lib/ai/progress';
import { ChevronDown, Brain } from 'lucide-react';
import { memo, useEffect, useId, useRef, useState } from 'react';
import ArtifactCard from './artifact-card';
import { LoaderIcon } from './icons';
import Markdown from './markdown';
import MessageActions from './message-actions';
import PreviewAttachment from './preview-attachment';

type MessageProps = {
  message: UIMessage;
  isLastMessage: boolean;
  progress?: Progress;
  actionsEnabled: boolean;
  reload: () => Promise<void>;
  requiresScrollPadding?: boolean;
};

function Message({
  message,
  isLastMessage,
  progress,
  actionsEnabled,
  reload,
  requiresScrollPadding,
}: MessageProps) {
  const isMobile = useIsMobile();
  const text = messageText(message);
  const isLoading = !!progress;
  const hasArtifact = message.parts.some(part =>
    part.type === 'tool-createArtifact' && part.state === 'output-available'
  );
  const files = message.parts.filter((part) => part.type === 'file');

  return (
    <motion.div
      initial={{ y: 5, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={isLoading ? { duration: 0 } : {}}
      className='relative text-gray-900 w-full data-[role=user]:my-5 group/message mt-10'
      data-role={message.role}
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
          <ResponseProgress
            key={isLoading ? 'streaming' : 'settled'}
            progress={progress}
            summary={reasoningSummary(message)}
          />

          <div className='flex flex-col w-full overflow-hidden'>
            <article className={'flex flex-col w-full overflow-hidden'}>
              {message.parts.map((part, index) => {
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
              className={clsx('transition-all duration-200 mt-2', {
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

export function ResponseProgress({
  progress,
  summary = '',
}: {
  progress?: Progress;
  summary?: string;
}) {
  // The parent changes this component's key only on stream completion.
  // Manual toggles survive incoming deltas, tool calls and the typing phase.
  const [expanded, setExpanded] = useState(!!progress);
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const follow = useRef(true);

  useEffect(() => {
    const el = panel.current;
    if (el && progress && expanded && follow.current) el.scrollTop = el.scrollHeight;
  }, [summary, progress, expanded]);

  if (!progress && !summary) return null;

  const status = progress && (
    <span role='status' className='flex items-center gap-2'>
      <span className='motion-safe:animate-spin' aria-hidden><LoaderIcon /></span>
      <span className='motion-safe:animate-pulse'>
        {progress === 'thinking' ? 'Thinking…' : 'Typing…'}
      </span>
    </span>
  );

  return (
    <div className='mb-3 text-sm text-muted-foreground'>
      {!summary ? status : (
        <>
          <button
            type='button'
            aria-label='Reasoning summary'
            aria-expanded={expanded}
            aria-controls={panelId}
            className='flex min-h-8 items-center gap-2 rounded-md transition-colors hover:text-foreground focus-visible:outline-offset-4'
            onClick={() => setExpanded(open => !open)}
          >
            {status ?? <><Brain className='size-4' aria-hidden />Reasoning summary</>}
            <ChevronDown
              aria-hidden
              className={cn('size-3.5 motion-safe:transition-transform', !expanded && '-rotate-90')}
            />
          </button>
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
              progress && 'max-h-40 overflow-y-auto'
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
        </>
      )}
    </div>
  );
}
