import assert from 'node:assert/strict';
import test from 'node:test';
import 'fake-indexeddb/auto';
import {
  readUIMessageStream,
  type UIMessage,
  type UIMessageChunk,
  type UIMessageStreamWriter,
} from 'ai';
import { loadChat, saveChat, snapshotMessages } from '../lib/chat-history';
import { conversationContext } from '../lib/ai/context';
import { messageText } from '../lib/ai/messages';
import { assistantDisplayParts, reportProgress, summaryTitle, withoutSummaries } from '../lib/ai/progress';
import { generationOptions } from '../lib/ai/models';

function recorder() {
  const chunks: UIMessageChunk[] = [];
  const writer: UIMessageStreamWriter = {
    write: chunk => chunks.push(chunk),
    merge: () => {},
    onError: undefined,
  };
  return { chunks, writer };
}

async function readReply(chunks: UIMessageChunk[]) {
  const stream = new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
  const updates: UIMessage[] = [];
  for await (const update of readUIMessageStream({ stream, terminateOnError: true })) {
    updates.push(update);
  }
  return updates;
}

test('a section ends before any answer text arrives and closes only once', async () => {
  const { chunks, writer } = recorder();
  const onChunk = reportProgress(writer, 'high');
  onChunk({ chunk: { type: 'reasoning-start', id: 'a' } });
  onChunk({ chunk: { type: 'reasoning-delta', id: 'a', text: 'Checking' } });
  onChunk({ chunk: { type: 'reasoning-delta', id: 'a', text: ' dates' } });
  onChunk({ chunk: { type: 'reasoning-end', id: 'a' } });
  onChunk({ chunk: { type: 'text-start' } });
  assert.deepEqual(chunks.map(c => c.type), [
    'reasoning-start', 'reasoning-delta', 'reasoning-delta', 'reasoning-end',
  ]);
  for (const type of ['text-start', 'text-delta', 'text-end', 'finish-step', 'finish']) {
    onChunk({ chunk: { type, text: 'Answer' } });
  }
  assert.equal(chunks.length, 4);
  const updates = await readReply(chunks);
  const parts = updates.at(-1)!.parts;
  assert.equal(parts.length, 1);
  assert.ok(parts[0].type === 'reasoning' && parts[0].state === 'done');
  assert.equal(parts[0].text, 'Checking dates');
  assert.equal(assistantDisplayParts(parts)[0], parts[0]);
  assert.equal(generationOptions('high').providerOptions.openai.reasoningSummary, 'auto');
});

test('paragraphs share one live section and switch titles only after complete headings', async () => {
  const { chunks, writer } = recorder();
  const onChunk = reportProgress(writer, 'high');
  for (const [id, deltas] of [
    ['a:0', ['**Planning**\nFirst']],
    ['a:1', ['**Writ', 'ing**\nSecond']],
  ] as const) {
    onChunk({ chunk: { type: 'reasoning-start', id } });
    for (const text of deltas) onChunk({ chunk: { type: 'reasoning-delta', id, text } });
    onChunk({ chunk: { type: 'reasoning-end', id } });
  }
  assert.equal(chunks.some(chunk => chunk.type === 'reasoning-end'), false);
  onChunk({ chunk: { type: 'tool-input-start' } });
  const updates = await readReply(chunks);
  const sections = updates.map(update => {
    assert.equal(update.parts.length, 1);
    const part = update.parts[0];
    assert.ok(part.type === 'reasoning');
    return part;
  });
  assert.equal(new Set(sections.map(part => part.id)).size, 1);
  assert.deepEqual(sections.map(part => summaryTitle(part.text)), ['', 'Planning', 'Planning', 'Writing', 'Writing']);
  assert.ok(sections.slice(0, -1).every(part => part.state === 'streaming'));
  assert.equal(sections.at(-1)?.state, 'done');
  assert.equal(sections.at(-1)?.text, '**Planning**\nFirst\n\n**Writing**\nSecond');
});

test('chat and canvas reasoning keep their own positions, state and text across reloads', async () => {
  const { chunks, writer } = recorder();
  const chat = reportProgress(writer, 'medium');
  const canvas = reportProgress(writer, 'medium');
  chat({ chunk: {type: 'reasoning-delta', id: 'a', text: 'First summary'} });
  chat({ chunk: {type: 'text-start'} });
  writer.write({type:'text-start', id:'text'});
  writer.write({type:'text-delta', id:'text', delta:'First answer'});
  writer.write({type:'text-end', id:'text'});
  writer.write({type:'tool-input-available', toolName:'createArtifact', toolCallId:'art', input:{}});
  canvas({ chunk: {type: 'reasoning-start', id: 'a'} });
  canvas({ chunk: {type: 'reasoning-delta', id: 'a', text: 'Canvas summary'} });
  canvas({ chunk: {type: 'text-delta', text: 'Contents'} });
  writer.write({type:'tool-output-available', toolCallId:'art', output:{title:'Note',kind:'document',content:'Contents'}});
  chat({ chunk: {type:'reasoning-delta', id:'b', text:'Final summary'} });
  chat({ chunk: {type:'finish-step'} });
  writer.write({type:'text-start', id:'last'});
  writer.write({type:'text-delta', id:'last', delta:'All done'});
  writer.write({type:'text-end', id:'last'});

  const updates = await readReply(chunks);
  const answer = updates.at(-1)!;
  const { parts } = answer;
  assert.deepEqual(parts.map(p => p.type), [
    'reasoning', 'text', 'tool-createArtifact', 'reasoning', 'reasoning', 'text',
  ]);
  const summaries = parts.filter(p => p.type === 'reasoning');
  assert.deepEqual(summaries.map(p => p.text), ['First summary', 'Canvas summary', 'Final summary']);
  assert.equal(new Set(summaries.map(p => p.id)).size, 3);
  const partial = updates.find(m => m.parts[3]?.type === 'reasoning' && m.parts[3].state === 'streaming')!;
  assert.ok(partial.parts[0].type === 'reasoning' && partial.parts[0].state === 'done');
  const checkpoint = snapshotMessages([partial])[0].parts[3];
  assert.ok(checkpoint.type === 'reasoning' && checkpoint.state === 'done');
  assert.ok(partial.parts[3].type === 'reasoning' && partial.parts[3].state === 'streaming');

  const user: UIMessage = {id:'q', role:'user', parts:[{type:'text',text:'Question'}]};
  const snapshot = snapshotMessages([user, answer]);
  await saveChat('ordered',snapshot,true);
  const saved = await loadChat('ordered');
  assert.ok(saved);
  assert.deepEqual(saved.messages[1].parts, parts);
  const display = assistantDisplayParts(saved.messages[1].parts);
  assert.deepEqual(display.map(p => p.type), ['reasoning', 'text', 'tool-createArtifact', 'reasoning', 'text']);
  assert.ok(display[3].type === 'reasoning');
  assert.equal(display[3].text, 'Canvas summary\n\nFinal summary');
  assert.equal(display[3].id, summaries[1].id);
  assert.deepEqual(saved.messages[1].parts, parts);
  assert.equal(messageText(saved.messages[1]), 'First answerAll done');
  assert.deepEqual(withoutSummaries(saved.messages)[1].parts.map(p => p.type), ['text','tool-createArtifact','text']);
  assert.ok(!JSON.stringify(await conversationContext(saved.messages)).includes('summary'));
});

