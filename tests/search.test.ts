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
