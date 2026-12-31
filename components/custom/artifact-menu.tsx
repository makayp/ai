'use client';

import { useArtifactSelector, useArtifactStore } from '@/hooks/use-artifacts';
import { ARTIFACT_KIND_LABELS, artifactStopLabel, type Artifact } from '@/lib/ai/artifacts';
import { chatArtifacts } from '@/lib/ai/chat-artifacts';
import type { UIMessage } from 'ai';
import { Check } from 'lucide-react';
import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import { chatPath } from '@/hooks/use-chat-history';
import { toast } from 'sonner';
import HeaderAction from './header-action';
import { ArtifactsIcon } from './icons';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import ArtifactKindIcon from './artifact-kind-icon';
import { useImageGallery } from './image-artifact';

export default function ArtifactMenu({ chatId, messages }: { chatId: string; messages: UIMessage[] }) {
  const store = useArtifactStore();
  const { images } = useImageGallery();
  const activeId = useArtifactSelector(state => state.activeId);
  // Subscribe to tool transitions only. Streaming code can grow by thousands
  // of chunks without changing a menu item's title or status.
  const pending = useMemo(() => messages.flatMap(message => message.parts.flatMap(part =>
    part.type === 'tool-createArtifact' && part.state === 'input-available' ? [part.toolCallId] : []
  )), [messages]);
  useArtifactSelector(state => pending.map(id => state.artifacts[id]?.status).join(','));
  const items = chatArtifacts(messages, images, store.getState().artifacts);

  const select = useCallback((artifact: Artifact, jump = false) => {
    const target = document.getElementById(`artifact-${artifact.id}`);
    store.open(artifact.id, artifact);
    // Opening a split changes message widths. Measure after that layout settles.
    requestAnimationFrame(() => {
      if (!target?.isConnected || store.getState().activeId !== artifact.id) return;
      target.scrollIntoView({
        block: 'center',
        behavior: jump || window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      });
    });
  }, [store]);

  // The visible chat owns the fully restored messages and image gallery.
  // Consume the link only once so closing the canvas stays effective.
  const openedFromLink = useRef(false);
  useLayoutEffect(() => {
    if (openedFromLink.current || location.pathname !== chatPath(chatId)) return;
    openedFromLink.current = true;
    const id = new URLSearchParams(location.search).get('artifact');
    if (!id) return;
    const entry = items.find(({ artifact }) => artifact.id === id);
    if (entry) select(entry.artifact, true);
    else toast.info('This artifact is no longer in the chat.');
  }, [chatId, items, select]);

  if (!items.length) return null;

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <HeaderAction label='Artifacts' variant='outline' className='border-zinc-300 text-zinc-800 data-[state=open]:bg-muted'>
          <ArtifactsIcon />
        </HeaderAction>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' sideOffset={8} collisionPadding={12}
        className='max-h-[min(26rem,var(--radix-dropdown-menu-content-available-height))] w-80 max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain rounded-2xl p-1.5 shadow-lg'>
        <DropdownMenuLabel className='flex justify-between px-3 py-2 text-xs font-medium text-muted-foreground'>
          Artifacts in this chat <span>{items.length}</span>
        </DropdownMenuLabel>
        {items.map(({ artifact, version }) => (
          <DropdownMenuItem key={artifact.id} textValue={artifact.title} onSelect={() => select(artifact)}
            className='cursor-pointer gap-3 rounded-xl px-3 py-2'>
            {artifact.kind === 'image' ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={artifact.content} alt='' className='size-9 shrink-0 rounded-lg border object-cover' />
            ) : (
              <span className='grid size-9 shrink-0 place-items-center rounded-lg border bg-background text-zinc-600'>
                <ArtifactKindIcon kind={artifact.kind} aria-hidden className='size-4' />
              </span>
            )}
            <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
              <span className='truncate font-medium' title={artifact.title}>{artifact.title}</span>
              <span className='truncate text-xs text-muted-foreground'>
                {artifact.language || ARTIFACT_KIND_LABELS[artifact.kind]}
                {version && ` · v${version}`}
                {artifact.status === 'streaming' && ' · Writing…'}
                {artifact.status === 'stopped' && ' · ' + artifactStopLabel(artifact.stopReason)}
              </span>
            </span>
            {activeId === artifact.id && <Check aria-label='Open' />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
