'use client';

import { SPLIT_CANVAS_QUERY, useArtifactSelector, useArtifactStore } from '@/hooks/use-artifacts';
import { useMediaQuery } from 'usehooks-ts';
import {
  ARTIFACT_KIND_LABELS,
  Artifact,
  artifactStopLabel,
  cleanArtifactContent,
} from '@/lib/ai/artifacts';
import { cn } from '@/lib/utils';
import { CodeXml, Eye, Loader2, Maximize2, Minimize2, RefreshCw, X } from 'lucide-react';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ImageActions, ImageView } from './image-artifact';
import ArtifactDownload from './artifact-download';
import HtmlPreview from './html-preview';
import HighlightedCode from './highlighted-code';
import { Button } from '../ui/button';
import ArtifactKindIcon from './artifact-kind-icon';
import Copy from './copy';
import Markdown from './markdown';
import ResizableCanvas from './resizable-canvas';
import Tooltip from './tooltip';

type View = 'preview' | 'code';

/**
 * The same canvas stays mounted across layout changes, preserving iframe state.
 * Content streams in live; HTML artifacts switch to a sandboxed iframe preview
 * as soon as generation completes.
 */
export default function ArtifactCanvas({ expanded, setExpanded, composing, onOpenChange }: {
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  composing: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const store = useArtifactStore();
  const canSplit = useMediaQuery(SPLIT_CANVAS_QUERY);
  const artifact = useArtifactSelector((state) =>
    state.activeId ? state.artifacts[state.activeId] ?? null : null
  );
  const isOpen = artifact !== null;

  useLayoutEffect(() => {
    if (!isOpen) return;
    onOpenChange(true);
    return () => onOpenChange(false);
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (!isOpen) {
      setExpanded(false);
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (expanded && canSplit) setExpanded(false);
      else store.close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, expanded, canSplit, store, setExpanded]);

  if (!artifact) return null;
  return (
    <ResizableCanvas
      fullscreen={expanded || !canSplit}
      showComposer={!canSplit && composing && artifact.kind === 'image'}
    >
      <CanvasPanel
        key={artifact.id}
        artifact={artifact}
        onClose={store.close}
        expanded={expanded}
        onToggle={canSplit ? () => setExpanded(!expanded) : undefined}
      />
    </ResizableCanvas>
  );
}

function CanvasPanel({
  artifact,
  onClose,
  expanded,
  onToggle,
}: {
  artifact: Artifact;
  onClose: () => void;
  expanded: boolean;
  onToggle?: () => void;
}) {
  const isImage = artifact.kind === 'image';
  const sizeLabel = expanded ? 'Exit full screen' : 'Full screen';
  const content = useMemo(
    () => isImage ? '' : cleanArtifactContent(artifact.content),
    [artifact.content, isImage]
  );
  const isStreaming = artifact.status === 'streaming';
  const isHtml = artifact.kind === 'html';

  // HTML artifacts render as code while streaming and automatically switch
  // to the live preview once complete, unless the user picks a view.
  const [selectedView, setSelectedView] = useState<View | null>(null);
  const view: View =
    isHtml && !isStreaming
      ? selectedView ?? (artifact.status === 'complete' ? 'preview' : 'code')
      : 'code';

  const [previewKey, setPreviewKey] = useState(0);

  const label = ARTIFACT_KIND_LABELS[artifact.kind];

  return (
    <>
      <header className='flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 [@container(min-width:540px)]:gap-3 [@container(min-width:540px)]:px-4'>
        <div className='hidden size-8 shrink-0 items-center justify-center rounded-lg border bg-muted text-foreground/70 [@container(min-width:400px)]:flex'>
          <ArtifactKindIcon kind={artifact.kind} className='size-4' />
        </div>

        <div className='min-w-0 flex-1'>
          <h2 className='truncate text-sm font-semibold text-foreground'>
            {artifact.title}
          </h2>
          <p className='flex items-center gap-1.5 truncate text-xs text-muted-foreground'>
            {isStreaming ? (
              <>
                <Loader2 className='size-3 animate-spin' />
                <span className='animate-pulse'>Writing…</span>
              </>
            ) : artifact.status === 'stopped' ? (
              artifactStopLabel(artifact.stopReason)
            ) : (
              `${label}${artifact.language ? ` · ${artifact.language}` : ''}`
            )}
          </p>
        </div>

        <div className='flex shrink-0 items-center [@container(min-width:420px)]:gap-1'>
          {isHtml && (
            <div className='mr-1 flex items-center rounded-lg border bg-muted p-0.5'>
              <ViewToggleButton
                active={view === 'preview'}
                disabled={isStreaming}
                onClick={() => setSelectedView('preview')}
                tooltip={
                  isStreaming
                    ? 'Preview is available when generation completes'
                    : 'Preview'
                }
              >
                <Eye />
                <span className='hidden [@container(min-width:540px)]:inline'>Preview</span>
              </ViewToggleButton>
              <ViewToggleButton
                active={view === 'code'}
                disabled={isStreaming}
                onClick={() => setSelectedView('code')}
                tooltip='Code'
              >
                <CodeXml />
                <span className='hidden [@container(min-width:540px)]:inline'>Code</span>
              </ViewToggleButton>
            </div>
          )}

          {view === 'preview' && (
            <Tooltip content='Reload preview'>
              <Button
                size='icon'
                variant='ghost'
                aria-label='Reload preview'
                className='size-8 text-gray-700'
                onClick={() => setPreviewKey((key) => key + 1)}
              >
                <RefreshCw />
              </Button>
            </Tooltip>
          )}

          {isImage ? <ImageActions id={artifact.id} /> : (
            <>
              {!isStreaming && content && <Copy text={content} className='size-8' />}

              <ArtifactDownload artifact={artifact} content={content} disabled={isStreaming} />
            </>
          )}
          {onToggle && (
            <Tooltip content={sizeLabel}>
              <Button variant='ghost' size='icon' aria-label={sizeLabel}
                className='size-8 text-gray-700' onClick={onToggle}>
                {expanded ? <Minimize2 /> : <Maximize2 />}
              </Button>
            </Tooltip>
          )}

          <Tooltip content='Close'>
            <Button
              size='icon'
              variant='ghost'
              aria-label='Close canvas'
              className='size-8 text-gray-700'
              onClick={onClose}
            >
              <X />
            </Button>
          </Tooltip>
        </div>
      </header>

      <div className='relative min-h-0 flex-1'>
        {isImage ? (
          <ImageView id={artifact.id} />
        ) : isStreaming && content.length === 0 ? (
          <div className='flex h-full items-center justify-center gap-2 text-sm text-muted-foreground'>
            <Loader2 className='size-4 animate-spin' />
            <span className='animate-pulse'>Starting…</span>
          </div>
        ) : view === 'preview' ? (
          <HtmlPreview
            key={previewKey}
            html={content}
            title={artifact.title}
          />
        ) : artifact.kind === 'document' ? (
          <DocumentView content={content} isStreaming={isStreaming} />
        ) : (
          <CodeView
            content={content}
            language={isHtml ? 'html' : artifact.language}
            isStreaming={isStreaming}
          />
        )}
      </div>
    </>
  );
}

function ViewToggleButton({
  active,
  disabled,
  onClick,
  tooltip,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  tooltip: string;
  children: React.ReactNode;
}) {
  return (
    <Tooltip content={tooltip}>
      <button
        type='button'
        aria-label={tooltip}
        onClick={onClick}
        disabled={disabled}
        aria-pressed={active}
        className={cn(
          'flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-3.5',
          { 'bg-background text-foreground shadow-sm': active }
        )}
      >
        {children}
      </button>
    </Tooltip>
  );
}

/**
 * Keeps a scroll container pinned to the bottom while content streams in,
 * unless the user scrolls up to read something.
 */
function useStickToBottom(dependency: unknown, enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const isPinned = useRef(true);

  const onScroll = useCallback(() => {
    const element = ref.current;
    if (!element) return;
    isPinned.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 64;
  }, []);

  useLayoutEffect(() => {
    const element = ref.current;
    if (enabled && isPinned.current && element) {
      element.scrollTop = element.scrollHeight;
    }
  }, [dependency, enabled]);

  return { ref, onScroll };
}

function DocumentView({
  content,
  isStreaming,
}: {
  content: string;
  isStreaming: boolean;
}) {
  const deferredContent = useDeferredValue(content);
  const { ref, onScroll } = useStickToBottom(deferredContent, isStreaming);

  return (
    <div ref={ref} onScroll={onScroll} className='h-full overflow-y-auto'>
      <div className='mx-auto max-w-3xl px-5 py-8 md:px-10'>
        <Markdown streaming={isStreaming}>{deferredContent}</Markdown>
      </div>
    </div>
  );
}

function CodeView({
  content,
  language,
  isStreaming,
}: {
  content: string;
  language: string | null;
  isStreaming: boolean;
}) {
  const { ref, onScroll } = useStickToBottom(content, isStreaming);

  return (
    <div
      ref={ref}
      onScroll={onScroll}
      className='h-full overflow-auto bg-neutral-50 px-4 py-5'
    >
      <HighlightedCode
        code={content}
        language={language ?? undefined}
        streaming={isStreaming}
        numbered
      />
    </div>
  );
}
