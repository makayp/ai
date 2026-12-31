import assert from 'node:assert/strict';
import test from 'node:test';
import type { UIMessage } from 'ai';
import { chatArtifacts } from '../lib/ai/chat-artifacts';
import { imageArtifacts, imageId } from '../lib/ai/image-artifacts';

const draft = { id: 'draft', title: 'Store', kind: 'html', content: '<html>', language: null, status: 'stopped' } as const;
const file = { type: 'file', mediaType: 'image/png', url: 'data:image/png;base64,AAAA' } as const;
const messages: UIMessage[] = [
  { role: 'user', id: 'request', parts: [file, { type: 'text', text: 'Storefront' }] },
  { role: 'assistant', id: 'reply', parts: [
    { type: 'tool-createArtifact', toolCallId: 'one', state: 'output-available', input: {}, output: draft },
    { type: 'tool-createArtifact', toolCallId: 'error', state: 'output-available', input: {}, output: { available: false } },
    { type: 'tool-createArtifact', toolCallId: 'two', state: 'output-available', input: {}, output: {
      ...draft, content: '<html></html>', status: 'complete',
    } },
  ] },
  { role: 'assistant', id: 'photo', parts: [file] },
  { role: 'assistant', id: 'live', parts: [
    { type: 'tool-createArtifact', toolCallId: 'writing', state: 'input-available', input: {} },
  ] },
];

test('the menu targets each preview in reverse order, excluding uploads, empty failures and stale calls', () => {
  const results = chatArtifacts(messages, imageArtifacts(messages), {
    removed: draft, writing: { ...draft, id: 'writing', kind: 'document', status: 'streaming' },
  });
  assert.deepEqual(results.map(({artifact, version}) => [artifact.id, version, artifact.status]), [
    ['writing', undefined, 'streaming'],
    [imageId('photo'), undefined, 'complete'],
    ['two', 2, 'complete'],
    ['one', 1, 'stopped'],
  ]);
  assert.equal(results[2].artifact.content, '<html></html>');
  assert.equal(results[3].artifact.content, '<html>');
});

test('switching chats removes previous results and ignores pending calls without a preview', () => {
  assert.deepEqual(chatArtifacts(messages.slice(-1), imageArtifacts(messages), { one: draft }), []);
});
