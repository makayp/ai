// The URL carries an opaque identifier. Only the AIPro tab that received the
// portfolio form has the matching message. Plain links are always drafts.
export const LAUNCH_KEY = 'aipro:pending-launch';
export const LAUNCH_TTL = 60_000;
export const MAX_LAUNCH_LENGTH = 1600;

export function launchText(value: unknown) {
  if (typeof value !== 'string') return;
  const text = value.replace(/\r\n?/g, '\n').trim();
  if (text && text.length <= MAX_LAUNCH_LENGTH) return text;
}

export function takeLaunch(
  url: URL,
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
  now = Date.now()
) {
  const hash = new URLSearchParams(url.hash.slice(1));
  if (hash.has('start')) {
    const raw = storage.getItem(LAUNCH_KEY);
    if (!raw) return;
    const item = JSON.parse(raw);
    if (!item || !item.id || item.id !== hash.get('start')) return;
    storage.removeItem(LAUNCH_KEY);
    const text = launchText(item.text);
    if (text && Number.isFinite(item.expires) && item.expires > now) {
      return { text, send: true };
    }
    return;
  }

  const text = launchText(hash.get('prompt') ?? url.searchParams.get('prompt'));
  if (text) return { text, send: false };
}
