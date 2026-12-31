import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import type { UIMessage } from 'ai';
import { messageDate, dayKey, formatTime } from '../lib/ai/message-time';
import { loadChat, saveChat, snapshotMessages } from '../lib/chat-history';
import { summaryTitle } from '../lib/ai/progress';

test('day groups follow local midnight, including across a year boundary', () => {
  const early = new Date(2026, 11, 31, 0, 1);
  const late = new Date(2026, 11, 31, 23, 59);
  const midnight = new Date(2027, 0, 1, 0, 0);
  assert.equal(dayKey(early), dayKey(late));
  assert.equal(dayKey(late), '2026-12-31');
  assert.equal(dayKey(midnight), '2027-01-01');
  assert.notEqual(formatTime(late), formatTime(midnight));
});

test('both roles keep exact times after saving and restoring', async () => {
  const user: UIMessage = {
    id: 'q', role: 'user', metadata: { createdAt: '2027-01-01T02:31:00.000Z' },
    parts: [{ type: 'text', text: 'Question' }],
  };
  const reply: UIMessage = {
    id: 'a', role: 'assistant', metadata: { createdAt: '2027-01-01T02:32:00.000Z' },
    parts: [{ type: 'text', text: 'Answer' }],
  };
  await saveChat('times', snapshotMessages([user, reply]), true);
  const saved = await loadChat('times');
  assert.deepEqual(saved?.messages.map(m => messageDate(m)?.toISOString()),
    ['2027-01-01T02:31:00.000Z', '2027-01-01T02:32:00.000Z']);
  assert.equal(messageDate({ ...user, metadata: undefined }), undefined);
  assert.equal(messageDate({ ...user, metadata: { createdAt: 'broken' } }), undefined);
  assert.equal(messageDate({ ...user, metadata: { createdAt: new Date(0) } })?.getTime(), 0);
});

test('streaming titles update only on complete bold headings', () => {
  assert.equal(summaryTitle('**Part'), '');
  assert.equal(summaryTitle('An **inline** detail'), '');
  const first = '**Checking dates**\nThe **first** date is tomorrow.';
  assert.equal(summaryTitle(first), 'Checking dates');
  assert.equal(summaryTitle(first + '\n\n**Comparing times*'), 'Checking dates');
  assert.equal(summaryTitle(first + '\n\n**Comparing times**\nNext'), 'Comparing times');
  assert.equal(summaryTitle('### __Writing a draft:__'), 'Writing a draft');
});
