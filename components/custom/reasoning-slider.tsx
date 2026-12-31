'use client';

import { Lightbulb } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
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

export function ReasoningSlider({ effort, onChange, disabled }: {
  effort: Effort;
  onChange: (level: Effort) => void;
  disabled: boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [focused, setFocused] = useState(false);
  const tapTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(tapTimer.current), []);
  const tip = useId();
  const index = EFFORTS.indexOf(effort);
  const [label, detail] = labels[EFFORTS[hover ?? index]];
  const show = !disabled && (hover !== null || focused);

  return (
    <div
      className='flex h-10 items-center gap-2'
      onClick={(e) => e.stopPropagation()}
      onPointerLeave={(event) => {
        setHover(null);
        if (event.pointerType === 'mouse') setFocused(false);
      }}
      onPointerEnter={() => setHover(index)}
    >
      <Lightbulb
        aria-hidden
        size={17}
        strokeWidth={1.9}
        className={[
          'text-zinc-500',
          'text-blue-500',
          'fill-blue-100 text-blue-600',
          'fill-blue-200 text-blue-700',
        ][index]}
      />
      <div className='relative flex h-10 w-[104px] items-center'>
        <div aria-hidden className='absolute inset-x-0 h-3.5 rounded-full bg-zinc-200'>
          <div className='absolute inset-y-0 left-0 rounded-l-full bg-[#1086ff]'
            style={{ width: `calc(8px + (100% - 16px) * ${index / 3})` }} />
          <div className='absolute inset-x-2 flex h-full items-center justify-between'>
            {EFFORTS.map((value, i) => (
              <span key={value} className={`size-1 rounded-full ${i < index ? 'bg-white/65' : 'bg-zinc-400'}`} />
            ))}
          </div>
        </div>
        <input
          type='range'
          min={0}
          max={3}
          step={1}
          value={index}
          disabled={disabled}
          aria-label='Reasoning'
          aria-valuetext={labels[effort].join(' — ')}
          aria-describedby={show ? tip : undefined}
          className='reasoning-range relative h-full w-full cursor-pointer appearance-none rounded-lg bg-transparent focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-500 disabled:cursor-default'
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => {
            setHover(null);
            setFocused(e.key !== 'Escape');
          }}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || e.buttons) return;
            const { left, width } = e.currentTarget.getBoundingClientRect();
            const pos = Math.round(((e.clientX - left - 8) / (width - 16)) * 3);
            setHover(Math.max(0, Math.min(3, pos)));
          }}
          onPointerDown={() => {
            window.clearTimeout(tapTimer.current);
            setHover(null);
            setFocused(true);
          }}
          onPointerUp={(event) => {
            if (event.pointerType !== 'mouse') {
              tapTimer.current = window.setTimeout(() => setFocused(false), 1600);
            }
          }}
          onPointerCancel={() => setFocused(false)}
          onChange={(e) => {
            setHover(null);
            onChange(EFFORTS[e.currentTarget.valueAsNumber]);
          }}
        />
      </div>
      {show && (
        <div id={tip} role='tooltip' className='pointer-events-none absolute left-3 bottom-full z-50 mb-2 w-max rounded-xl bg-zinc-900 px-3 py-2 text-xs leading-5 text-white shadow-md'>
          <div className='font-semibold'>{label}</div>
          <div className='text-zinc-300'>{detail}</div>
        </div>
      )}
    </div>
  );
}
