import type { NextRequest } from 'next/server';

// Shared by Edge middleware and Node routes. Never bypass on a deployed build.
export function redisDisabled(req: NextRequest) {
  return process.env.NODE_ENV === 'development' && process.env.DISABLE_REDIS === 'true' &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.get('host') ?? req.nextUrl.host);
}
