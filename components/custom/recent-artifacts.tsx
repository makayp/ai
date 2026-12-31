'use client';

import type { ArtifactSummary } from '@/lib/chat-history';
import { loadArtifactPreview } from '@/lib/chat-history';
import { chatPath, useChatHistory } from '@/hooks/use-chat-history';
import { format, isToday, isYesterday } from 'date-fns';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import ArtifactKindIcon from './artifact-kind-icon';
import HighlightedCode from './highlighted-code';
import HtmlPreview from './html-preview';

const labels = { html: 'Website', image: 'Image', code: 'Code', document: 'Document' };

function dateLabel(time: number) {
  return isToday(time) ? 'Today' : isYesterday(time) ? 'Yesterday' : format(time, 'MMM d, yyyy');
}

function Thumbnail({ item }: { item: ArtifactSummary }) {
  const [source, setSource] = useState<string>();
  useEffect(() => {
    let cancelled = false;
    let url: string | undefined;
    loadArtifactPreview(item).then(value => {
      if (cancelled) return;
      if (value instanceof Blob) {
        url = URL.createObjectURL(value);
        setSource(url);
      } else setSource(value ?? '');
    }).catch(() => { if (!cancelled) setSource(''); });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [item]);

  if (!source) return (
    <div className='grid size-full place-items-center bg-muted'>
      <ArtifactKindIcon kind={item.kind} className='size-7 text-zinc-400' />
    </div>
  );
  if (item.kind === 'image') {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={source} alt='' className='size-full object-cover' />;
  }
  if (item.kind === 'html' && item.status === 'complete') {
    return <HtmlPreview html={source} title={item.title} thumbnail='home' />;
  }
  if (item.kind === 'document') {
    return (
      <div className='h-full overflow-hidden bg-stone-100 px-[8%] pt-[5%]'>
        <div className='prose prose-sm min-h-full overflow-hidden rounded-t-sm bg-white p-4 text-[11px] leading-relaxed shadow-sm prose-headings:my-1 prose-headings:text-sm prose-p:my-2'>
          <ReactMarkdown allowedElements={['h1','h2','h3','p','strong','em','ol','ul','li','code']} unwrapDisallowed>
            {source}
          </ReactMarkdown>
        </div>
      </div>
    );
  }
  return (
    <div className='w-[150%] origin-top-left scale-[0.67] p-4'>
      <HighlightedCode streaming={false} code={source} language={item.language ?? item.kind} />
    </div>
  );
}

const RecentCard = memo(function RecentCard({ item }: { item: ArtifactSummary }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current!;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      root: el.parentElement, threshold: 0.01,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const kind = item.language || labels[item.kind];
  return (
    <Link
      ref={ref}
      href={{ pathname: chatPath(item.chatId), query: { artifact: item.id } }}
      scroll={false}
      prefetch={false}
      className='group min-w-0 snap-start overflow-hidden rounded-[17px] border border-[#e2e3e7] bg-background shadow-[0_1px_2px_#20253a06] transition-colors hover:border-[#c6c9cf] hover:bg-zinc-50 focus-visible:outline-offset-[-2px]'
    >
      <div className='relative aspect-[2/1] overflow-hidden border-b border-[#eee] bg-neutral-50 sm:aspect-[1.75]'>
        <div inert aria-hidden className='pointer-events-none absolute inset-0'>
          {visible && <Thumbnail item={item} />}
        </div>
        <span className='absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-white text-zinc-800 opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100'>
          <ArrowUpRight aria-hidden size={16} />
        </span>
      </div>
      <div className='flex items-center gap-2.5 px-3.5 py-3'>
        <ArtifactKindIcon kind={item.kind} aria-hidden className='size-[18px] shrink-0 text-muted-foreground' />
        <div className='min-w-0'>
          <div className='truncate text-sm font-medium tracking-tight' title={item.title}>{item.title}</div>
          <div className='truncate text-xs text-muted-foreground'>
            {kind}{item.version && ' · v' + item.version} · {item.status === 'stopped' ? 'Draft' : dateLabel(item.createdAt)}
          </div>
        </div>
      </div>
    </Link>
  );
});

export default function RecentArtifacts() {
  const { chats } = useChatHistory();
  const items = useMemo(() => chats.flatMap(chat => chat.artifacts ?? [])
    .sort((a, b) => b.createdAt - a.createdAt), [chats]);
  const rail = useRef<HTMLDivElement>(null);
  const [prev, setPrev] = useState(false);
  const [next, setNext] = useState(false);

  useEffect(() => {
    const el = rail.current;
    if (!el) return;
    const measure = () => {
      setPrev(el.scrollLeft > 1);
      setNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('scroll', measure);
    measure();
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, [items.length]);

  function move(direction: number) {
    const el = rail.current;
    if (!el || el.children.length < 2) return;
    const step = el.children[1].getBoundingClientRect().left - el.children[0].getBoundingClientRect().left;
    el.scrollBy({ left: step * direction });
  }

  if (!items.length) return null;
  return (
    <section aria-label='Recent artifacts' className='mt-8 [container-type:inline-size] sm:mt-14'>
      <div className='mb-3 flex min-h-8 items-center justify-between'>
        <h2 className='text-[17px] font-semibold tracking-tight text-foreground'>Recent artifacts</h2>
        {(prev || next) && (
          <div className='flex gap-2 [&_button]:grid [&_button]:size-8 [&_button]:place-items-center [&_button]:rounded-full [&_button]:border [&_button]:border-[#e2e3e8] [&_button:disabled]:opacity-35 [&_button:enabled:hover]:bg-muted touch:[&_button]:size-11'>
            <button type='button' disabled={!prev} aria-label='Previous artifacts' onClick={() => move(-1)}><ChevronLeft size={16} /></button>
            <button type='button' disabled={!next} aria-label='More artifacts' onClick={() => move(1)}><ChevronRight size={16} /></button>
          </div>
        )}
      </div>
      <div
        ref={rail}
        className='grid snap-x snap-mandatory auto-cols-[100%] grid-flow-col gap-3.5 overflow-x-auto pb-1 [scrollbar-width:none] motion-safe:scroll-smooth [&::-webkit-scrollbar]:hidden [@container(min-width:465px)]:auto-cols-[calc((100%-14px)/2)] [@container(min-width:635px)]:auto-cols-[calc((100%-28px)/3)]'
      >
        {items.map(item => <RecentCard key={JSON.stringify([item.chatId, item.id])} item={item} />)}
      </div>
    </section>
  );
}
