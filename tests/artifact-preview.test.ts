import assert from 'node:assert/strict';
import test from 'node:test';
import { createArtifactStore } from '../hooks/use-artifacts';
import type { ArtifactStreamEvent } from '../lib/ai/artifacts';

const start: ArtifactStreamEvent = {
  type: 'artifact-start', id: 'doc', kind: 'document', title: 'Notes', language: null,
};
const delta: ArtifactStreamEvent = { type: 'artifact-delta', id: 'doc', delta: 'Next line\n' };

test('the card starts inline, expands once on overflow and respects a manual close', () => {
  const store = createArtifactStore();
  store.applyEvents([start, delta]);
  assert.equal(store.getState().activeId, null);
  store.openOnOverflow('doc', true);
  assert.equal(store.getState().activeId, 'doc');
  store.close();
  store.applyEvents([delta]);
  store.openOnOverflow('doc', true);
  assert.equal(store.getState().activeId, null);
  assert.equal(store.getState().artifacts.doc.content, 'Next line\nNext line\n');
});

test('opening a different artifact or opening and closing early overrides automatic expansion', () => {
  const store = createArtifactStore();
  store.applyEvents([start]);
  store.open('doc');
  store.close();
  store.openOnOverflow('doc', true);
  assert.equal(store.getState().activeId, null);
  store.applyEvents([{ ...start, id: 'new', kind: 'html' }]);
  store.open('doc');
  store.openOnOverflow('new', true);
  assert.equal(store.getState().activeId, 'doc');
});

test('late resize notifications cannot open finished or stopped previews', () => {
  for (const type of ['artifact-finish', 'artifact-stop'] as const) {
    const store = createArtifactStore();
    store.applyEvents([start, delta, { type, id: 'doc' }]);
    store.openOnOverflow('doc', true);
    assert.equal(store.getState().activeId, null);
    store.open('doc');
    assert.equal(store.getState().activeId, 'doc');
  }
});

test('the live canvas retains the stop reason and the partial draft', () => {
  const store = createArtifactStore();
  store.applyEvents([start, delta, { type: 'artifact-stop', id: 'doc', stopReason: 'length' }]);
  const draft = store.getState().artifacts.doc;
  assert.equal(draft.stopReason, 'length');
  assert.equal(draft.content, 'Next line\n');
  assert.equal(draft.status, 'stopped');
});

test('narrow previews stay inline through rotation and still support manual opening', () => {
  const store = createArtifactStore();
  store.applyEvents([start, delta]);
  store.openOnOverflow('doc', false);
  assert.equal(store.getState().activeId, null);
  store.applyEvents([delta]);
  store.openOnOverflow('doc', true);
  assert.equal(store.getState().activeId, null);
  store.open('doc');
  assert.equal(store.getState().activeId, 'doc');
  assert.equal(store.getState().artifacts.doc.content, 'Next line\nNext line\n');
});
