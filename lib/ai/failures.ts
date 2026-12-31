import { APICallError, RetryError } from 'ai';
import { localTime, nextReset, type Notice } from './notices';

export class BudgetReached extends Error {}
export class ProviderBusy extends Error {
  constructor(readonly retryAfter?: string | null) { super('Provider busy'); }
}

export function failure(error: unknown): Notice {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  if (cause instanceof BudgetReached) return { code: 'monthly', resetAt: nextReset('monthly') };
  const api = APICallError.isInstance(cause) ? cause : undefined;
  if (cause instanceof ProviderBusy || api?.statusCode === 429) {
    const after = cause instanceof ProviderBusy ? cause.retryAfter : api?.responseHeaders?.['retry-after'];
    const resetAt = after && /^\d+$/.test(after) ? Date.now() + Number(after) * 1000 : Date.parse(after ?? '');
    return resetAt > Date.now() && Number.isFinite(new Date(resetAt).getTime())
      ? { code: 'busy', resetAt } : { code: 'busy' };
  }
  if (api?.statusCode === 413) return { code: 'tooLarge' };
  if (api?.statusCode === 400) return { code: 'invalid' };
  if (api || (cause instanceof Error && cause.name === 'TimeoutError')) return { code: 'unavailable' };
  return { code: 'failed' };
}

export function toolFailure(resource: string, reason: string, timeZone = 'UTC', error?: unknown) {
  const detail = failure(error);
  const resetAt = reason === 'daily' || reason === 'monthly' ? nextReset(reason) : detail.resetAt;
  return {
    available: false as const,
    reason: detail.code === 'monthly' ? 'monthly' : detail.code === 'busy' ? 'busy' : reason,
    ...(resetAt && { resetAt: new Date(resetAt).toISOString(), retryAfterLocal: localTime(resetAt, timeZone) }),
    message: resource + ' is currently unavailable. Do not retry this turn.' +
      (resetAt ? ' Give the local retry time.' : ' No reset time is known.'),
  };
}
