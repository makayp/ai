import { useIsMobile } from '@/hooks/use-mobile';
import { messageText } from '@/lib/ai/messages';
import { cn } from '@/lib/utils';
import type { UIMessage } from 'ai';
import ReactMarkdown from 'react-markdown';
import clsx from 'clsx';
import { motion } from 'framer-motion';
import type { Progress } from '@/lib/ai/progress';
import { memo, useEffect, useRef } from 'react';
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
          {progress && <ResponseProgress progress={progress} />}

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

export function ResponseProgress({ progress }: { progress: Progress }) {
  const summary = useRef<HTMLDivElement>(null);
  const thinking = progress.phase === 'thinking';

  useEffect(() => {
    const element = summary.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [progress.summary]);

  return (
    <div className='mb-3 text-sm text-muted-foreground'>
      <div role='status' className='flex items-center gap-2'>
        <span className='motion-safe:animate-spin' aria-hidden><LoaderIcon /></span>
        <span className='motion-safe:animate-pulse'>{thinking ? 'Thinking…' : 'Typing…'}</span>
      </div>
      {progress.summary.trim() && (
        <div
          ref={summary}
          role='region'
          aria-label='Reasoning summary'
          className='mt-2 max-h-28 overflow-y-auto whitespace-pre-wrap break-words border-l-2 pl-3 text-sm leading-6'
        >
          <ReactMarkdown
            allowedElements={['p', 'strong', 'em', 'code', 'br']}
            unwrapDisallowed
            className='space-y-1'
          >
            {progress.summary}
          </ReactMarkdown>
        </div>
      )}
    </div>
  );
}
