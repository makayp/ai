import type { ReactNode } from 'react';
import type { ChatTask } from '@/lib/ai/chat-task';
import { ChatSuggestions } from './chat-suggestions';
import RecentArtifacts from './recent-artifacts';

export default function Overview({ home, task, onSelect, disableImage, children }: {
  home: boolean;
  task: ChatTask | null;
  onSelect: (task: ChatTask | null) => void;
  disableImage: boolean;
  children: ReactNode;
}) {
  // Keep the same composer and textarea mounted when the first message moves
  // the input from the center of the home screen to the bottom of the chat.
  return (
    <div className={home ? 'my-auto w-full shrink-0 pb-10 pt-7 sm:pb-16 sm:pt-10' : 'contents'}>
      {home && (
        <h2 className='mb-5 text-center text-[26px] font-semibold leading-tight tracking-[-0.04em] text-foreground sm:mb-6 sm:text-[34px]'>
          What can I help with?
        </h2>
      )}
      {children}
      {home && (
        <div className='mx-auto w-[calc(100%-32px)] max-w-3xl sm:w-[calc(100%-70px)]'>
          <ChatSuggestions task={task} onSelect={onSelect} disableImage={disableImage} />
          <RecentArtifacts />
        </div>
      )}
    </div>
  );
}
