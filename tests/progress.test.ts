import assert from 'node:assert/strict';
import test from 'node:test';
import type { UIMessageStreamWriter } from 'ai';
import { reportProgress } from '../lib/ai/progress';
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

test('reasoning summaries are transient and typing is announced once per text phase', () => {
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
    {type:'data-summary', data:'Checking', transient:true},
    {type:'data-summary', data:' dates', transient:true},
    {type:'data-summary', data:'\n\nComparing results', transient:true},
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
