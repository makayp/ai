import { codeSections } from '@/lib/code-sections';
import { memo, useEffect, useRef, useState } from 'react';
import {
  createElement as renderToken,
  Prism as SyntaxHighlighter,
  type SyntaxHighlighterProps,
} from 'react-syntax-highlighter';
import { oneLight } from 'react-syntax-highlighter/dist/cjs/styles/prism';

type CodeProps = {
  code: string;
  language?: string;
  numbered?: boolean;
};

type RenderRows = NonNullable<SyntaxHighlighterProps['renderer']>;
const PAGE_SIZE = 24;

// Keep all source text in the DOM for selection and browser search. Only
// materialize the much larger tree of styled tokens for visible pages.
function CodePage({ rows, stylesheet, useInlineStyles, text, start }: Parameters<RenderRows>[0] & {
  text: string;
  start?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);

  return (
    <span ref={ref} className='block leading-6' style={{ height: `${rows.length * 1.5}rem` }}>
      {visible ? rows.map((node, key) => renderToken({ node, key, stylesheet, useInlineStyles })) : (
        <>
          {start !== undefined && (
            <span aria-hidden className='inline-block min-w-[2.5em] select-none pr-[1em] text-right align-top text-zinc-400'>
              {rows.map((_, i) => start + i).join('\n')}
            </span>
          )}
          <span className='inline-block align-top'>{text}</span>
        </>
      )}
    </span>
  );
}

function pageRenderer(lines: string[], firstNumber?: number): RenderRows {
  return ({ rows, stylesheet, useInlineStyles }) => {
    const pages = [];
    for (let i = 0; i < rows.length; i += PAGE_SIZE) {
      pages.push(
        <CodePage
          key={i}
          rows={rows.slice(i, i + PAGE_SIZE)}
          text={lines.slice(i, i + PAGE_SIZE).join('\n')}
          start={firstNumber === undefined ? undefined : firstNumber + i}
          stylesheet={stylesheet}
          useInlineStyles={useInlineStyles}
        />
      );
    }
    return pages;
  };
}

const CodeSection = memo(function CodeSection({
  code, language, numbered, start, streaming,
}: CodeProps & { start: number; streaming?: boolean }) {
  const lines = code.split('\n');
  const paged = streaming || lines.length > 4 * PAGE_SIZE;
  return (
    <SyntaxHighlighter
      language={language}
      style={oneLight}
      PreTag='div'
      showLineNumbers={numbered}
      wrapLines={paged}
      renderer={paged ? pageRenderer(lines, numbered ? start : undefined) : undefined}
      startingLineNumber={start}
      lineNumberStyle={{ minWidth: '2.5em', color: '#a1a1aa' }}
      customStyle={{
        margin: 0,
        padding: 0,
        background: 'transparent',
        lineHeight: '1.5rem',
        overflow: 'visible',
      }}
    >
      {code}
    </SyntaxHighlighter>
  );
});

export default function HighlightedCode({
  code, language, numbered, streaming,
}: CodeProps & { streaming: boolean }) {
  if (!streaming) {
    return <CodeSection code={code} language={language} numbered={numbered} start={1} />;
  }
  return codeSections(code, language).map(section => (
    <CodeSection key={section.start} {...section} numbered={numbered} streaming />
  ));
}
