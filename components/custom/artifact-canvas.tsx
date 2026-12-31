'use client';

import { useArtifactSelector, useArtifactStore } from '@/hooks/use-artifacts';
import { useIsMobile } from '@/hooks/use-mobile';
import {
  ARTIFACT_KIND_LABELS,
  Artifact,
  cleanArtifactContent,
  getArtifactFilename,
} from '@/lib/ai/artifacts';
import { cn } from '@/lib/utils';
import { AnimatePresence, motion } from 'framer-motion';
import { CodeXml, Download, Eye, Loader2, RefreshCw, X } from 'lucide-react';
import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneLight } from 'react-syntax-highlighter/dist/cjs/styles/prism';
import { Button } from '../ui/button';
import ArtifactKindIcon from './artifact-kind-icon';
import Copy from './copy';
import Markdown from './markdown';
import Tooltip from './tooltip';

type View = 'preview' | 'code';

/**
 * Side canvas (full-screen sheet on mobile) that displays the active artifact.
 * Content streams in live; HTML artifacts switch to a sandboxed iframe preview
 * as soon as generation completes.
 */
export default function ArtifactCanvas() {
  const store = useArtifactStore();
  const isMobile = useIsMobile();
  const artifact = useArtifactSelector((state) =>
    state.activeId ? state.artifacts[state.activeId] ?? null : null
  );
  const isOpen = artifact !== null;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') store.close();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isOpen, store]);

  return (
    <AnimatePresence initial={false}>
      {artifact &&
        (isMobile ? (
          <motion.aside
            key='artifact-canvas-mobile'
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            className='fixed inset-0 z-50 flex flex-col bg-background'
          >
            <CanvasPanel
              key={artifact.id}
              artifact={artifact}
              onClose={store.close}
            />
          </motion.aside>
        ) : (
          <motion.aside
            key='artifact-canvas'
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: '55%', opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 32 }}
            className='h-full shrink-0 overflow-hidden border-l bg-background'
          >
            <div className='flex h-full min-w-[360px] flex-col'>
              <CanvasPanel
                key={artifact.id}
                artifact={artifact}
                onClose={store.close}
              />
            </div>
          </motion.aside>
        ))}
    </AnimatePresence>
  );
}

function CanvasPanel({
  artifact,
  onClose,
}: {
  artifact: Artifact;
  onClose: () => void;
}) {
  const content = useMemo(
    () => cleanArtifactContent(artifact.content),
    [artifact.content]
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

  const handleDownload = useCallback(() => {
    const type =
      artifact.kind === 'html'
        ? 'text/html'
        : artifact.kind === 'document'
        ? 'text/markdown'
        : 'text/plain';
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = getArtifactFilename(artifact);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }, [artifact, content]);

  const label = ARTIFACT_KIND_LABELS[artifact.kind];

  return (
    <>
      <header className='flex h-14 shrink-0 items-center gap-3 border-b px-3 md:px-4'>
        <div className='flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted text-foreground/70'>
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
              'Generation stopped'
            ) : (
              `${label}${artifact.language ? ` · ${artifact.language}` : ''}`
            )}
          </p>
        </div>

        <div className='flex shrink-0 items-center gap-1'>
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
                <span className='hidden sm:inline'>Preview</span>
              </ViewToggleButton>
              <ViewToggleButton
                active={view === 'code'}
                disabled={isStreaming}
                onClick={() => setSelectedView('code')}
                tooltip='Code'
              >
                <CodeXml />
                <span className='hidden sm:inline'>Code</span>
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

          {!isStreaming && content && <Copy text={content} className='size-8' />}

          <Tooltip content='Download'>
            <Button
              size='icon'
              variant='ghost'
              aria-label='Download'
              className='size-8 text-gray-700'
              onClick={handleDownload}
              disabled={isStreaming}
            >
              <Download />
            </Button>
          </Tooltip>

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
        {isStreaming && content.length === 0 ? (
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

  useEffect(() => {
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
        <Markdown>{deferredContent}</Markdown>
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
  // Highlighting large files on every chunk is expensive; deferring lets React
  // skip intermediate renders and keeps the UI responsive while streaming.
  const deferredContent = useDeferredValue(content);
  const { ref, onScroll } = useStickToBottom(deferredContent, isStreaming);

  return (
    <div
      ref={ref}
      onScroll={onScroll}
      className='h-full overflow-auto bg-neutral-50'
    >
      <HighlightedCode code={deferredContent} language={language} />
    </div>
  );
}

const HighlightedCode = memo(function HighlightedCode({
  code,
  language,
}: {
  code: string;
  language: string | null;
}) {
  return (
    <SyntaxHighlighter
      language={language ?? undefined}
      style={oneLight}
      PreTag='div'
      showLineNumbers
      customStyle={{
        margin: 0,
        padding: '1.25rem 1rem',
        background: 'transparent',
        fontSize: '0.8125rem',
        lineHeight: '1.5rem',
        minHeight: '100%',
        overflow: 'visible',
      }}
      lineNumberStyle={{ minWidth: '2.5em', color: '#a1a1aa' }}
    >
      {code}
    </SyntaxHighlighter>
  );
});

/**
 * Sandboxed without `allow-same-origin`, so the generated page cannot reach
 * the host app (DOM, cookies, storage) while scripts still run normally.
 */
const IFRAME_SANDBOX =
  'allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads';

/**
 * Storage APIs throw in an opaque-origin sandbox. Generated games commonly
 * save high scores to localStorage, so provide an in-memory fallback.
 */
const STORAGE_SHIM = `<script>(function(){function m(){var d={};return{getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},setItem:function(k,v){d[String(k)]=String(v)},removeItem:function(k){delete d[String(k)]},clear:function(){d={}},key:function(i){var k=Object.keys(d);return i<k.length?k[i]:null},get length(){return Object.keys(d).length}}}['localStorage','sessionStorage'].forEach(function(n){try{var s=window[n];s.setItem('__t','1');s.removeItem('__t')}catch(e){try{Object.defineProperty(window,n,{value:m(),configurable:true})}catch(_){}}})})();</script>`;

function withSandboxShims(html: string) {
  // Insert as early as possible without breaking the doctype (quirks mode).
  const anchor =
    /<head(\s[^>]*)?>/i.exec(html) ??
    /<html(\s[^>]*)?>/i.exec(html) ??
    /<!doctype[^>]*>/i.exec(html);

  if (!anchor) return STORAGE_SHIM + html;
  const index = anchor.index + anchor[0].length;
  return html.slice(0, index) + STORAGE_SHIM + html.slice(index);
}

function HtmlPreview({ html, title }: { html: string; title: string }) {
  const srcDoc = useMemo(() => withSandboxShims(html), [html]);

  return (
    <iframe
      title={title}
      srcDoc={srcDoc}
      sandbox={IFRAME_SANDBOX}
      allow='fullscreen; clipboard-write; autoplay'
      className='size-full border-0 bg-white'
    />
  );
}
