import { formatDay, formatTime } from '@/lib/ai/message-time';
import { cn } from '@/lib/utils';
import Copy from './copy';
import ReloadButton from './reload-button';

type MessageActionsProps = {
  message: string;
  date?: Date;
  user?: boolean;
  pinned?: boolean;
  reload?: () => Promise<void>;
};

export default function MessageActions({
  message,
  date,
  user = false,
  pinned,
  reload,
}: MessageActionsProps) {
  return (
    <div
      className={cn(
        'mt-0.5 flex h-8 touch:h-11 items-center gap-0.5 text-muted-foreground opacity-0 transition-opacity duration-150',
        'group-hover/message:opacity-100 group-focus-within/message:opacity-100 touch:opacity-100',
        pinned && 'opacity-100',
        user && 'justify-end'
      )}
    >
      {message.trim() && (
        <Copy
          text={message}
          description={user ? 'Copy message' : 'Copy response'}
          className='size-7 touch:size-11 text-muted-foreground'
        />
      )}
      {reload && <ReloadButton onClick={reload} className='size-7 touch:size-11 text-muted-foreground' />}
      {date && (
        <time
          dateTime={date.toISOString()}
          title={`${formatDay(date)} · ${formatTime(date)}`}
          className={cn('whitespace-nowrap text-xs tabular-nums', user ? 'order-first mr-1' : 'ml-1')}
        >
          {formatTime(date)}
        </time>
      )}
    </div>
  );
}
