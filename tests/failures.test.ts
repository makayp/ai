import assert from 'node:assert/strict';
import test from 'node:test';
import { MockLanguageModelV4, convertArrayToReadableStream } from 'ai/test';
import { createUIMessageStream, createUIMessageStreamResponse, type UIMessage } from 'ai';
import { conversationContext, userZone } from '../lib/ai/context';
import { failure, ProviderBusy, toolFailure } from '../lib/ai/failures';
import { generationOptions, EFFORTS } from '../lib/ai/models';
import { nextReset, parseNotice } from '../lib/ai/notices';
import { lunaCost } from '../lib/usage';
import { ChatTransport } from '../lib/ai/chat-transport';
import { createArtifact } from '../lib/ai/create-artifact';
import { imageTool } from '../lib/ai/paid-tools';

test('clock is fresh, validated and outside the cacheable user text and saved messages', async () => {
  const original: UIMessage[] = [
    { id: 'a', role: 'user', parts: [{type:'text',text:'Earlier question'}] },
    { id: 'b', role: 'assistant', parts: [{type:'text',text:'Earlier reply'}] },
    { id: 'c', role: 'user', parts: [{type:'text',text:'Current question'}] },
  ];
  const zone = userZone('America/Winnipeg');
  assert.equal(userZone('unrecognized'), 'UTC');
  const [first, second] = await Promise.all([0, 60000].map(ms => conversationContext(original, zone, ms)));
  assert.deepEqual(first.slice(0,-1), second.slice(0,-1));
  assert.equal(JSON.stringify(first).split('Current local time').length, 2);
  const last = first[2].content;
  const next = second[2].content;
  assert.ok(Array.isArray(last) && Array.isArray(next));
  assert.deepEqual(last[0],next[0]);
  assert.match(JSON.stringify(last[0]), /promptCacheBreakpoint/);
  assert.match(JSON.stringify(last[1]), /Winnipeg/);
  assert.notDeepEqual(last[1],next[1]);
  assert.doesNotMatch(JSON.stringify(original), /Current local time|promptCache/);
  for (const effort of EFFORTS) for (const artifact of [true,false]) {
    assert.equal(generationOptions(effort,artifact).providerOptions.openai.store,false);
  }
  assert.equal(lunaCost(1000,0,500,400),65);
});

test('UTC resets handle leap days and year rollover, provider times require evidence', () => {
  assert.equal(nextReset('daily',new Date('2028-02-28T23:59Z')),Date.parse('2028-02-29T00:00Z'));
  assert.equal(nextReset('monthly',new Date('2026-12-02T12:00Z')),Date.parse('2027-01-01T00:00Z'));
  assert.ok(toolFailure('Web search','daily','America/Winnipeg').retryAfterLocal);
  assert.equal(toolFailure('Image generation','generation_failed').resetAt,undefined);
  assert.equal(failure(new ProviderBusy('oops')).resetAt,undefined);
  const future = new Date(Date.now()+60000).toUTCString();
  assert.deepEqual(failure(new ProviderBusy(future)),{code:'busy',resetAt:Date.parse(future)});
  assert.equal(parseNotice(new Error('private provider data')).code,'failed');
  assert.equal(parseNotice(new Error('Failed to fetch')).code,'offline');
  assert.equal(parseNotice(new Error('Failed to fetch'),true).code,'interrupted');
});

test('image quota service errors settle as safe tool outputs', async () => {
  const tool = imageTool({write: () => assert.fail(), merge() {}, onError: undefined},
    async () => { throw new Error('private detail'); });
  const result = await tool.execute!({prompt:'test'},{toolCallId:'1',messages:[],context:{}});
  assert.match(JSON.stringify(result), /"available":false/);
  assert.doesNotMatch(JSON.stringify(result), /private detail/);
});

test('a failed canvas keeps its partial content and reports the provider delay', async () => {
  const model = new MockLanguageModelV4({doStream:{stream:convertArrayToReadableStream([
    {type:'text-start',id:'1'}, {type:'text-delta',id:'1',delta:'First line\n'},
    {type:'error',error:new ProviderBusy('120')},
  ])}});
  const events: unknown[] = [];
  const canvas = createArtifact({dataStream:{write: e => events.push(e), merge() {}, onError:undefined},
    model, history:[{role:'user',content:'Draft notes'}], effort:'none'});
  const result = await canvas.execute!({title:'Notes',kind:'document',language:null,instructions:'Draft notes'},
    {toolCallId:'1',messages:[],context:{}});
  assert.ok('content' in result && result.content.startsWith('First line'));
  assert.match(JSON.stringify(result), /retryAfterLocal/);
  assert.match(JSON.stringify(events.at(-1)), /artifact-stop/);
  assert.equal(model.doStreamCalls.length,1);
});

test('truncated streams fail after preserving the text already delivered', async () => {
  const transport = new ChatTransport({fetch: async () => createUIMessageStreamResponse({
    stream: createUIMessageStream({ execute({writer}) {
      writer.write({type:'start'});
      writer.write({type:'text-start',id:'1'});
      writer.write({type:'text-delta',id:'1',delta:'Partial'});
    }}),
  })});
  const stream = await transport.sendMessages({trigger:'submit-message', messages:[], chatId:'1',
    messageId:undefined,abortSignal:undefined});
  const reader = stream.getReader();
  await reader.read();
  await reader.read();
  assert.equal((await reader.read()).value?.type,'text-delta');
  await assert.rejects(reader.read(), /failed/);
});

test('a provider cutoff preserves the draft and its cause without retrying', async () => {
  for (const reason of ['length', 'interrupted', 'content-filter'] as const) {
    const model = new MockLanguageModelV4({ doStream: { stream: convertArrayToReadableStream([
      { type: 'text-start', id: '1' },
      { type: 'text-delta', id: '1', delta: '<path d="M' },
      { type: 'text-end', id: '1' },
      { type: 'finish', finishReason: { unified: reason, raw: reason }, usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 8, text: 5, reasoning: 3 },
      } },
    ]) } });
    const events: unknown[] = [];
    const canvas = createArtifact({
      dataStream: { write: e => events.push(e), merge() {}, onError: undefined },
      model, history: [], effort: 'high',
    });
    const result = await canvas.execute!(
      { title: 'Shop', kind: 'html', language: null, instructions: 'Create a shop' },
      { toolCallId: '1', messages: [], context: {} }
    );
    assert.ok('content' in result && result.content === '<path d="M');
    assert.equal(result.stopReason, reason);
    assert.equal(result.status, 'stopped');
    if (reason === 'length') assert.match(result.message, /Output limit reached/);
    assert.deepEqual(events.at(-1), {
      type: 'data-artifact', transient: true, data: { type: 'artifact-stop', id: '1', stopReason: reason },
    });
    assert.equal(model.doStreamCalls.length, 1);
  }
});
