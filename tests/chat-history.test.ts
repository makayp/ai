import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { UIMessage } from 'ai';
import { CREATE_ARTIFACT_TOOL } from '../lib/ai/artifacts';
import {
  listChats, loadChat, removeChat, saveChat, snapshotMessages,
} from '../lib/chat-history';

function prompt(content: string): UIMessage {
  return {
    id: 'question',
    createdAt: new Date('2026-01-02T09:00:00Z'),
    role: 'user',
    content,
    parts: [{ type: 'text', text: content }],
  };
}

function artifact(id: string, content: string): UIMessage {
  const toolInvocation = {
    state: 'result' as const,
    toolName: CREATE_ARTIFACT_TOOL,
    toolCallId: id,
    args: { title: 'Counter', kind: 'html' },
    result: { id, title: 'Counter', kind: 'html', content, language: null },
  };
  return {
    id, role: 'assistant', content: 'Done',
    parts: [
      {type: 'tool-invocation', toolInvocation},
      {type: 'text', text: 'Done'},
    ],
    toolInvocations: [toolInvocation],
  };
}

test('blank chats are not saved and creation uses the first prompt', async () => {
  assert.equal(await saveChat('empty', [], true), undefined);
  assert.equal(await saveChat('empty', [artifact('a', 'code')], true), undefined);
  assert.equal(await loadChat('empty'), undefined);
  const chat = await saveChat('title', [prompt('  Hello\n  there!  ')], true);
  assert.equal(chat?.title, 'Hello there!');
  await removeChat('title');
});

test('dates, attachments, parts and distinct artifact revisions survive a round trip', async () => {
  const first = prompt('Make a counter');
  first.experimental_attachments = [
    { name: 'reference.png', contentType: 'image/png', url: 'https://example.invalid/reference.png' },
  ];
  const messages = [
    first, artifact('v1', '<p>One</p>'),
    { ...prompt('Change one to two'), id: 'revision' }, artifact('v2', '<p>Two</p>'),
  ];
  await saveChat('art', snapshotMessages(messages), true);
  const loaded = await loadChat('art');
  assert.deepEqual(loaded?.messages, messages);
  assert.ok(loaded.messages[0].createdAt instanceof Date);
  loaded.messages[0].content = 'unsaved change';
  assert.deepEqual((await loadChat('art'))?.messages, messages);
  await removeChat('art');
});

test('regeneration replaces the last response and deleted chats stay deleted', async () => {
  const messages = [prompt('Make a game'), artifact('one', 'before')];
  await saveChat('retry', messages, true);
  await saveChat('other', [prompt('Unrelated')], true);
  const replacement = [messages[0], artifact('two', 'after')];
  await saveChat('retry', replacement);
  assert.deepEqual((await loadChat('retry'))?.messages, replacement);
  await removeChat('retry');
  assert.equal(await saveChat('retry', messages), undefined);
  assert.equal(await loadChat('retry'), undefined);
  assert.deepEqual((await listChats()).map(c => c.id), ['other']);
  await removeChat('other');
});

test('an interrupted artifact is resumable without mutating the live stream', () => {
  const message: UIMessage = {
    id: 'stream', role: 'assistant', content: '',
    parts: [{ type: 'tool-invocation', toolInvocation: {
      toolName: CREATE_ARTIFACT_TOOL, toolCallId: 'tool', args: {}, state: 'call',
    } }],
  };
  const [saved] = snapshotMessages([message], {
    tool: { id: 'tool', title: 'Draft', kind: 'document', content: 'Halfway', language: null, status: 'streaming' },
  });
  const tool = saved.toolInvocations?.[0];
  assert.ok(tool && tool.state === 'result');
  assert.equal(tool.result.content, 'Halfway');
  assert.equal(tool.result.status, 'stopped');
  assert.equal(message.parts[0].type === 'tool-invocation' && message.parts[0].toolInvocation.state, 'call');
});
