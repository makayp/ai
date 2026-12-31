'use client';

import { SPLIT_CANVAS_QUERY, useArtifactSelector, useArtifactStore } from '@/hooks/use-artifacts';
import {
  ARTIFACT_KIND_LABELS, ARTIFACT_KINDS, artifactStopLabel, cleanArtifactContent, isArtifactResult,
  type ArtifactKind, type ArtifactToolArgs,
} from '@/lib/ai/artifacts';
import { cn } from '@/lib/utils';
import type { ToolUIPart } from 'ai';
import { Maximize, Minimize } from 'lucide-react';
import { memo, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../ui/button';
import ArtifactDownload from './artifact-download';
import ArtifactKindIcon from './artifact-kind-icon';
import Copy from './copy';
import HighlightedCode from './highlighted-code';
import HtmlPreview from './html-preview';
import Markdown from './markdown';
import Tooltip from './tooltip';

type ArtifactCardProps = {
  toolInvocation: ToolUIPart;
  isLoading: boolean;
};

// Only the first screen belongs in the card. Stop subscribing to the rest of
// a long stream once the visible prefix is stable.
function excerpt(content: string) {
  return cleanArtifactContent(content.slice(0, 2400)).split('\n', 20).join('\n');
}

const TextPreview = memo(function TextPreview({ id, kind, language, source, streaming }: {
  id: string;
  kind: ArtifactKind;
  language: string | null;
  source: string;
  streaming: boolean;
}) {
  const store = useArtifactStore();
  const live = useArtifactSelector(state =>
    streaming ? excerpt(state.artifacts[id]?.content ?? '') : ''
  );
  const preview = streaming ? live : excerpt(source);
  const frame = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);

  useLayoutEffect(() => {
    const box = frame.current;
    const inner = body.current;
    if (!box || !inner) return;
    const measure = () => {
      const clipped = inner.offsetHeight > box.clientHeight;
      setOverflow(clipped);
      if (clipped && streaming) store.openOnOverflow(id, window.matchMedia(SPLIT_CANVAS_QUERY).matches);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(inner);
    observer.observe(box);
    return () => observer.disconnect();
  }, [id, store, streaming]);

  return (
    <div ref={frame} className='absolute inset-0 overflow-hidden'>
      <div ref={body} className={cn('px-5 pt-5', kind === 'document' ? 'sm:px-7 sm:pt-6' : 'font-mono')}>
        {preview ? (
          kind === 'document' ? (
            <div className='[&_.markdown]:!text-sm [&_.markdown]:leading-relaxed [&_h1]:!mb-3 [&_h1]:!text-xl [&_h2]:!my-3 [&_h2]:!text-base [&_p]:!my-2'>
              <Markdown streaming={streaming}>{preview}</Markdown>
            </div>
          ) : (
            <div className='[overflow-wrap:anywhere] [&_code]:!whitespace-pre-wrap [&_code>span]:!h-auto'>
              <HighlightedCode code={preview} language={kind === 'html' ? 'html' : language ?? undefined} streaming={streaming} />
            </div>
          )
        ) : streaming && (
          <div className='space-y-3 motion-safe:animate-pulse'>
            <div className='h-3 w-2/5 rounded bg-foreground/10' />
            <div className='h-2 w-5/6 rounded bg-foreground/5' />
            <div className='h-2 w-2/3 rounded bg-foreground/5' />
          </div>
        )}
      </div>
      {overflow && (
        <div className={cn('absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t',
          kind === 'document' ? 'from-background' : 'from-neutral-50')} />
      )}
    </div>
  );
});

function ArtifactCard({ toolInvocation, isLoading }: ArtifactCardProps) {
  const store = useArtifactStore();
  const { toolCallId: id } = toolInvocation;
  const args = (toolInvocation.input ?? {}) as Partial<ArtifactToolArgs>;
  const saved = toolInvocation.state === 'output-available' ? toolInvocation.output : undefined;
  const result = isArtifactResult(saved) ? saved : undefined;

  const liveStatus = useArtifactSelector(state => state.artifacts[id]?.status);
  const liveStopReason = useArtifactSelector(state => state.artifacts[id]?.stopReason);
  const stopReason = result?.stopReason ?? liveStopReason;
  const liveKind = useArtifactSelector(state => state.artifacts[id]?.kind);
  const liveTitle = useArtifactSelector(state => state.artifacts[id]?.title);
  const liveLanguage = useArtifactSelector(state => state.artifacts[id]?.language);
  const settled = useArtifactSelector(state => {
    const artifact = state.artifacts[id];
    return artifact?.status !== 'streaming' ? artifact?.content : undefined;
  });
  const active = useArtifactSelector(state => state.activeId === id);

  if (!result && (toolInvocation.state === 'output-available' || toolInvocation.state === 'output-error')) return null;
  const kind = result?.kind ?? liveKind ?? args.kind;
  if (!kind || kind === 'image' || !ARTIFACT_KINDS.includes(kind)) return null;
  const title = result?.title ?? liveTitle ?? args.title ?? 'Untitled';
  const language = result?.language ?? liveLanguage ?? args.language ?? null;
  const status = result ? result.status ?? 'complete' : liveStatus ?? (isLoading ? 'streaming' : 'stopped');
  const streaming = status === 'streaming';
  const content = cleanArtifactContent(result?.content ?? settled ?? '');
  const canOpen = !!liveStatus || !!result;
  const toggleLabel = active ? 'Hide canvas' : 'Open in canvas';
  const open = () => store.open(id, result && { id, title, kind, language, status, stopReason, content });

  return (
    <section id={`artifact-${id}`} className='my-3 scroll-mt-14 w-full max-w-md overflow-hidden rounded-2xl border bg-background shadow-sm'>
      <div className='relative aspect-video min-h-44 overflow-hidden'>
        <div inert className={cn('absolute inset-0', kind === 'document' ? 'bg-background' : 'bg-neutral-50')}>
          {kind === 'html' && status === 'complete' && content ? (
            <HtmlPreview html={content} title={title + ' preview'} thumbnail />
          ) : (
            <TextPreview id={id} kind={kind} language={language} source={content} streaming={streaming} />
          )}
        </div>
        <button
          type='button'
          aria-label={`Open ${title}`}
          disabled={!canOpen}
          onClick={open}
          className='absolute inset-0 size-full cursor-zoom-in rounded-t-2xl transition-colors hover:bg-foreground/[0.025] focus-visible:outline-offset-[-3px] disabled:cursor-default'
        />
      </div>
      <footer className='flex items-center gap-2.5 border-t py-2.5 pl-3.5 pr-2'>
        <ArtifactKindIcon kind={kind} className='size-5 shrink-0 text-muted-foreground' />
        <div className='min-w-0 flex-1'>
          <p className='truncate text-sm font-medium' title={title}>{title}</p>
          <p className='flex items-center gap-1.5 truncate text-xs text-muted-foreground'>
            {streaming ? (
              <><span className='size-1.5 rounded-full bg-blue-500 motion-safe:animate-pulse' />Writing…</>
            ) : status === 'stopped' ? artifactStopLabel(stopReason) : language || ARTIFACT_KIND_LABELS[kind]}
          </p>
        </div>
        <div className='flex shrink-0 items-center touch:[&_button]:size-11'>
          {content && !streaming && (
            <>
              <Copy text={content} description={kind === 'html' ? 'Copy HTML' : 'Copy ' + kind} className='size-8' />
              <ArtifactDownload artifact={{ kind, title, language }} content={content} />
            </>
          )}
          <Tooltip content={toggleLabel}>
            <Button type='button' size='icon' variant='ghost' aria-label={toggleLabel} className='size-8'
              disabled={!canOpen} onClick={active ? store.close : open}>
              {active ? <Minimize /> : <Maximize />}
            </Button>
          </Tooltip>
        </div>
      </footer>
    </section>
  );
}

export default memo(ArtifactCard);
