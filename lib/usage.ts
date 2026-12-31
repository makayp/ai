import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { redisDisabled } from './redis-mode';
import { BudgetReached } from './ai/failures';
import { Redis } from '@upstash/redis';
import type { NextRequest } from 'next/server';
import type { LanguageModelMiddleware } from 'ai';

type Resource = 'chat' | 'image' | 'search';
const defaults = { chat: [30, 100, 500], image: [3, 8, 30], search: [5, 15, 30] };
const prefix = 'aipro:{usage}:';
const cookie = 'aipro-visitor';

function setting(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

export async function visitor(req: NextRequest, redis: Redis) {
  let secret = process.env.AIPRO_COOKIE_SECRET;
  if (!secret) {
    const key = prefix + 'cookie-secret';
    secret = await redis.get<string>(key) ?? undefined;
    if (!secret) {
      await redis.set(key, randomUUID(), { nx: true });
      secret = await redis.get<string>(key) ?? undefined;
    }
  }
  if (!secret) throw new Error('Visitor identity unavailable');
  const sign = (value: string) => createHmac('sha256', secret).update(value).digest('hex');
  const [candidate, signature] = (req.cookies.get(cookie)?.value ?? '').split('.');
  const valid = /^[a-f0-9-]{36}$/.test(candidate) && /^[a-f0-9]{64}$/.test(signature) &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(sign(candidate)));
  const user = valid ? candidate : randomUUID();
  const address = (req.headers.get('x-vercel-forwarded-for') ?? req.headers.get('x-forwarded-for') ?? 'local').split(',')[0].trim();
  const ip = sign('ip:' + address);
  const header = `${cookie}=${user}.${sign(user)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${req.nextUrl.protocol === 'https:' ? '; Secure' : ''}`;
  return { user, ip, header };
}

// All checks and the debit share one Redis operation. Amounts are integer micro-USD.
const reserveScript = `
for i=1,#KEYS-1 do
  if tonumber(redis.call('GET',KEYS[i]) or 0) >= tonumber(ARGV[i]) then return i == 4 and -1 or 0 end
end
local amount = tonumber(ARGV[#KEYS])
if tonumber(redis.call('GET',KEYS[#KEYS]) or 0)+math.max(1,amount) > tonumber(ARGV[#KEYS+1]) then return -1 end
for i=1,#KEYS-1 do
  redis.call('INCR',KEYS[i])
  redis.call('EXPIRE',KEYS[i],i == 4 and 3456000 or 172800)
end
redis.call('INCRBY',KEYS[#KEYS],amount)
redis.call('EXPIRE',KEYS[#KEYS],3456000)
return 1`;

export function ledger(redis: Redis, user: string, ip: string, namespace = prefix) {
  return async (amount: number, resource?: Resource) => {
    const date = new Date().toISOString().slice(0, 10);
    const monthly = namespace + date.slice(0, 7);
    const daily = namespace + date + ':' + resource + ':';
    const keys = resource ? [daily + 'user:' + user, daily + 'ip:' + ip, daily + 'global'] : [];
    const limits = resource ? ['USER','IP','GLOBAL'].map((scope, i) =>
      Math.floor(setting(`${resource.toUpperCase()}_${scope}_DAILY`, defaults[resource][i]))) : [];
    // The first three counters are daily. A fourth, when present, spans the UTC month.
    if (resource === 'search') {
      keys.push(monthly + ':search:global');
      limits.push(Math.floor(setting('SEARCH_GLOBAL_MONTHLY', 1000)));
    }
    const cap = Math.floor(setting('MONTHLY_BUDGET_USD', 10) * 1_000_000);
    const result = await redis.eval<number[], number>(reserveScript, [...keys, monthly], [...limits, amount, cap]);
    if (result !== 1) return result === 0 ? 'daily' : 'monthly';
    // Missing usage or an interrupted call keeps its reservation.
    return async (used: number) => {
      const refund = amount - Math.ceil(used);
      if (refund) await redis.incrby(monthly, -refund).catch(() => console.error('Usage settlement failed'));
    };
  };
}
export type Reserve = ReturnType<typeof ledger>;

