import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { safeValidateUIMessages, type UIMessage } from 'ai';
import { restoreMessage } from '../lib/ai/messages';
import { conversationContext } from '../lib/ai/context';
import { EFFORTS, generationOptions, isEffort, DEFAULT_EFFORT, MODEL_ID } from '../lib/ai/models';
import { CREATE_ARTIFACT_TOOL } from '../lib/ai/artifacts';
import {
  listChats, loadChat, markChatRead, removeChat, saveChat, snapshotMessages,
} from '../lib/chat-history';

function prompt(content: string): UIMessage {
  return {
    id: 'question',
    metadata: { createdAt: new Date('2026-01-02T09:00:00Z') },
    role: 'user',
    parts: [{ type: 'text', text: content }],
  };
}

function artifact(id: string, content: string): UIMessage {
  return {
    id, role: 'assistant',
    parts: [
      {
        type: 'tool-createArtifact', toolCallId: id, state: 'output-available',
        input: { title: 'Counter', kind: 'html', language: null, instructions: 'Count' },
        output: { id, title: 'Counter', kind: 'html', content, language: null },
      },
      { type: 'text', text: 'Done' },
    ],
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
  first.parts.unshift({ type: 'file', filename: 'reference.png', mediaType: 'image/png', url: 'https://example.invalid/reference.png' });
  const messages = [
    first, artifact('v1', '<p>One</p>'),
    { ...prompt('Change one to two'), id: 'revision' }, artifact('v2', '<p>Two</p>'),
  ];
  await saveChat('art', snapshotMessages(messages), true);
  const loaded = await loadChat('art');
  assert.deepEqual(loaded?.messages, messages);
  assert.ok((loaded.messages[0].metadata as {createdAt: Date}).createdAt instanceof Date);
  loaded.messages[0].parts.pop();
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
    id: 'stream', role: 'assistant',
    parts: [{ type: 'tool-createArtifact', toolCallId: 'tool', input: {}, state: 'input-available' }],
  };
  const [saved] = snapshotMessages([message], {
    tool: { id: 'tool', title: 'Draft', kind: 'document', content: 'Halfway', language: null, status: 'streaming' },
  });
  const tool = saved.parts[0];
  assert.ok(tool.type === 'tool-createArtifact' && tool.state === 'output-available');
  assert.equal((tool.output as { content: string }).content, 'Halfway');
  assert.equal((tool.output as { status: string }).status, 'stopped');
  assert.equal(message.parts[0].type === 'tool-createArtifact' && message.parts[0].state, 'input-available');
});

test('SDK 4 chats keep their files and send each past artifact exactly once to Luna', async () => {
  const toolInvocation = {
    toolName: CREATE_ARTIFACT_TOOL, toolCallId: 'prev', state: 'result',
    args: { title: 'Notes', kind: 'document', language: null, instructions: 'Write notes' },
    result: { title: 'Notes', content: 'Original document', kind: 'document', id: 'prev', language: null },
  };
  const messages = [
    restoreMessage({ id: 'old', role: 'user', content: 'Draft notes',
      experimental_attachments: [{name:'image.png', contentType:'image/png', url:'https://example.invalid/image.png'}] }),
    restoreMessage({ id:'old2', role:'assistant', content:'Done', parts:[
      {type:'tool-invocation', toolInvocation}, {type:'text', text:'Done'},
    ], toolInvocations:[toolInvocation] }),
    prompt('Revise it'),
  ];
  assert.equal(messages[0].parts[0].type, 'file');
  assert.equal(messages[1].parts[0].type, 'tool-createArtifact');
  const validated = await safeValidateUIMessages({messages});
  assert.ok(validated.success);
  const context = JSON.stringify(await conversationContext(validated.data));
  assert.equal(context.split('Original document').length, 2);
  assert.ok(context.includes('Revise it'));
  assert.ok(!context.includes('image.png'));
  assert.ok(JSON.stringify(messages[0]).includes('image.png'));
});

