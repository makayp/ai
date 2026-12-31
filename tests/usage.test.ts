import { searchTool } from '../lib/ai/search';
import assert from 'node:assert/strict';
import test from 'node:test';
import { MockLanguageModelV4, convertArrayToReadableStream } from 'ai/test';
import { streamText, wrapLanguageModel } from 'ai';
import type { UIMessage } from 'ai';
import { continuesImageRequest, imageTool, requestsImage } from '../lib/ai/paid-tools';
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

test('short image confirmations need immediate context and never rely on an unrelated old image', () => {
  const turn = (role: 'user' | 'assistant', text: string): UIMessage =>
    ({ id: role, role, parts: [{ type: 'text', text }] });
  const question = turn('user', 'Great, how about an SVJ?');
  const suggestion = turn('assistant', 'I can’t generate the SVJ image here right now. Please try the **Create image** button.');
  const confirm = turn('user', 'create it');
  const offer = turn('assistant', 'Should I create an image of the SVJ?');
  assert.equal(requestsImage('Great, how about an SVJ?'), false);
  assert.equal(continuesImageRequest([question, suggestion, confirm]), true);
  assert.equal(continuesImageRequest([question, offer, turn('user', 'Yes, please!')]), true);
  assert.equal(continuesImageRequest([question, offer, turn('user', 'No, just explain it')]), false);
  assert.equal(continuesImageRequest([confirm]), false);
  assert.equal(continuesImageRequest([question, offer, turn('user', 'A website instead'), turn('assistant', 'Should I create a website?'), confirm]), false);
  assert.equal(continuesImageRequest([question, turn('assistant', 'Should I create an image prompt?'), confirm]), false);
});

test('a subject change immediately after a generated image continues the image request', () => {
  const generated: UIMessage = {
    id:'sto',role:'assistant',parts:[{type:'data-imageRef',id:'img1',data:''}],
  };
  const follows = (text:string, previous = generated) => continuesImageRequest([
    {id:'start', role:'user', parts:[{type:'text',text:'Create an image of an STO'}]},
    previous, {id:'next',role:'user',parts:[{type:'text',text}]},
  ]);
  for (const prompt of ['Great, how about an SVJ?', 'What about an F40?', 'Now a red Ferrari', 'Create another one']) {
    assert.equal(follows(prompt), true, prompt);
  }
  for (const prompt of ['How fast is the SVJ?', 'How about the price?', 'Describe it', 'Do not make another one']) {
    assert.equal(follows(prompt), false, prompt);
  }
  const textOnly: UIMessage = {id:'other',role:'assistant',parts:[{type:'text',text:'It is a sports car.'}]};
  assert.equal(follows('How about an SVJ?', textOnly), false);
});
