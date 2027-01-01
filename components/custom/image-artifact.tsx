'use client';

import { useArtifactStore } from '@/hooks/use-artifacts';
import { imageArtifacts, type ImageArtifact } from '@/lib/ai/image-artifacts';
import { useImageZoom } from '@/hooks/use-image-zoom';
import { cn } from '@/lib/utils';
import type { UIMessage } from 'ai';
import {
  Check, ChevronLeft, ChevronRight, Copy, Download, ImageIcon, Maximize,
  MessageCirclePlus, Minus, Pencil, Plus, Scan,
} from 'lucide-react';
import {
  createContext, type ReactNode, useContext, useMemo, useState,
} from 'react';
import { useReducedMotion } from 'framer-motion';
import { toast } from 'sonner';
import { Button } from '../ui/button';
import Tooltip from './tooltip';

type Gallery = {
  images: Map<string, ImageArtifact>;
  busy: boolean;
  attach: (image: ImageArtifact, edit: boolean) => void;
};

const GalleryContext = createContext<Gallery | null>(null);

export function ImageProvider({ messages, busy, attach, children }: Omit<Gallery, 'images'> & {
  messages: UIMessage[];
  children: ReactNode;
}) {
  const value = useMemo(() => ({ images: imageArtifacts(messages), busy, attach }), [messages, busy, attach]);
  return <GalleryContext.Provider value={value}>{children}</GalleryContext.Provider>;
}

export function useImageGallery() {
  const gallery = useContext(GalleryContext);
  if (!gallery) throw new Error('Missing image gallery');
  return gallery;
}

function useImage(id: string) {
  const gallery = useImageGallery();
  const image = gallery.images.get(id);
  const versions = Array.from(gallery.images.values()).filter(item => item.series === image?.series);
  return { ...gallery, image, versions, index: versions.findIndex(item => item.id === id) };
}

function ImageLoadingFrame({ revealing }: { revealing: boolean }) {
  return (
    <div
      role='status'
      aria-hidden={revealing}
      className='absolute inset-0 isolate grid place-items-center overflow-hidden rounded-2xl border bg-[#f8f8fa]'
    >
      <div aria-hidden className='image-loading-glow absolute inset-0 -z-10'>
        <span />
      </div>
      <div className='flex flex-col items-center gap-3 text-sm font-medium text-[#60616a]'>
        <ImageIcon aria-hidden className='size-7' strokeWidth={1.5} />
        Creating image…
      </div>
    </div>
  );
}

type ImageProps = { id: string; pending: boolean; actionsEnabled: boolean };

