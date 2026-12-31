import type { Attachment } from '@/lib/ai/messages';
import { X } from 'lucide-react';
import { memo } from 'react';
import { LoaderIcon } from './icons';

function PreviewAttachment({
  id,
  attachment,
  onRemove,
  isUploading = false,
}: {
  id: number;
  attachment: Attachment;
  onRemove?: (index: number) => void;
  isUploading?: boolean;
}) {
  const { name, url, contentType } = attachment;

  return (
    <div className='flex flex-col gap-2 group'>
      <div className='w-20 h-16 aspect-video bg-muted rounded-md relative flex flex-col items-center justify-center'>
        {contentType ? (
          contentType.startsWith('image') ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={id}
              src={url}
              alt={name ?? 'An image attachment'}
              className='rounded-md size-full object-cover'
            />
          ) : (
            <div className='' />
          )
        ) : (
          <div className='' />
        )}

        {isUploading && (
          <div className='animate-spin absolute text-zinc-500'>
            <LoaderIcon />
          </div>
        )}

        {onRemove && (
          <button
            type='button'
            aria-label={name ? `Remove ${name}` : 'Remove attachment'}
            className='absolute right-0 top-0 flex size-7 touch:size-11 items-start justify-end rounded-md p-1 text-zinc-500 hover:text-red-500 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 touch:opacity-100 focus-visible:outline-offset-[-2px]'
            onClick={() => {
              onRemove(id);
            }}
          >
            <span className='rounded-full bg-background/90 p-0.5'>
              <X className='size-4' />
            </span>
          </button>
        )}
      </div>
      <div className='text-xs text-zinc-500 max-w-16 truncate'>{name}</div>
    </div>
  );
}

export default memo(PreviewAttachment);
