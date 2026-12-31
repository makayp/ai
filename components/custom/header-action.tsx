import { type ComponentPropsWithoutRef, forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';

type Props = ComponentPropsWithoutRef<typeof Button> & { label: string };

// Both actions collapse together, including in a narrow split-screen chat.
const HeaderAction = forwardRef<HTMLButtonElement, Props>(function HeaderAction(
  { label, children, className, variant, ...props }, ref
) {
  return (
    <Button
      ref={ref}
      type='button'
      variant={variant}
      aria-label={label}
      title={label}
      className={cn(
        'relative size-9 gap-1.5 rounded-full p-0 text-[13px] shadow-none',
        // Extend the hit area to 44px without enlarging the visible buttons.
        'touch:after:absolute',
        variant === 'outline' ? 'touch:after:-inset-[5px]' : 'touch:after:-inset-1',
        '[@container(min-width:480px)]:w-auto [@container(min-width:480px)]:px-3',
        '[@container(min-width:480px)]:[&_svg]:size-[15px]',
        className
      )}
      {...props}
    >
      {children}
      <span className='hidden [@container(min-width:480px)]:inline'>{label}</span>
    </Button>
  );
});

export default HeaderAction;
