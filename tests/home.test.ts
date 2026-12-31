import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { safeValidateUIMessages, type UIMessage } from 'ai';
import { conversationContext } from '../lib/ai/context';
import { imageId } from '../lib/ai/image-artifacts';
import { imageRequest } from '../lib/ai/image-request';
import { withoutSummaries } from '../lib/ai/progress';
import { listChats, loadArtifactPreview, loadChat, removeChat, saveChat } from '../lib/chat-history';

const user: UIMessage = { id: 'prompt', role: 'user', parts: [{ type: 'text', text: 'My portfolio' }] };
const image = { type: 'file', url: 'data:image/png;base64,YWJj', mediaType: 'image/png' } as const;

function page(id: string, time: number): UIMessage {
  return {
    id, role: 'assistant', metadata: { createdAt: time },
    parts: [{
      type: 'tool-createArtifact', state: 'output-available', toolCallId: id, input: {},
      output: { title: 'Website', kind: 'html', content: '<h1>' + id + '</h1>', language: null },
    }],
  };
}

test('home indexes separate revisions and loads only the requested artifact', async () => {
  await saveChat('versions', [user, page('first', 10), page('second', 20)], true, 60);
  const [summary] = await listChats();
  assert.deepEqual(summary.artifacts?.map(a => [a.chatId, a.id, a.version, a.createdAt]), [
    ['versions', 'second', 2, 20], ['versions', 'first', 1, 10],
  ]);
  assert.doesNotMatch(JSON.stringify(summary), /<h1>/);
  const first = summary.artifacts![1];
  assert.equal(await loadArtifactPreview(first), '<h1>first</h1>');
  await saveChat('versions', [user, page('replacement', 40)]);
  assert.deepEqual((await listChats())[0].artifacts?.map(a => a.id), ['replacement']);
  assert.equal(await loadArtifactPreview(first), undefined);
  await removeChat('versions');
  assert.equal((await listChats()).length, 0);
});

test('legacy summaries are backfilled without changing messages, titles, times or unread state', async () => {
  const messages: UIMessage[] = [
    { ...user, parts: [image, ...user.parts] },
    { id: 'made', role: 'assistant', parts: [{ ...image }] },
  ];
  await saveChat('photos', messages, true, 500, true);
  const db = await new Promise<IDBDatabase>(resolve => {
    const req = indexedDB.open('aipro-chat-history');
    req.onsuccess = () => resolve(req.result);
  });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('summaries', 'readwrite');
    tx.objectStore('summaries').put({ id: 'photos', title: 'Original', updatedAt: 500, unread: true });
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  db.close();
  const [summary] = await listChats();
  assert.deepEqual([summary.title, summary.updatedAt, summary.unread], ['Original', 500, true]);
  assert.deepEqual(summary.artifacts?.map(item => item.id), [imageId('made')]);
  assert.doesNotMatch(JSON.stringify(summary), /base64/);
  const preview = await loadArtifactPreview(summary.artifacts![0]);
  assert.ok(preview instanceof Blob);
  assert.equal(await preview.text(), 'abc');
  assert.deepEqual((await loadChat('photos'))?.messages, messages);
  await removeChat('photos');
  assert.equal(await loadArtifactPreview(summary.artifacts![0]), undefined);
});

test('only the selected task enters model context and the user text stays unchanged', async () => {
  for (const [task, expected] of Object.entries({
    website: 'HTML artifact', document: 'document artifact', code: 'code artifact', search: 'Search the web',
  })) {
    const last = { ...user, metadata: { task } };
    const data = await safeValidateUIMessages({ messages: withoutSummaries([last]) });
    assert.ok(data.success);
    const [model] = await conversationContext(data.data);
    assert.equal(model.role, 'user');
    assert.ok(JSON.stringify(model.content).includes(expected));
    assert.deepEqual(last.parts, user.parts);
    assert.equal(imageRequest(last, 'submit-message', false), undefined);
  }
  for (const task of ['image', 'constructor', 'unknown']) {
    const data = await conversationContext([{ ...user, metadata: { task } }]);
    assert.doesNotMatch(JSON.stringify(data), /Selected task/);
  }
});
