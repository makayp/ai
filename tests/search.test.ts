import { searchLabel, searchSources } from '../lib/ai/search/display';
import { assistantDisplayParts, withoutSummaries } from '../lib/ai/progress';
import test from 'node:test';
import assert from 'node:assert/strict';
import { searchProvider } from '../lib/ai/search/providers';
import { snapshotMessages } from '../lib/chat-history';
import { searchTool } from '../lib/ai/search';

const opts = { toolCallId: 'search', messages: [], context: {} };
const query = { query: 'Winnipeg weather' };
const allow = async () => async () => {};

test('Tavily uses Basic with bounded evidence and no generated answer', async t => {
  delete process.env.SEARCH_PROVIDER;
  process.env.TAVILY_API_KEY = 'test-only';
  const mock = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.tavily.com/search');
    assert.equal(new Headers(init.headers).get('Authorization'), 'Bearer test-only');
    assert.deepEqual(JSON.parse(String(init.body)), {
      ...query, search_depth: 'basic', auto_parameters: false, max_results: 5,
      include_answer: false, include_raw_content: false, include_images: false,
    });
    return Response.json({ results: [
      { title: 'Weather', url: 'https://example.org', content: 'Cloudy', raw_content: 'discard' },
      { title: 'Invalid', url: 'data:text/plain,invalid', content: 'discard' },
    ] });
  });
  const tool = searchTool(async (cost, resource) => {
    assert.equal(cost, 0);
    assert.equal(resource, 'search');
    return allow();
  });
  assert.deepEqual(await tool.execute!(query, opts), {
    available: true, sources: [{ title: 'Weather', url: 'https://example.org', content: 'Cloudy' }],
  });
  assert.equal(mock.mock.callCount(), 1);
});

test('unconfigured and failed searches never fall back to a paid provider', async t => {
  process.env.SEARCH_PROVIDER = 'tavily';
  delete process.env.TAVILY_API_KEY;
  assert.equal(searchProvider(), undefined);
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response('private error', { status: 429, headers: { 'retry-after': '90' } }));
  const unavailable = await searchTool(allow).execute!(query, opts);
  assert.equal(mock.mock.callCount(), 0);
  assert.match(JSON.stringify(unavailable), /unavailable/);
  process.env.TAVILY_API_KEY = 'test-only';
  const tool = searchTool(allow);
  const failed = await tool.execute!(query, opts);
  assert.match(JSON.stringify(failed), /busy/);
  assert.match(JSON.stringify(failed), /retryAfterLocal/);
  assert.doesNotMatch(JSON.stringify(failed), /private error/);
  await tool.execute!(query, opts);
  assert.equal(mock.mock.callCount(), 1);
  process.env.SEARCH_PROVIDER = 'brave';
  process.env.BRAVE_SEARCH_API_KEY = 'test-only';
  assert.equal(searchProvider()?.reserveMicros, 5000);
  process.env.SEARCH_PROVIDER = 'openai';
  assert.equal(searchProvider()?.reserveMicros, 274000);
  process.env.SEARCH_PROVIDER = 'typo';
  assert.equal(searchProvider(), undefined);
});

test('saved conversations keep the answer and citations without provider snippets', () => {
  const answer = { type: 'text' as const, text: 'See [source](https://example.org).' };
  const [message] = snapshotMessages([{ id: 'a', role: 'assistant', parts: [
    { type: 'tool-searchWeb', toolCallId: 'search', input: query, state: 'output-available', output: { sources: ['raw'] } },
    answer,
  ] }]);
  assert.deepEqual(message.parts, [answer]);
});

test('search status follows the tool lifecycle, including cancellation and empty results', () => {
  assert.equal(searchLabel('input-streaming', true), 'Searching the web…');
  assert.equal(searchLabel('input-available', true), 'Searching the web…');
  assert.equal(searchLabel('input-available', false), 'Search interrupted');
  assert.equal(searchLabel('output-error', true), 'Web search unavailable');
  assert.equal(searchLabel('output-available', true, searchSources({ available: false })), 'Web search unavailable');
  assert.equal(searchLabel('output-available', false, []), 'No sources found');
});

test('search links retain their place in saved chats without sending search data on later turns', () => {
  const before = { type: 'reasoning' as const, text: 'Checking sources.' };
  const after = { type: 'reasoning' as const, text: 'Comparing.' };
  const answer = { type: 'text' as const, text: 'Here is the answer.' };
  const sources = [
    { title: 'Weather', url: 'https://example.org', content: 'Discard this' },
    { title: 'Duplicate', url: 'https://example.org/' },
    { title: '  ', url: 'https://example.com/news' },
    { title: 'Bad URL', url: 'not a URL' },
    { title: 'Unsafe', url: 'javascript:alert(1)' },
    { title: 'Invalid', url: 'https://user@example.org' },
  ];
  const output = { available: true, sources, summary: 'Discard this' };
  const [message] = snapshotMessages([{ id: 'a', role: 'assistant', parts: [
    before, { type: 'tool-searchWeb', toolCallId: 's', input: query, state: 'output-available', output },
    after, answer,
  ] }]);
  const display = assistantDisplayParts(message.parts);
  assert.deepEqual(display.map(p => p.type), ['reasoning', 'tool-searchWeb', 'reasoning', 'text']);
  const part = display[1];
  assert.ok(part.type === 'tool-searchWeb' && part.state === 'output-available');
  assert.deepEqual(part.input, {});
  const links = searchSources(part.output);
  assert.deepEqual(links, [
    { title: 'Weather', url: 'https://example.org/' },
    { title: 'example.com', url: 'https://example.com/news' },
  ]);
  assert.equal(searchLabel(part.state, true, links), 'Searched 2 sources');
  assert.equal(searchLabel(part.state, true, links.slice(0, 1)), 'Searched 1 source');
  assert.doesNotMatch(JSON.stringify(message), /Discard this|Winnipeg/);
  assert.deepEqual(withoutSummaries([message])[0].parts, [answer]);
  assert.deepEqual(snapshotMessages([message]), [message]);
});
