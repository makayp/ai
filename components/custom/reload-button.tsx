import { Button } from '../ui/button';
import Tooltip from './tooltip';
import { RefreshCcw } from 'lucide-react';
import { twMerge } from 'tailwind-merge';

type ReloadButtonProps = {
  onClick: () => Promise<void>;
  className?: string;
};

export default function ReloadButton({
  onClick,
  className,
}: ReloadButtonProps) {
  return (
    <Tooltip content='Regenerate'>
      <Button
        size='icon'
        variant='outline'
        aria-label='Regenerate'
        onClick={() => onClick()}
        className={twMerge('text-gray-700', className)}
      >
        <RefreshCcw className='stroke-[2.2px]' />
      </Button>
    </Tooltip>
  );
}
