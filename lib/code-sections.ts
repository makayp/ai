// Keep completed sections stable as the stream grows. The final render uses
// the entire file so Prism can resolve multiline tokens across boundaries.
const LINES_PER_SECTION = 12;

export function codeSections(code: string, language?: string) {
  const sections: { code: string; language?: string; start: number }[] = [];
  const lines = code.split('\n');
  const html = language === 'html' || language === 'markup';
  let syntax = language;
  let start = 0;
  function flush(end: number) {
    if (end <= start) return;
    sections.push({ code: lines.slice(start, end).join('\n'), language: syntax, start: start + 1 });
    start = end;
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (html && syntax !== language && /^\s*<\/(style|script)\s*>/i.test(line)) {
      flush(i);
      syntax = language;
    }
    if (html && syntax === language && /<(style|script)\b/i.test(line)) {
      const tag = /<(style|script)\b[^>]*>\s*$/i.exec(line);
      if (tag) {
        flush(i + 1);
        syntax = tag[1].toLowerCase() === 'style' ? 'css' : 'javascript';
      }
    }
    if (i + 1 - start >= LINES_PER_SECTION) flush(i + 1);
  }
  flush(lines.length);
  return sections;
}
