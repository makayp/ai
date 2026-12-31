'use client';

import { ChevronDown, Lightbulb, Zap, Brain, BrainCircuit } from 'lucide-react';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { DEFAULT_EFFORT, EFFORTS, isEffort, type Effort } from '@/lib/ai/models';

const labels = {
  none: ['Instant', 'Fastest · Everyday questions'],
  low: ['Low', 'Fast · Light reasoning'],
  medium: ['Medium', 'Balanced · Multi-step tasks'],
  high: ['High', 'Slower · Complex problems'],
} satisfies Record<Effort, [string, string]>;

const preference = 'aipro:reasoning';

export function useReasoning() {
  const [effort, setEffort] = useState<Effort>(() => {
    try {
      const saved = localStorage.getItem(preference);
      if (isEffort(saved)) return saved;
    } catch { /* Storage may be unavailable. */ }
    return DEFAULT_EFFORT;
  });
  function select(value: Effort) {
    setEffort(value);
    try {
      localStorage.setItem(preference, value);
    } catch { /* Retain the in-memory selection. */ }
  }
  return { effort, select };
}

const icons = { none: Zap, low: Lightbulb, medium: Brain, high: BrainCircuit };

export function ReasoningMenu({ effort, onChange, disabled, compact }: {
  compact?: boolean;
  effort: Effort;
  onChange: (level: Effort) => void;
  disabled: boolean;
}) {
  const Icon = icons[effort];
  const label = labels[effort][0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild disabled={disabled}>
        <Button
          type='button'
          variant='ghost'
          aria-label={`Reasoning: ${label}`}
          className={cn(
            'group h-8 gap-1.5 rounded-full px-2.5 text-[13px] text-zinc-600 data-[state=open]:bg-muted data-[state=open]:text-foreground',
            compact && '[@container(max-width:360px)]:px-1'
          )}
        >
          <Icon aria-hidden strokeWidth={1.8} />
          <span className={cn(compact && '[@container(max-width:360px)]:hidden')}>{label}</span>
          <ChevronDown aria-hidden className={cn(
            '!size-3.5 text-zinc-500 transition-transform group-data-[state=open]:rotate-180',
            compact && '[@container(max-width:280px)]:hidden'
          )} />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side='top'
        align='start'
        sideOffset={10}
        collisionPadding={12}
        className='w-64 rounded-2xl p-1.5 shadow-lg'
        onClick={(event) => event.stopPropagation()}
      >
        <DropdownMenuLabel className='px-3 py-2 text-xs font-medium text-muted-foreground'>
          Reasoning
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={effort}
          onValueChange={(value) => { if (isEffort(value)) onChange(value); }}
        >
          {EFFORTS.map((value) => {
            const OptionIcon = icons[value];
            const [name, detail] = labels[value];
            return (
              <DropdownMenuRadioItem
                key={value}
                value={value}
                className='cursor-pointer gap-3 rounded-xl py-2 pl-3 pr-7 [&>span:first-child]:left-auto [&>span:first-child]:right-3'
              >
                <OptionIcon aria-hidden className='size-4 shrink-0 text-zinc-600' />
                <span className='flex flex-col gap-0.5'>
                  <span className='font-medium'>{name}</span>
                  <span className='text-xs text-muted-foreground'>{detail}</span>
                </span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
