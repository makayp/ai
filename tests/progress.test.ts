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

const thinking = (data: boolean) => ({ type: 'data-thinking', data, transient: true });

test('end of reasoning closes the summary before any answer text arrives', () => {
  const { parts, writer } = recorder();
  const onChunk = reportProgress(writer, 'high');
  onChunk({ chunk: { type: 'reasoning-start', id: 'a' } });
  onChunk({ chunk: { type: 'reasoning-delta', id: 'a', text: 'Checking' } });
  onChunk({ chunk: { type: 'reasoning-delta', id: 'a', text: ' dates' } });
  onChunk({ chunk: { type: 'reasoning-end', id: 'a' } });
  assert.deepEqual(parts, [
    thinking(true),
    { type: 'data-summary', data: '\n\nChecking' },
    { type: 'data-summary', data: ' dates' },
    thinking(false),
  ]);
  // Neither typing nor finishing the response resets the user's toggle.
  for (const type of ['text-start', 'text-delta', 'text-end', 'finish-step', 'finish']) {
    onChunk({ chunk: { type, text: 'Answer' } });
  }
  assert.equal(parts.length, 4);
  assert.equal(generationOptions('high').providerOptions.openai.reasoningSummary, 'auto');
});

test('multiple reasoning sections open once each, even with missing boundary events', () => {
  const { parts, writer } = recorder();
  const onChunk = reportProgress(writer, 'medium');
  for (const chunk of [
    { type: 'reasoning-delta', id: 'a', text: 'Checking' },
    { type: 'tool-input-start' },
    { type: 'tool-call' },
    { type: 'reasoning-delta', id: 'b', text: 'Comparing' },
    { type: 'text-delta', text: 'Answer' },
  ]) onChunk({ chunk });
  assert.deepEqual(parts, [
    thinking(true),
    { type: 'data-summary', data: '\n\nChecking' },
    thinking(false),
    thinking(true),
    { type: 'data-summary', data: '\n\nComparing' },
    thinking(false),
  ]);
});

test('text without a summary clears the initial placeholder exactly once', () => {
  const { parts, writer } = recorder();
  const onChunk = reportProgress(writer, 'low');
  onChunk({chunk:{type:'text-start'}});
  onChunk({chunk:{type:'text-delta', text:'Answer'}});
  assert.deepEqual(parts, [thinking(false)]);
});

test('Instant shows neither thinking nor typing', () => {
  const { parts, writer } = recorder();
  const onChunk = reportProgress(writer, 'none');
  onChunk({chunk:{type:'reasoning-start'}});
  onChunk({chunk:{type:'reasoning-delta', text:'ignored'}});
  onChunk({chunk:{type:'reasoning-end'}});
  onChunk({chunk:{type:'text-delta', text:'Response'}});
  assert.deepEqual(parts, []);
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