export function InlineImage({ id, pending, actionsEnabled }: ImageProps) {
  const store = useArtifactStore();
  const image = useImageGallery().images.get(id);
  // Keep the same frame through the file event and decoding. Historical images
  // mount ready, so navigating between saved chats never replays the reveal.
  const [phase, setPhase] = useState<'waiting' | 'revealing' | 'ready' | 'failed'>(pending ? 'waiting' : 'ready');
  const reduceMotion = useReducedMotion();
  if (!pending && !image) return null;
  if (phase === 'failed') return <p className='my-2 text-sm text-muted-foreground'>Image could not be displayed.</p>;
  return (
    <figure id={`artifact-${id}`} className='group/photo relative my-2 w-full max-w-md scroll-mt-14'>
      <div className={cn('relative', !image && 'aspect-square')}>
        {phase !== 'ready' && <ImageLoadingFrame revealing={phase === 'revealing'} />}
        {image && (
          <button
            type='button'
            aria-label='Open image in canvas'
            disabled={phase === 'waiting'}
            onClick={() => store.open(id, image)}
            className={cn(
              'relative block w-full cursor-zoom-in overflow-hidden rounded-2xl border focus-visible:outline-offset-2',
              phase === 'waiting' && 'invisible'
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={image.content} alt={image.title} width={816} height={816}
              onLoad={() => { if (phase === 'waiting') setPhase(reduceMotion ? 'ready' : 'revealing'); }}
              onError={() => setPhase('failed')}
              onAnimationEnd={event => { if (event.animationName === 'image-settle') setPhase('ready'); }}
              className={cn('block h-auto w-full', phase === 'revealing' && 'image-arrival')} />
            <span className='absolute right-3 top-3 rounded-full bg-black/55 p-2 text-white opacity-0 transition-opacity group-hover/photo:opacity-100 group-focus-within/photo:opacity-100 touch:opacity-100'>
              <Maximize className='size-4' />
            </span>
          </button>
        )}
      </div>
      {image && phase !== 'waiting' && actionsEnabled && <ImageActions id={id} inline />}
    </figure>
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
  const { image, busy, attach, index } = useImage(id);
  const [copied, setCopied] = useState(false);
  if (!image) return null;
  const size = cn('size-8 touch:size-11', inline && 'shrink-0 rounded-full text-white hover:bg-white/20 hover:text-white focus-visible:ring-white');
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

  const editButton = (
    <Tooltip content='Edit image'>
      <Button type='button' variant='ghost' size='icon' className={size} aria-label='Edit image'
        disabled={busy} onClick={() => attach(image, true)}>
        <Pencil />
      </Button>
    </Tooltip>
  );
  const fileButtons = (
    <>
      <Tooltip content='Add to chat'>
        <Button type='button' variant='ghost' size='icon' className={size} aria-label='Add to chat'
          disabled={busy} onClick={() => attach(image, false)}>
          <MessageCirclePlus />
        </Button>
      </Tooltip>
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
    </>
  );
  if (!inline) return <>{fileButtons}{editButton}</>;

  return (
    <div className='group/tools absolute left-3 top-3 flex items-center overflow-hidden rounded-full bg-black/55 text-white opacity-0 backdrop-blur-sm transition-opacity group-hover/photo:opacity-100 group-focus-within/photo:opacity-100 touch:opacity-100'>
      {editButton}
      <div className='flex max-w-0 overflow-hidden opacity-0 motion-safe:transition-[max-width,opacity] motion-safe:duration-200 group-hover/tools:max-w-36 group-hover/tools:opacity-100 group-focus-within/tools:max-w-36 group-focus-within/tools:opacity-100 touch:max-w-36 touch:opacity-100'>
        {fileButtons}
      </div>
    </div>
  );
}

export function ImageView({ id }: { id: string }) {
  const store = useArtifactStore();
  const { image, versions, index } = useImage(id);
  const { viewport, imageRef, handlers, width, scale, canPan, minScale, changeZoom, setZoom, onLoad } = useImageZoom();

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
        className='min-h-0 flex-1 touch-none overflow-auto overscroll-contain bg-zinc-100/70 outline-offset-[-3px] dark:bg-zinc-900'
        {...handlers}
      >
        <div className='grid size-full min-h-fit min-w-fit place-items-center p-5'>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image.content}
            alt={image.title}
            draggable={false}
            ref={imageRef}
            onLoad={onLoad}
            style={{ width }}
            className={cn('h-auto max-w-none select-none rounded-lg shadow-sm', canPan ? 'cursor-zoom-out' : 'cursor-zoom-in')}
          />
        </div>
      </div>
      <div className='flex flex-wrap items-center justify-center gap-x-3 border-t bg-background px-2 py-2 text-sm touch:[&_button]:min-h-11 touch:[&_button]:min-w-11'>
        {versions.length > 1 && (
          <div className='flex items-center gap-1'>
            <Button aria-label='Previous version' variant='ghost' size='icon' disabled={index === 0} onClick={() => go(-1)}><ChevronLeft /></Button>
            <span aria-live='polite' className='text-xs tabular-nums'>Version {index + 1} of {versions.length}</span>
            <Button aria-label='Next version' variant='ghost' size='icon' disabled={index === versions.length - 1} onClick={() => go(1)}><ChevronRight /></Button>
          </div>
        )}
        <div className='flex items-center'>
          <Button aria-label='Zoom out' variant='ghost' size='icon' disabled={scale <= minScale} onClick={() => changeZoom(0.8)}><Minus /></Button>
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
