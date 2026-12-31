import assert from 'node:assert/strict';
import test from 'node:test';
import 'fake-indexeddb/auto';
import { type UIMessage, type UIMessageStreamWriter } from 'ai';
import { loadChat, saveChat, snapshotMessages } from '../lib/chat-history';
import { conversationContext } from '../lib/ai/context';
import { messageText } from '../lib/ai/messages';
import { reportProgress, reasoningSummary, withoutSummaries } from '../lib/ai/progress';
import { generationOptions } from '../lib/ai/models';

function recorder() {
  const parts: unknown[] = [];
  const writer: UIMessageStreamWriter = {
    write: part => parts.push(part),
    merge: () => {},
    onError: undefined,
  };
  return { parts, writer };
}

test('only summary text is retained and typing is announced once per text phase', () => {
  const {parts, writer} = recorder();
  const onChunk = reportProgress(writer, 'high');
  for (const chunk of [
    { type: 'reasoning-delta', id: 'a', text: 'Checking' },
    { type: 'reasoning-delta', id: 'a', text: ' dates' },
    { type: 'reasoning-delta', id: 'b', text: 'Comparing results' },
    { type: 'text-delta', text: 'First' },
    { type: 'text-delta', text: ' second' },
  ]) onChunk({ chunk });
  assert.deepEqual(parts, [
    {type:'data-summary', data:'\n\nChecking'},
    {type:'data-summary', data:' dates'},
    {type:'data-summary', data:'\n\nComparing results'},
    {type:'data-typing', data:true, transient:true},
  ]);
  assert.equal(generationOptions('high').providerOptions.openai.reasoningSummary, 'auto');
});

test('Instant skips reasoning summaries and waits for actual text before emitting a typing event', () => {
  const {parts, writer} = recorder();
  const onChunk = reportProgress(writer, 'none');
  onChunk({chunk:{type:'reasoning-delta', text:'ignored'}});
  onChunk({chunk:{type:'text-delta', text:''}});
  assert.deepEqual(parts, []);
  onChunk({chunk:{type:'text-delta', text:'Response'}});
  assert.deepEqual(parts, [{type:'data-typing', data:true, transient:true}]);
  assert.equal(generationOptions('none').providerOptions.openai.reasoningSummary, undefined);
});

test('a summary survives reload without appearing in the answer, model context or follow-up request', async () => {
  const question: UIMessage = {
    id: 'q', role: 'user', parts: [{ type: 'text', text: 'Original question' }],
  };
  const answer: UIMessage = {
    id: 'a', role: 'assistant', parts: [
      { type: 'data-summary', data: 'Checking' },
      { type: 'data-summary', data: ' dates' },
      { type: 'text', text: 'My answer' },
      { type: 'data-summary', data: '\n\nWriting the document' },
    ],
  };
  const next: UIMessage = {
    id: 'b', role: 'assistant', parts: [{ type: 'text', text: 'Instant answer' }],
  };
  const snapshot = snapshotMessages([question, answer, next]);
  assert.equal(answer.parts.length, 4);
  assert.equal(snapshot[1].parts.length, 2);
  await saveChat('summary', snapshot, true);
  const saved = await loadChat('summary');
  assert.ok(saved);
  assert.equal(reasoningSummary(saved.messages[1]), 'Checking dates\n\nWriting the document');
  assert.equal(reasoningSummary(saved.messages[2]), '');
  assert.equal(messageText(saved.messages[1]), 'My answer');
  assert.deepEqual(withoutSummaries(saved.messages)[1].parts, [{ type: 'text', text: 'My answer' }]);
  assert.ok(!JSON.stringify(await conversationContext(saved.messages)).includes('Checking dates'));
  assert.deepEqual(snapshotMessages(saved.messages), snapshot);
});
