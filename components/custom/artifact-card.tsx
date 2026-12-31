'use client';

import { useArtifactSelector, useArtifactStore } from '@/hooks/use-artifacts';
import {
  ARTIFACT_KIND_LABELS,
  ARTIFACT_KINDS,
  ArtifactStatus,
  ArtifactToolArgs,
  isArtifactResult,
} from '@/lib/ai/artifacts';
import { cn } from '@/lib/utils';
import type { ToolUIPart } from 'ai';
import { ChevronRight, Loader2 } from 'lucide-react';
import { memo } from 'react';
import ArtifactKindIcon from './artifact-kind-icon';

type ArtifactCardProps = {
  toolInvocation: ToolUIPart;
  /** Whether the message containing this card is still streaming. */
  isLoading: boolean;
};

/**
 * Compact card rendered in the chat for every `createArtifact` tool call.
 * Shows live generation status and (re)opens the artifact in the canvas.
 */
function ArtifactCard({ toolInvocation, isLoading }: ArtifactCardProps) {
  const store = useArtifactStore();
  const { toolCallId } = toolInvocation;
  const args = (toolInvocation.input ?? {}) as Partial<ArtifactToolArgs>;
  const saved =
    toolInvocation.state === 'output-available'
      ? toolInvocation.output
      : undefined;
  const result = isArtifactResult(saved) ? saved : undefined;

  // Only the canvas needs to subscribe to changes in the generated body.
  const liveStatus = useArtifactSelector(state => state.artifacts[toolCallId]?.status);
  const liveKind = useArtifactSelector(state => state.artifacts[toolCallId]?.kind);
  const liveTitle = useArtifactSelector(state => state.artifacts[toolCallId]?.title);
  const liveLanguage = useArtifactSelector(state => state.artifacts[toolCallId]?.language);
  const isActive = useArtifactSelector(
    (state) => state.activeId === toolCallId
  );

  if (!result && (toolInvocation.state === 'output-available' || toolInvocation.state === 'output-error')) return null;

  // Streaming tool inputs can contain partial enum values such as "doc".
  const kind = result?.kind ?? liveKind ?? args.kind;
  if (!kind || kind === 'image' || !ARTIFACT_KINDS.includes(kind)) return null;

  const title = result?.title ?? liveTitle ?? args.title ?? 'Untitled';
  const language = result?.language ?? liveLanguage ?? null;

  let status: ArtifactStatus;
  if (result) status = result.status ?? 'complete';
  else if (liveStatus) status = liveStatus;
  else status = isLoading ? 'streaming' : 'stopped';

  const canOpen = !!liveStatus || !!result;
  const label = ARTIFACT_KIND_LABELS[kind];

  const subtitle =
    status === 'streaming'
      ? `Writing ${label.toLowerCase()}…`
      : status === 'stopped'
      ? 'Generation stopped'
      : `${label}${language ? ` · ${language}` : ''} · ${
          isActive ? 'Open in canvas' : 'Click to open'
        }`;

  const handleOpen = () => {
    if (isActive) return;
    store.open(
      toolCallId,
      result && {
        id: toolCallId,
        title: result.title,
        kind: result.kind,
        language: result.language,
        content: result.content,
        status: result.status ?? 'complete',
      }
    );
  };

  return (
    <button
      type='button'
      onClick={handleOpen}
      disabled={!canOpen}
      aria-label={`Open ${title}`}
      className={cn(
        'group/artifact not-prose my-3 flex w-full max-w-md items-center gap-3 rounded-xl border bg-background p-3 text-left shadow-sm transition-colors hover:bg-muted/60 disabled:cursor-default disabled:hover:bg-background',
        { 'border-foreground/20 bg-muted/40': isActive }
      )}
    >
      <div className='flex size-10 shrink-0 items-center justify-center rounded-lg border bg-muted text-foreground/70'>
        {status === 'streaming' ? (
          <Loader2 className='size-4 animate-spin' />
        ) : (
          <ArtifactKindIcon kind={kind} className='size-4' />
        )}
      </div>

      <div className='min-w-0 flex-1'>
        <p className='truncate text-sm font-medium text-foreground'>{title}</p>
        <p
          className={cn('truncate text-xs text-muted-foreground', {
            'animate-pulse': status === 'streaming',
          })}
        >
          {subtitle}
        </p>
      </div>

      {canOpen && (
        <ChevronRight className='size-4 shrink-0 text-muted-foreground transition-transform group-hover/artifact:translate-x-0.5' />
      )}
    </button>
  );
}

export default memo(ArtifactCard);