test('all four levels are bounded and apply to chat and artifact calls', () => {
  assert.equal(DEFAULT_EFFORT, 'low');
  assert.equal(MODEL_ID, 'gpt-6-luna');
  assert.deepEqual(EFFORTS, ['none','low','medium','high']);
  const chatLimits = { none: 2_000, low: 3_024, medium: 5_072, high: 8_144 };
  const artifactLimits = { none: 32_000, low: 33_024, medium: 35_072, high: 38_144 };
  for (const value of [null, true, 'max', 'xhigh', 0, '']) assert.equal(isEffort(value), false);
  for (const effort of EFFORTS) {
    assert.ok(isEffort(effort));
    for (const artifact of [true, false]) {
      const options = generationOptions(effort, artifact);
      assert.equal(options.providerOptions.openai.reasoningEffort, effort);
      assert.equal(options.maxOutputTokens, (artifact ? artifactLimits : chatLimits)[effort]);
    }
  }
});

test('5 MiB image stays binary across checkpoints and is removed with its chat', async () => {
  const user = prompt('Image storage test');
  const data = Buffer.alloc(5 * 1024 * 1024, 42).toString('base64');
  const url = 'data:image/png;base64,' + data;
  user.parts.unshift({ type: 'file', mediaType: 'image/png', url });
  await saveChat('blobs', [user], true);
  const db = await new Promise<IDBDatabase>(resolve => {
    const open = indexedDB.open('aipro-chat-history');
    open.onsuccess = () => resolve(open.result);
  });
  const files = () => new Promise<{key: string; blob: Blob}[]>(resolve => {
    const query = db.transaction('images').objectStore('images').index('chat').getAll('blobs');
    query.onsuccess = () => resolve(query.result);
  });
  const [stored] = await files();
  assert.ok(stored.blob instanceof Blob);
  assert.equal(stored.blob.size, 5 * 1024 * 1024);
  const saved = await loadChat('blobs');
  assert.deepEqual(saved?.messages, [user]);
  await saveChat('blobs', saved!.messages, false);
  assert.deepEqual((await files()).map(file => file.key), [stored.key]);
  await removeChat('blobs');
  assert.equal((await files()).length, 0);
  db.close();
});

test('a background completion saves its final text without moving ahead of a newer chat', async () => {
  const earlier = [prompt('First request')];
  const later = [prompt('Second request')];
  await saveChat('earlier', earlier, true, 100);
  await saveChat('later', later, true, 200);
  const reply: UIMessage = { id: 'response', role: 'assistant', parts: [{ type: 'text', text: 'Complete' }] };
  await saveChat('earlier', [...earlier, reply], false, 100);
  const chats = (await listChats()).filter(chat => ['earlier', 'later'].includes(chat.id));
  assert.deepEqual(chats.map(c => [c.id, c.updatedAt]), [['later', 200], ['earlier', 100]]);
  assert.deepEqual((await loadChat('earlier'))?.messages, [...earlier, reply]);
  assert.deepEqual((await loadChat('later'))?.messages, later);
  await removeChat('earlier');
  assert.equal(await saveChat('earlier', [...earlier, reply], false, 100), undefined);
});

test('an unread completion persists until opened and a stale read cannot clear a newer reply', async () => {
  const id = 'unread';
  const messages = [prompt('Saved question')];
  const summary = async () => (await listChats()).find(chat => chat.id === id);
  await saveChat(id, messages, true, 100);
  assert.equal((await summary())?.unread, false);
  await saveChat(id, messages, false, 200, true);
  await markChatRead(id, 100);
  assert.equal((await summary())?.unread, true);
  await markChatRead(id, 200);
  assert.deepEqual(await summary(), { id, updatedAt: 200, unread: false, title: 'Saved question', artifacts: [] });
  assert.deepEqual((await loadChat(id))?.messages, messages);
  await removeChat(id);
  await markChatRead(id, 200);
  assert.equal(await summary(), undefined);
});
