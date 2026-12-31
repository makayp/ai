import { useIsMobile } from '@/hooks/use-mobile';
import { messageText } from '@/lib/ai/messages';
import { cn } from '@/lib/utils';
import { UIMessage } from 'ai';
import clsx from 'clsx';
import { motion } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { memo } from 'react';
import { AnimateText } from './AnimatedText';
import ArtifactCard from './artifact-card';
import { LoaderIcon } from './icons';
import Markdown from './markdown';
import MessageActions from './message-actions';
import PreviewAttachment from './preview-attachment';

type MessageProps = {
  message: UIMessage;
  isLastMessage: boolean;
  isLoading: boolean;
  reload: () => Promise<void>;
  requiresScrollPadding?: boolean;
};

function Message({
  message,
  isLastMessage,
  isLoading,
  reload,
  requiresScrollPadding,
}: MessageProps) {
  const isMobile = useIsMobile();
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
          {isLoading && <StreamingMessage />}
          {requiresScrollPadding && !isLoading && <ReadyMessage />}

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
              {(!isLastMessage || !isLoading) && (
                <MessageActions
                  message={messageText(message)}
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

export const ThinkingMessage = ({ reasoning }: { reasoning: boolean }) => {
  const role = 'assistant';

  return (
    <div
      className='w-full mx-auto max-w-3xl mt-10 min-h-[calc(100dvh-320px)]'
      data-role={role}
    >
      <div className='flex gap-3 md:gap-5'>
        <div className='flex flex-col gap-2 w-full pt-px'>
          <motion.div
            initial={{ y: 5, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 2 }}
            className='text-muted-foreground'
          >
            <p className='animate-pulse'>{reasoning ? 'Thinking…' : 'Generating…'}</p>
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export const StreamingMessage = () => {
  const role = 'assistant';

  return (
    <div className='w-full mx-auto max-w-3xl mb-2' data-role={role}>
      <div className='flex gap-3 md:gap-5'>
        <div className='flex flex-col gap-2 w-full pt-px'>
          <motion.div
            initial={{ y: 5, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className='text-muted-foreground flex items-center gap-2'
          >
            <span className='animate-spin'>
              <LoaderIcon />
            </span>
            <p className='animate-pulse'>Generating</p>
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export const ReadyMessage = () => {
  const readyMessage = 'AI generated response is ready!';

  return (
    <div className='w-full mx-auto max-w-3xl mb-2'>
      <div className='flex gap-3 md:gap-5'>
        <div className='flex flex-col gap-2 w-full pt-px'>
          <motion.div
            initial={{ y: 5, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className='text-muted-foreground flex items-center gap-2'
          >
            <span className='flex items-center gap-2'>
              <Sparkles size={18} />
            </span>
            <p>
              <AnimateText duration={1} staggerDelay={0.05}>
                {readyMessage}
              </AnimateText>
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
};
