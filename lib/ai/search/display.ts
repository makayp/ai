export type SearchSource = { title: string; url: string };

// Keep provider snippets, generated summaries and tool arguments out of saved chats.
// Distinguish a successful search with no hits from an unavailable search.
export function searchSources(output: unknown): SearchSource[] | undefined {
  if (!output || typeof output !== 'object' || !('available' in output) || output.available !== true ||
    !('sources' in output) || !Array.isArray(output.sources)) return;

  const unique = new Map<string, SearchSource>();
  for (const source of output.sources) {
    if (typeof source?.url !== 'string' || !URL.canParse(source.url)) continue;
    const url = new URL(source.url);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) continue;
    const title = typeof source.title === 'string' ? source.title.trim().slice(0, 250) : '';
    if (!unique.has(url.href)) unique.set(url.href, { title: title || url.hostname, url: url.href });
  }
  return [...unique.values()];
}

export function searchLabel(state: string, loading: boolean, sources?: SearchSource[]) {
  if (state === 'input-streaming' || state === 'input-available') {
    return loading ? 'Searching the web…' : 'Search interrupted';
  }
  if (!sources) return 'Web search unavailable';
  if (!sources.length) return 'No sources found';
  return `Searched ${sources.length} source${sources.length === 1 ? '' : 's'}`;
}
