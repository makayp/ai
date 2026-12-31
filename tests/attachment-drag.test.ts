import test from 'node:test';
import assert from 'node:assert/strict';
import { hasDraggedImage } from '../lib/local-images';

const file = (type: string) => ({ kind: 'file', type });

test('text, links and unsupported files do not trigger the image overlay', () => {
  assert.equal(hasDraggedImage([]), false);
  assert.equal(hasDraggedImage(['text/plain', 'text/uri-list', 'text/html', 'image/png']
    .map(type => ({ kind: 'string', type }))), false);
  assert.equal(hasDraggedImage(['', 'text/plain', 'application/pdf', 'image/svg+xml', 'image/gif'].map(file)), false);
});

test('the overlay recognises supported files even in a mixed drag', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(hasDraggedImage([file(type)]), true);
    assert.equal(hasDraggedImage([file('application/pdf'), file(type)]), true);
  }
});
