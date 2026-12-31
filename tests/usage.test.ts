import { searchTool } from '../lib/ai/search';
import assert from 'node:assert/strict';
import test from 'node:test';
import { MockLanguageModelV4, convertArrayToReadableStream } from 'ai/test';
import { streamText, wrapLanguageModel } from 'ai';
import { imageTool, requestsImage } from '../lib/ai/paid-tools';
import { meterLuna } from '../lib/usage';

test('only explicit image requests can expose the image tool', () => {
  for (const text of ['Please draw a sunset', 'Create a logo for my business', 'Can you generate an image of a train?']) {
    assert.equal(requestsImage(text), true);
  }
  for (const text of ['Do not create an image', 'Write an image prompt', 'Create a website with an image', 'Explain how to draw a bird', 'What is a logo?']) {
    assert.equal(requestsImage(text), false);
  }
});

test('tool limits return feedback to Luna before any provider call', async () => {
  const opts = { toolCallId: 'id', messages: [], context: {} };
  const images = imageTool({write: () => assert.fail(), merge: () => {}, onError: undefined}, async () => 'daily');
  const result = await images.execute!({ prompt: 'a cloud' }, opts);
  assert.match(JSON.stringify(result), /Image generation is currently unavailable/);
  const search = searchTool(async () => 'monthly', { reserveMicros: 0, search: async () => assert.fail() });
  assert.match(JSON.stringify(await search.execute!({ query: 'news' }, opts)), /Web search is currently unavailable/);
});

test('a Luna call reserves before streaming and settles reported token costs', async () => {
  const costs: number[] = [];
  const model = wrapLanguageModel({
    model: new MockLanguageModelV4({doStream: { stream: convertArrayToReadableStream([
      {type: 'text-start', id: '1'}, {type: 'text-delta', id: '1', delta: 'OK'}, {type: 'text-end', id: '1'},
      {type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage: {
        inputTokens: {total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0},
        outputTokens: {total: 20, text: 20, reasoning: 0},
      }},
    ]) }}),
    middleware: meterLuna(async amount => {
      costs.push(amount);
      return async used => { costs.push(used); };
    }),
  });
  const result = streamText({ model, prompt: 'test', maxOutputTokens: 2000 });
  assert.equal(await result.text, 'OK');
  assert.deepEqual(costs, [264000, 20]);
});
