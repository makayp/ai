'use client';

import { motion } from 'framer-motion';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { useLayoutPreference } from '@/hooks/use-layout-preference';

const MIN_CHAT = 360;
const MIN_CANVAS = 384;
const DEFAULT_SHARE = 0.55;

export default function ResizableCanvas({ children, fullscreen, showComposer }: {
  children: ReactNode;
  fullscreen: boolean;
  showComposer: boolean;
}) {
  const panel = useRef<HTMLElement>(null);
  const [available, setAvailable] = useState(MIN_CHAT + MIN_CANVAS);
  const [saved, save] = useLayoutPreference<number>('aipro:canvas-share', DEFAULT_SHARE);
  const [dragShare, setDragShare] = useState<number | null>(null);
  const share = dragShare ?? (Number.isFinite(saved) ? saved : DEFAULT_SHARE);
  const max = Math.max(MIN_CANVAS, available - MIN_CHAT);
  const clamp = (width: number) => Math.min(max, Math.max(MIN_CANVAS, Math.round(width)));
  const width = clamp(share * available);

  useLayoutEffect(() => {
    if (!fullscreen) return;
    const selector = showComposer ? '[data-canvas-background]' : '[data-canvas-background], [data-canvas-composer]';
    const background = Array.from(document.querySelectorAll<HTMLElement>(selector));
    const previous = document.activeElement;
    background.forEach(el => { el.inert = true; });
    if (!panel.current?.contains(previous)) panel.current?.focus({ preventScroll: true });
    return () => {
      background.forEach(el => { el.inert = false; });
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [fullscreen, showComposer]);

  // The docked history takes space from the split without resizing the window.
  useLayoutEffect(() => {
    const parent = panel.current!.parentElement!;
    const measure = () => setAvailable(parent.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);

  return (
    <motion.aside
      ref={panel}
      aria-label='Artifact canvas'
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      tabIndex={-1}
      style={fullscreen ? undefined : { width }}
      className={showComposer
        ? 'relative col-start-1 row-start-1 z-40 min-h-0 bg-background outline-none'
        : fullscreen
          ? 'fixed inset-0 z-40 bg-background outline-none'
          : 'relative col-start-2 row-span-2 row-start-1 min-h-0 bg-background outline-none'}
    >
      <div
        role='separator'
        tabIndex={0}
        aria-label='Resize artifact canvas'
        aria-orientation='vertical'
        aria-valuemin={MIN_CANVAS}
        aria-valuemax={max}
        aria-valuenow={width}
        aria-valuetext={`${width} pixels wide`}
        title='Drag or use arrow keys to resize. Double-click to reset.'
        className={fullscreen ? 'hidden' : 'group absolute inset-y-0 left-0 z-30 flex w-4 -translate-x-1/2 touch-none cursor-col-resize select-none items-center justify-center outline-none'}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
          const right = panel.current!.getBoundingClientRect().right;
          setDragShare(clamp(right - event.clientX) / available);
        }}
        onLostPointerCapture={() => {
          if (dragShare !== null) save(dragShare);
          setDragShare(null);
        }}
        onDoubleClick={() => save(DEFAULT_SHARE)}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 64 : 16;
          switch (event.key) {
            case 'ArrowLeft': save(clamp(width + step) / available); break;
            case 'ArrowRight': save(clamp(width - step) / available); break;
            case 'Home': save(MIN_CANVAS / available); break;
            case 'End': save(max / available); break;
            case 'Enter': save(DEFAULT_SHARE); break;
            default: return;
          }
          event.preventDefault();
        }}
      >
        <span className='h-full w-px bg-border transition-colors group-hover:bg-zinc-300 group-focus-visible:bg-zinc-500 group-active:bg-zinc-400' />
        <span className='absolute h-10 w-1 rounded-full bg-zinc-300 transition-colors group-hover:bg-zinc-400 group-focus-visible:bg-zinc-600 group-active:bg-zinc-500' />
      </div>
      <div className='flex h-full flex-col overflow-hidden [container-type:inline-size]'>
        {children}
      </div>
    </motion.aside>
  );
}
