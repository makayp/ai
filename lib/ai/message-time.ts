import type { UIMessage } from 'ai';

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const calendar = new Intl.DateTimeFormat(undefined, {
  weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
});

// SDK 4 saved Date objects. New messages use ISO strings, including after reload.
export function messageDate(message: UIMessage) {
  const metadata = message.metadata;
  if (!metadata || typeof metadata !== 'object' || !('createdAt' in metadata)) return;
  const value = metadata.createdAt;
  if (!(value instanceof Date) && typeof value !== 'string' && typeof value !== 'number') return;
  const date = new Date(value);
  if (Number.isFinite(date.getTime())) return date;
}

export function dayKey(date: Date) {
  // Use local calendar fields, not the UTC date portion of an ISO timestamp.
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(n => String(n).padStart(2, '0')).join('-');
}

export const formatTime = (date: Date) => clock.format(date);
export const formatDay = (date: Date) => calendar.format(date);
