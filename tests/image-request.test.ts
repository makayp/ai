import { NextRequest } from 'next/server';
import { Redis } from '@upstash/redis';
import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { DefaultChatTransport, readUIMessageStream, safeValidateUIMessages, type UIMessage } from 'ai';
import { POST } from '../app/(chat)/api/image/route';
import { imageRequest } from '../lib/ai/image-request';
import { withoutSummaries } from '../lib/ai/progress';
import { saveChat, loadChat, snapshotMessages } from '../lib/chat-history';

const user: UIMessage = {
  id: 'prompt', role: 'user', metadata: { imageRequest: true },
  parts: [{ type: 'text', text: 'Draw a blue sky' }],
};

test('image generation requires a fresh, explicit submission through the shortcut', async () => {
  assert.equal(imageRequest(user, 'submit-message', undefined), undefined);
  assert.equal(imageRequest(user, 'regenerate-message', true), undefined);
  assert.equal(imageRequest({ ...user, metadata: {} }, 'submit-message', true), undefined);
  assert.equal(imageRequest({ ...user, role: 'assistant' }, 'submit-message', true), undefined);
  const send = (body: unknown) => POST(new NextRequest('http://localhost/api/image', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }));
  for (const body of [{ prompt: 'sky' }, { action: 'generate-image', prompt: ' ' },
    { action: 'generate-image', prompt: 'sky', n: 2 }]) {
    assert.equal((await send(body)).status, 400);
  }
});

test('one image call, local file persistence and no image bytes in chat follow-ups', async t => {
  process.env.AIPRO_COOKIE_SECRET = 'mock-secret';
  t.mock.method(Redis, 'fromEnv', () => ({ eval: async () => 1 }));
  process.env.OPENAI_API_KEY = 'mock-key';
  const provider = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const data = JSON.parse(String(init.body));
    assert.equal(data.model, 'gpt-image-2.5-flare');
    assert.equal(data.quality, 'low');
    assert.equal(data.n, 1);
    assert.equal(data.size, '816x816');
    assert.equal(data.prompt, 'Draw a blue sky');
    return Response.json({ data: [{ b64_json: 'UklGRiIAAABXRUJQ' }], output_format: 'webp' });
  });
  const transport = new DefaultChatTransport({
    prepareSendMessagesRequest: ({ messages, trigger, body }) => imageRequest(messages.at(-1), trigger, body?.imageRequest)!,
    fetch: async (api, init) => POST(new NextRequest('http://localhost' + String(api), init as ConstructorParameters<typeof NextRequest>[1])),
  });
  const stream = await transport.sendMessages({
    trigger: 'submit-message', messages: [user], chatId: 'image', body: { imageRequest: true },
    messageId: undefined, abortSignal: undefined,
  });
  let reply: UIMessage | undefined;
  for await (const message of readUIMessageStream({ stream, terminateOnError: true })) reply = message;
  assert.equal(provider.mock.callCount(), 1);
  assert.ok(reply && reply.parts[0].type === 'file');
  assert.match(reply.parts[0].url, /^data:image\/webp;base64,/);
  await saveChat('image', snapshotMessages([user, reply]), true);
  const chat = await loadChat('image');
  assert.deepEqual(chat?.messages[1].parts, reply.parts);
  const next = withoutSummaries([user, reply, { ...user, id: 'next', metadata: {} }]);
  assert.ok(!JSON.stringify(next).includes('base64'));
  assert.ok((await safeValidateUIMessages({ messages: next })).success);
});
