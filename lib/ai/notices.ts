// Only these codes cross the boundary into the UI. Provider error bodies can
// contain request details and should never become the displayed message.
export const notices = {
  minute: 'Too many requests in a short time.',
  daily: 'Daily chat limit reached.',
  dailyRequests: 'Daily request limit reached.',
  dailyImages: 'Daily image limit reached.',
  monthly: 'Monthly AI budget reached.',
  busy: 'The AI service is busy.',
  offline: 'The connection was interrupted.',
  unavailable: 'The service is temporarily unavailable.',
  tooLarge: 'This message is too large.',
  invalid: 'This message could not be processed.',
  interrupted: 'The reply stopped early.',
  failed: 'The reply couldn’t start.',
  image: 'The image couldn’t be created.',
};
export type Notice = { code: keyof typeof notices; resetAt?: number };

export function nextReset(period: 'daily' | 'monthly', now = new Date()) {
  const day = period === 'daily';
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + (day ? 0 : 1), day ? now.getUTCDate() + 1 : 1);
}

export function localTime(at: number, timeZone?: string) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric',
    minute: '2-digit', second: '2-digit', timeZoneName: 'short',
  }).format(at);
}

function isCode(code: unknown): code is Notice['code'] {
  return typeof code === 'string' && Object.hasOwn(notices, code);
}

export function parseNotice(error: Error, partial = false, image = false): Notice {
  try {
    const { code, resetAt } = JSON.parse(error.message);
    if (isCode(code)) {
      const reset = Number.isFinite(resetAt) && Number.isFinite(new Date(resetAt).getTime()) ? resetAt : undefined;
      return { code: partial && code === 'failed' ? 'interrupted' : code, resetAt: reset };
    }
  } catch { /* A disconnected stream may have no structured error. */ }
  if (partial) return { code: 'interrupted' };
  if (/network|failed to fetch|load failed|offline/i.test(error.message)) return { code: 'offline' };
  return { code: image ? 'image' : 'failed' };
}
