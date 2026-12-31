import { Clock3, Info, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { notices, parseNotice } from '@/lib/ai/notices';

type ErrorProps = {
  error: Error;
  partial?: boolean;
  image?: boolean;
  reload: () => Promise<void>;
};

const guidance = {
  tooLarge: 'Try a shorter message or fewer attachments.',
  invalid: 'Check your message and reattach any images.',
  interrupted: 'You can keep reading the partial reply or try again.',
  offline: 'Check your connection and try again.',
  unavailable: 'Please try again in a few minutes.',
  busy: 'Please try again in a moment.',
  failed: 'Please try again in a moment.',
  image: 'Select Create image to try again.',
};

export default function ChatError({ error, partial, image, reload }: ErrorProps) {
  const { code, resetAt } = parseNotice(error, partial, image);
  const [now, setNow] = useState(Date.now);
  const waiting = !!resetAt && resetAt > now;
  useEffect(() => {
    if (!waiting || !resetAt) return;
    // A monthly reset can be further away than the browser timer limit.
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(86400000, Math.max(1, resetAt - Date.now())));
    return () => window.clearTimeout(timer);
  }, [waiting, resetAt, now]);

  const Icon = resetAt ? Clock3 : Info;
  const canRetry = !waiting && !image && code !== 'invalid' && code !== 'tooLarge';
  const when = resetAt && new Date(resetAt);
  const detail = image && !waiting && code !== 'tooLarge' && code !== 'invalid' ? guidance.image :
    code in guidance ? guidance[code as keyof typeof guidance] : 'Please try again later.';

  return (
    <div role='status' className='my-3 flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/40 px-4 py-3 text-sm'>
      <Icon aria-hidden className='size-4 shrink-0 self-start mt-0.5 text-muted-foreground' />
      <div className='min-w-0 flex-1'>
        <p className='font-medium text-foreground/85'>{notices[code]}</p>
        <p className='mt-0.5 text-[13px] leading-5 text-muted-foreground'>
          {waiting && when ? (
            <>Try again at <time dateTime={when.toISOString()}>{when.toLocaleString(undefined, {
              hour: 'numeric', minute: '2-digit', second: when.getSeconds() ? '2-digit' : undefined,
              timeZoneName: 'short',
            })}</time> on {when.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}.</>
          ) : resetAt && !image ? 'You can try again now.' : detail}
        </p>
      </div>
      {canRetry && (
        <button type='button' onClick={reload}
          className='flex shrink-0 min-h-8 touch:min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-medium hover:bg-muted focus-visible:outline-offset-2'>
          <RotateCcw aria-hidden className='size-3.5' /> Try again
        </button>
      )}
    </div>
  );
}