type LocalUsage = {
  month: string;
  spent: number;
  searches: number;
  views: Map<string, { turn: string; ids: string[]; expires: number }>;
};

// Dev route modules may be recompiled independently. Share one budget and
// ticket registry across hot reloads for the life of this Node process.
function localUsage(req: NextRequest) {
  const runtime = globalThis as typeof globalThis & { aiproLocalUsage?: LocalUsage };
  const state: LocalUsage = runtime.aiproLocalUsage ??= { month: '', spent: 0, searches: 0, views: new Map() };
  const user = req.cookies.get('aipro-dev-visitor')?.value || randomUUID();
  const reserve: Reserve = async (amount, resource) => {
    const month = new Date().toISOString().slice(0, 7);
    if (state.month !== month) {
      state.month = month;
      state.spent = state.searches = 0;
    }
    if (state.spent + Math.max(1, amount) > setting('MONTHLY_BUDGET_USD', 10) * 1_000_000) return 'monthly';
    if (resource === 'search') {
      if (state.searches >= setting('SEARCH_GLOBAL_MONTHLY', 1000)) return 'monthly';
      state.searches++;
    }
    state.spent += amount;
    return async used => {
      if (state.month === month) state.spent += Math.ceil(used) - amount;
    };
  };

  for (const [key, view] of state.views) {
    if (view.expires <= Date.now()) state.views.delete(key);
  }
  return {
    reserve,
    headers: { 'Set-Cookie': `aipro-dev-visitor=${user}; Path=/; HttpOnly; SameSite=Lax` },
    async issueView(turn: string, ids: string[]) {
      const ticket = randomUUID();
      state.views.set(user + ':' + ticket, { turn, ids, expires: Date.now() + 120000 });
      return ticket;
    },
    async consumeView(turn: string, ticket: string) {
      const key = user + ':' + ticket;
      const view = state.views.get(key);
      state.views.delete(key);
      return view?.turn === turn && view.expires > Date.now() ? view.ids : undefined;
    },
  };
}

export async function usageFor(req: NextRequest) {
  if (redisDisabled(req)) return localUsage(req);
  const redis = Redis.fromEnv({ retry: false });
  const { user, ip, header } = await visitor(req, redis);
  const key = (ticket: string) => prefix + 'view:' + user + ':' + ticket;
  return {
    reserve: ledger(redis, user, ip),
    headers: { 'Set-Cookie': header },
    async issueView(turn: string, ids: string[]) {
      const ticket = randomUUID();
      await redis.set(key(ticket), { turn, ids }, { ex: 120 });
      return ticket;
    },
    async consumeView(turn: string, ticket: string) {
      const record = await redis.getdel<{ turn: string; ids: string[] }>(key(ticket));
      return record?.turn === turn ? record.ids : undefined;
    },
  };
}

// Luna standard pricing. Reserve the full context and output ceiling for each
// provider call, including nested artifacts and later orchestration steps.
export function lunaCost(input: number, output: number, read = 0, written = 0) {
  const long = input > 272000;
  const uncached = Math.max(0, input - read - written);
  return (uncached + read * 0.1 + written * 1.25) * (long ? 0.2 : 0.1) + output * (long ? 0.75 : 0.5);
}

export function meterLuna(reserve: Reserve): LanguageModelMiddleware {
  return {
    specificationVersion: 'v4',
    async wrapStream({ doStream, params }) {
      const settle = await reserve(Math.ceil(lunaCost(1050000, params.maxOutputTokens ?? 128000, 0, 1050000)));
      if (typeof settle !== 'function') throw new BudgetReached();
      const result = await doStream();
      return { ...result, stream: result.stream.pipeThrough(new TransformStream({
        async transform(chunk, controller) {
          if (chunk.type === 'finish') {
            const { inputTokens, outputTokens } = chunk.usage;
            if (inputTokens.total != null && outputTokens.total != null) {
              await settle(lunaCost(inputTokens.total, outputTokens.total, inputTokens.cacheRead, inputTokens.cacheWrite));
            }
          }
          controller.enqueue(chunk);
        },
      })) };
    },
  };
}