test('invisible steps and blank text do not split a summary, visible text does', () => {
  const display = assistantDisplayParts([
    {type:'step-start'}, {type:'data-summary',data:'Older'},
    {type:'text',text:'Here we go'}, {type:'reasoning',id:'first',text:'One',state:'done'},
    {type:'step-start'}, {type:'text',text:'  '},
    {type:'reasoning',id:'next',text:'Two',state:'streaming'},
  ]);
  assert.deepEqual(display, [
    {type:'reasoning',text:'Older',state:'done'}, {type:'text',text:'Here we go'},
    {type:'reasoning',id:'first',text:'One\n\nTwo',state:'streaming'},
  ]);
});

test('old combined summaries stay readable and out of further requests', async () => {
  const user: UIMessage = {id:'q',role:'user',parts:[{type:'text',text:'Hello'}]};
  const old: UIMessage = {id:'a',role:'assistant',parts:[
    {type:'data-summary',data:'Old summary'}, {type:'text',text:'Hello there'},
  ]};
  await saveChat('legacy',snapshotMessages([user,old]),true);
  const saved = await loadChat('legacy');
  assert.deepEqual(saved?.messages[1], old);
  assert.deepEqual(withoutSummaries([old])[0].parts, [old.parts[1]]);
});

test('Instant does not emit progress parts', () => {
  const { chunks, writer } = recorder();
  const onChunk = reportProgress(writer, 'none');
  onChunk({chunk:{type:'reasoning-start'}});
  onChunk({chunk:{type:'reasoning-delta', text:'ignored'}});
  onChunk({chunk:{type:'reasoning-end'}});
  onChunk({chunk:{type:'text-delta', text:'Response'}});
  assert.deepEqual(chunks, []);
  assert.equal(generationOptions('none').providerOptions.openai.reasoningSummary, undefined);
});

test('the first progress row stays visible across empty parts until the reply has content', async () => {
  const waiting = [{ type: 'reasoning', text: '', state: 'streaming' }];
  const updates = await readReply([
    { type: 'start-step' },
    { type: 'text-start', id: 'empty' },
    { type: 'text-delta', id: 'empty', delta: '  ' },
    { type: 'text-end', id: 'empty' },
    { type: 'tool-input-available', toolName: 'viewImage', toolCallId: 'lookup', input: {} },
    { type: 'tool-output-available', toolCallId: 'lookup', output: {} },
    { type: 'finish-step' },
    { type: 'start-step' },
    { type: 'reasoning-start', id: 'first' },
    { type: 'reasoning-end', id: 'first' },
    { type: 'reasoning-start', id: 'second' },
    { type: 'reasoning-delta', id: 'second', delta: '**Checking details**' },
  ]);
  assert.deepEqual(assistantDisplayParts([], true), waiting);
  for (const update of updates.slice(0, -1)) {
    assert.deepEqual(assistantDisplayParts(update.parts, true), waiting);
  }
  const parts = updates.at(-1)!.parts;
  const display = assistantDisplayParts(parts, true);
  assert.equal(display.length, 1);
  assert.ok(display[0].type === 'reasoning' && display[0].text === '**Checking details**');
  assert.deepEqual(assistantDisplayParts([{ type: 'text', text: '' }]), []);
  assert.deepEqual(assistantDisplayParts([], false), []);
});

test('visible content replaces initial thinking without adding another progress row', () => {
  const text = { type: 'text' as const, text: 'Hello' };
  const search = { type: 'tool-searchWeb' as const, toolCallId: 's', state: 'input-streaming' as const };
  const draft = { ...search, type: 'tool-createArtifact' as const, toolCallId: 'a' };
  const card = { ...draft, input: { kind: 'document' } };
  for (const part of [text, search, card]) {
    assert.deepEqual(assistantDisplayParts([part], true), [part]);
  }
  assert.deepEqual(assistantDisplayParts([draft], true), [{ type: 'reasoning', text: '', state: 'streaming' }]);
  assert.deepEqual(assistantDisplayParts([text, draft], true), [text]);
});
