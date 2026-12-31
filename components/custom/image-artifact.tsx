'use client';

import { useArtifactStore } from '@/hooks/use-artifacts';
import { imageArtifacts, type ImageArtifact } from '@/lib/ai/image-artifacts';
import { cn } from '@/lib/utils';
import type { UIMessage } from 'ai';
import {
  Check, ChevronLeft, ChevronRight, Copy, Download, Maximize,
  Minus, Pencil, Plus, Scan,
} from 'lucide-react';
import {
  createContext, type ReactNode, useContext, useLayoutEffect, useMemo, useRef, useState,
} from 'react';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import Tooltip from './tooltip';

type Gallery = {
  images: Map<string, ImageArtifact>;
  busy: boolean;
  edit: (image: ImageArtifact) => void;
};

const GalleryContext = createContext<Gallery | null>(null);

export function ImageProvider({ messages, busy, edit, children }: Omit<Gallery, 'images'> & {
  messages: UIMessage[];
  children: ReactNode;
}) {
  const value = useMemo(() => ({ images: imageArtifacts(messages), busy, edit }), [messages, busy, edit]);
  return <GalleryContext.Provider value={value}>{children}</GalleryContext.Provider>;
}

function useImage(id: string) {
  const gallery = useContext(GalleryContext);
  if (!gallery) throw new Error('Missing image gallery');
  const image = gallery.images.get(id);
  const versions = Array.from(gallery.images.values()).filter(item => item.series === image?.series);
  return { ...gallery, image, versions, index: versions.findIndex(item => item.id === id) };
}

export function InlineImage({ id }: { id: string }) {
  const store = useArtifactStore();
  const { image } = useImage(id);
  if (!image) return null;
  return (
    <button
      type='button'
      aria-label='Open image in canvas'
      onClick={() => store.open(id, image)}
      className='group/photo relative my-2 w-full max-w-md cursor-zoom-in overflow-hidden rounded-2xl border focus-visible:outline-offset-2'
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={image.content} alt={image.title} className='block h-auto w-full' />
      <span className='absolute right-3 top-3 rounded-full bg-black/50 p-2 text-white opacity-0 transition-opacity group-hover/photo:opacity-100 group-focus-visible/photo:opacity-100 touch:opacity-100'>
        <Maximize className='size-4' />
      </span>
    </button>
  );
}

async function pngBlob(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  canvas.getContext('2d')!.drawImage(img, 0, 0);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(), 'image/png'));
}

export function ImageActions({ id, inline = false }: { id: string; inline?: boolean }) {
  const { image, busy, edit, index } = useImage(id);
  const [copied, setCopied] = useState(false);
  if (!image) return null;
  const size = inline ? 'size-7 touch:size-11' : 'size-8 touch:size-11';
  const name = `aipro-image-v${index + 1}.${image.mediaType.split('/')[1]}`;

  async function copy(url: string) {
    try {
      // Start the clipboard write in the click handler for Safari.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob(url) })]);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.info('Image copying is unavailable. Use Download image instead.');
    }
  }

  return (
    <>
      <Tooltip content={copied ? 'Copied' : 'Copy image'}>
        <Button type='button' variant='ghost' size='icon' className={size}
          aria-label={copied ? 'Copied' : 'Copy image'} onClick={() => copy(image.content)}>
          {copied ? <Check /> : <Copy />}
        </Button>
      </Tooltip>
      <Tooltip content='Download image'>
        <Button asChild variant='ghost' size='icon' className={size}>
          <a href={image.content} download={name} aria-label='Download image'><Download /></a>
        </Button>
      </Tooltip>
      <Tooltip content='Edit image'>
        <Button type='button' variant='ghost' size='icon' className={size} aria-label='Edit image'
          disabled={busy} onClick={() => edit(image)}>
          <Pencil />
        </Button>
      </Tooltip>
    </>
  );
}

export function ImageView({ id }: { id: string }) {
  const store = useArtifactStore();
  const { image, versions, index } = useImage(id);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef({ x: 0, y: 0 });
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState<number | null>(null);
  const scale = zoom ?? fit;
  const canPan = scale > fit;
  const changeZoom = (factor: number) => setZoom(Math.min(5, Math.max(Math.min(fit, 0.1), scale * factor)));

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || !natural.width) return;
    const measure = () => setFit(Math.max(0.01, Math.min(1,
      (el.clientWidth - 40) / natural.width, (el.clientHeight - 40) / natural.height)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [natural]);

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [scale]);

  if (!image) return null;
  const go = (step: number) => {
    const next = versions[index + step];
    if (next) store.open(next.id, next);
  };

  return (
    <div className='flex h-full flex-col'>
      <div
        ref={viewport}
        tabIndex={0}
        role='region'
        aria-label='Image viewer'
        className={cn('min-h-0 flex-1 overflow-auto overscroll-contain bg-zinc-100/70 outline-offset-[-3px] dark:bg-zinc-900',
          canPan ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in')}
        onDoubleClick={() => setZoom(canPan ? null : Math.max(1, fit * 2))}
        onPointerDown={event => {
          if (!canPan || event.pointerType === 'touch' || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={event => {
          const el = event.currentTarget;
          if (event.pointerType === 'touch' || !el.hasPointerCapture(event.pointerId)) return;
          el.scrollBy(drag.current.x - event.clientX, drag.current.y - event.clientY);
          drag.current = { x: event.clientX, y: event.clientY };
        }}
      >
        <div className='grid size-full min-h-fit min-w-fit place-items-center p-5'>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image.content}
            alt={image.title}
            draggable={false}
            onLoad={({ currentTarget }) => setNatural({ width: currentTarget.naturalWidth, height: currentTarget.naturalHeight })}
            style={{ width: natural.width * scale }}
            className='h-auto max-w-none select-none rounded-lg shadow-sm'
          />
        </div>
      </div>
      <div className={cn(
        'flex flex-wrap items-center justify-center gap-x-3 border-t bg-background px-2 py-2 text-sm',
        'touch:[&_button]:min-h-11 touch:[&_button]:min-w-11',
        process.env.NODE_ENV === 'development' && 'max-sm:pl-14'
      )}>
        {versions.length > 1 && (
          <div className='flex items-center gap-1'>
            <Button aria-label='Previous version' variant='ghost' size='icon' disabled={index === 0} onClick={() => go(-1)}><ChevronLeft /></Button>
            <span aria-live='polite' className='text-xs tabular-nums'>Version {index + 1} of {versions.length}</span>
            <Button aria-label='Next version' variant='ghost' size='icon' disabled={index === versions.length - 1} onClick={() => go(1)}><ChevronRight /></Button>
          </div>
        )}
        <div className='flex items-center'>
          <Button aria-label='Zoom out' variant='ghost' size='icon' disabled={scale <= Math.min(fit, 0.1)} onClick={() => changeZoom(0.8)}><Minus /></Button>
          <Tooltip content='Actual size'>
            <Button aria-label='Actual size' className='w-16 px-0 text-xs tabular-nums' variant='ghost' onClick={() => setZoom(1)}>
              {Math.round(scale * 100)}%
            </Button>
          </Tooltip>
          <Button aria-label='Zoom in' variant='ghost' size='icon' disabled={scale >= 5} onClick={() => changeZoom(1.25)}><Plus /></Button>
          <Tooltip content='Fit to canvas'>
            <Button aria-label='Fit to canvas' variant='ghost' size='icon' onClick={() => setZoom(null)}><Scan /></Button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
}
