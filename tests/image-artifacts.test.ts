import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { UIMessage } from 'ai';
import { imageArtifacts, imageId } from '../lib/ai/image-artifacts';
import { imageRequest } from '../lib/ai/image-request';
import { withoutSummaries } from '../lib/ai/progress';
import { loadChat, saveChat, snapshotMessages } from '../lib/chat-history';
import { splitImages } from '../lib/local-images';
import { createArtifactStore } from '../hooks/use-artifacts';

const file = (value: string) => ({
  type: 'file' as const, mediaType: 'image/webp', url: 'data:image/webp;base64,' + btoa(value),
});
const original: UIMessage = { id: 'one', role: 'assistant', parts: [file('first')] };
const edit: UIMessage = {
  id: 'edit', role: 'user', metadata: { imageParentId: imageId('one'), imageRequest: true },
  parts: [file('first'), { type: 'text', text: 'Change the sky' }],
};
const messages: UIMessage[] = [
  { id: 'start', role: 'user', parts: [{ type: 'text', text: 'A sunset' }] }, original,
  { id: 'new', role: 'user', parts: [{ type: 'text', text: 'A lake' }] },
  { id: 'two', role: 'assistant', parts: [file('unrelated')] },
  edit, { id: 'three', role: 'assistant', parts: [file('second')] },
];

test('legacy image files open on demand and edits keep their series on reload', async () => {
  assert.equal(splitImages(messages).images.size, 3);
  await saveChat('gallery', snapshotMessages(messages), true);
  const stored = await loadChat('gallery');
  assert.ok(stored);
  const images = imageArtifacts(stored.messages);
  const first = images.get(imageId('one'))!;
  const revision = images.get(imageId('three'))!;
  assert.equal(first.series, revision.series);
  assert.equal(revision.title, 'A sunset');
  assert.notEqual(images.get(imageId('two'))!.series, first.series);
  assert.equal(revision.content, file('second').url);
  const store = createArtifactStore();
  assert.equal(store.getState().activeId, null);
  store.open(first.id, first);
  store.open(revision.id, revision);
  assert.equal(store.getState().activeId, revision.id);
  store.close();
  assert.equal(store.getState().activeId, null);
});

test('only the explicit edit includes the reference bytes and no edit is sent automatically', () => {
  const body = imageRequest(edit, 'submit-message', true)?.body;
  assert.deepEqual(body, { action: 'generate-image', reference: file('first').url, prompt: 'Change the sky' });
  assert.equal(imageRequest(edit, 'regenerate-message', true), undefined);
  assert.doesNotMatch(JSON.stringify(withoutSummaries(messages)), /base64/);
});
