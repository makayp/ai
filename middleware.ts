import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { redisDisabled } from '@/lib/redis-mode';
import { checkRateLimit } from '@/lib/rate-limiter';

export async function middleware(req: NextRequest) {
  if (redisDisabled(req)) return NextResponse.next();

  const identifier = 'api';
  const ip = req.headers.get('x-forwarded-for') || identifier;

  const { minuteRes, dailyRes, error } = await checkRateLimit({ userId: ip });

  if (error) return NextResponse.json({ code: 'unavailable' }, { status: 503 });

  if (dailyRes && !dailyRes.success) {
    return NextResponse.json({ code: 'dailyRequests', resetAt: dailyRes.reset }, { status: 429 });
  }

  if (minuteRes && !minuteRes.success) {
    return NextResponse.json({ code: 'minute', resetAt: minuteRes.reset }, { status: 429 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};
