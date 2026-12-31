import test from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { redisDisabled } from '../lib/redis-mode';
import { usageFor } from '../lib/usage';
import { middleware } from '../middleware';

test('Redis opt-out requires an explicit dev flag and a loopback host', () => {
  const dev = new NextRequest('http://localhost:3010/api/chat');
  Object.assign(process.env, { NODE_ENV: 'production', DISABLE_REDIS: 'true' });
  assert.equal(redisDisabled(dev), false);
  Object.assign(process.env, { NODE_ENV: 'development' });
  assert.equal(redisDisabled(dev), true);
  assert.equal(redisDisabled(new NextRequest('http://127.0.0.1:3010/api/image')), true);
  assert.equal(redisDisabled(new NextRequest('https://example.com/api/chat')), false);
  delete process.env.DISABLE_REDIS;
  assert.equal(redisDisabled(dev), false);
});

test('Redis-free dev accepts repeated images, meters cost and consumes image tickets only once', async () => {
  Object.assign(process.env, { NODE_ENV: 'development', DISABLE_REDIS: 'true', MONTHLY_BUDGET_USD: '1',
    SEARCH_GLOBAL_MONTHLY: '1', IMAGE_USER_DAILY: '0' });
  delete process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_TOKEN;
  const url = 'http://localhost:3010/api/chat';
  const req = new NextRequest(url);
  assert.equal((await middleware(req)).status, 200);
  const first = await usageFor(req);
  const cookie = first.headers['Set-Cookie'].split(';')[0];
  const next = await usageFor(new NextRequest(url, {headers:{cookie}}));
  const ticket = await first.issueView('turn', ['img1']);
  assert.deepEqual(await next.consumeView('turn', ticket), ['img1']);
  assert.equal(await next.consumeView('turn', ticket), undefined);
  for (let i = 0; i < 5; i++) {
    const settle = await first.reserve(30000, 'image');
    assert.ok(typeof settle === 'function');
    await settle(5000);
  }
  assert.equal(typeof await next.reserve(0, 'search'), 'function');
  assert.equal(await next.reserve(0, 'search'), 'monthly');
  assert.equal(await next.reserve(975001), 'monthly');
  assert.equal(typeof await next.reserve(975000), 'function');
});
