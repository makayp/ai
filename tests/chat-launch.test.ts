import assert from 'node:assert/strict';
import test from 'node:test';
import { LAUNCH_KEY, launchText, MAX_LAUNCH_LENGTH, takeLaunch } from '../lib/ai/chat-launch';
import { POST } from '../app/start/route';

const origin = 'https://portfolio.example';
const base = 'https://ai.example/';
function post(message: string, source: string = origin) {
  return POST(new Request(base + 'start', {
    method: 'POST',
    headers: { Origin: source },
    body: new URLSearchParams({ message }),
  }));
}

function storage(entry?: unknown) {
  const map = new Map([[LAUNCH_KEY, JSON.stringify(entry)]]);
  return {
    getItem: (key: string) => map.get(key) ?? null,
    removeItem: (key: string) => { map.delete(key); },
  };
}

test('portfolio POST accepts only configured origins and a single bounded message', async () => {
  process.env.AIPRO_PORTFOLIO_ORIGINS = 'https://other.example, ' + origin;
  for (const source of ['null', 'https://portfolio.example.evil.example', 'http://portfolio.example']) {
    assert.equal((await post('Hello', source)).status, 403);
  }
  assert.equal((await post('  ')).status, 400);
  assert.equal((await post('x'.repeat(MAX_LAUNCH_LENGTH + 1))).status, 400);
  assert.equal(launchText('x'.repeat(MAX_LAUNCH_LENGTH))?.length, MAX_LAUNCH_LENGTH);
  assert.equal((await POST(new Request(base + 'start', {
    method: 'POST', headers: { Origin: origin }, body: new URLSearchParams('message=a&message=b'),
  }))).status, 400);
  assert.equal((await POST(new Request(base + 'start', {
    method: 'POST', headers: { Origin: origin }, body: 'Hello',
  }))).status, 415);
});

test('portfolio launch stays in the receiving tab and can be consumed only once', async () => {
  process.env.AIPRO_PORTFOLIO_ORIGINS = origin;
  const prompt = 'Compare C++ & C# 👋\n</script><b>Preserve as text</b>';
  const response = await post(prompt.replace('\n', '\r\n'));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const html = await response.text();
  assert.ok(!html.includes('<b>Preserve as text</b>'));
  const data = html.match(/id="launch">(.+?)<\/script>/)?.[1];
  assert.ok(data);
  const entry = JSON.parse(data);
  const store = storage({ ...entry, expires: 1000 });
  const link = new URL(base + '#start=' + entry.id);
  assert.equal(takeLaunch(link, storage(), 100), undefined);
  assert.equal(takeLaunch(new URL(base + '#start=wrong'), store, 100), undefined);
  assert.deepEqual(takeLaunch(link, store, 100), { text: prompt, send: true });
  assert.equal(takeLaunch(link, store, 101), undefined);
  assert.equal(takeLaunch(link, storage({ ...entry, expires: 100 }), 100), undefined);
});

test('ordinary prompt links prefill only and cannot opt into an automatic send', () => {
  for (const prefix of ['#', '?']) {
    const url = new URL(base + prefix + 'prompt=Hi+%26+hello+%2B+%23&send=1');
    assert.deepEqual(takeLaunch(url, storage()), { text: 'Hi & hello + #', send: false });
  }
  assert.equal(takeLaunch(new URL(base + '#prompt=%20'), storage()), undefined);
  assert.equal(takeLaunch(new URL(base + '#start=bad&prompt=ignored'), storage()), undefined);
});
