import { LAUNCH_KEY, LAUNCH_TTL, launchText } from '@/lib/ai/chat-launch';

function allowedOrigin(origin: string | null) {
  if (!origin || origin === 'null') return false;
  if (process.env.NODE_ENV === 'development' &&
    ['http://127.0.0.1:3086', 'http://localhost:3086'].includes(origin)) return true;
  return process.env.AIPRO_PORTFOLIO_ORIGINS?.split(',').some(value => value.trim() === origin);
}

// A top-level form navigation puts the one-use launch in AIPro's own tab
// storage. No cross-origin storage access, persistent prompt store or CORS.
export async function POST(request: Request) {
  if (!allowedOrigin(request.headers.get('origin'))) {
    return new Response('Open AIPro from the portfolio to send a message.', { status: 403 });
  }
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
    return new Response('Expected a message form.', { status: 415 });
  }
  if (Number(request.headers.get('content-length')) > 20_000) {
    return new Response('Message too long.', { status: 413 });
  }
  const form = new URLSearchParams(await request.text());
  const text = launchText(form.get('message'));
  if (!text || form.getAll('message').length !== 1) {
    return new Response('Enter a message of up to 1,600 characters.', { status: 400 });
  }

  const id = crypto.randomUUID();
  const nonce = crypto.randomUUID();
  // Encode as data, never interpolate user text into executable JavaScript.
  const data = JSON.stringify({ id, text }).replaceAll('<', '\\u003c');
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<title>Opening AIPro</title><p>Opening AIPro…</p>
<script type="application/json" id="launch">${data}</script>
<script nonce="${nonce}">
  try {
    const entry = JSON.parse(document.getElementById('launch').textContent);
    entry.expires = Date.now() + ${LAUNCH_TTL};
    sessionStorage.setItem('${LAUNCH_KEY}', JSON.stringify(entry));
    location.replace('/#start=' + entry.id);
  } catch {
    document.querySelector('p').textContent = 'Could not open your message. Allow site storage and try again.';
  }
</script></html>`, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'`,
    },
  });
}
