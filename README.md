This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Start a chat from the portfolio

Submitting a form from a trusted origin opens a fresh AIPro chat and automatically sends its text once. Set `AIPRO_PORTFOLIO_ORIGINS` to a comma-separated list of exact portfolio origins including the scheme and any port, without paths or trailing slashes. Local `next dev` also accepts `http://127.0.0.1:3086` and `http://localhost:3086`. The portfolio must allow the browser to send the Origin header on the form POST.

```html
<form action="http://127.0.0.1:3000/start" method="post">
  <textarea name="message" maxlength="1600" required></textarea>
  <button type="submit">Send to AIPro</button>
</form>
```

Use the AIPro HTTPS origin for deployment. The response is non-cacheable and stores the message in the receiving tab for a one-time launch. The `/#start=<id>` URL carries only a random ID. AIPro clears the URL and consumes the entry before submitting through the normal chat transport. Entries are accepted for 60 seconds. A reload or copied launch URL cannot repeat a send. Normal chat history, tools, reasoning settings and quotas apply.

To share an editable draft, use `/#prompt=Hello%20there` with a URL-encoded prompt. The `?prompt=` form also works but sends the text to the web server. Both require Send. Existing `/chat/<id>` and legacy `?chat=<id>` conversations keep their own content.

## Model and reasoning

AIPro uses Vercel AI SDK 7 with OpenAI's Responses API and `gpt-6-luna`. Use Node.js 22 or later and install the pinned dependencies with `npm ci`.

Use the reasoning menu to choose Instant, Low (default), Medium or High. The selected effort applies to the next message, regeneration and any artifact it creates. The browser remembers the selection. Higher effort can increase latency and token use. An artifact uses a separate model call.

## Time, prompt caching and failure handling

OpenAI Responses requests set `store: false` for Luna chat, canvas generation and optional hosted search. This disables storing retrievable Responses. Provider abuse monitoring and prompt caching have separate retention policies. The Images API is separate.

Chat and canvas use 30-minute cache breakpoints on the last two available user text turns. The server appends the request time and validated browser time zone to the latest user message after its breakpoint. This context is excluded from the visible transcript and local history. The usage estimate counts cache reads at 0.1× and default writes at 1.25× Luna input rates.

When a tool fails, Luna gets a safe reason and a local retry time if known. Its next step is text only. When the request itself fails, the client shows one inline notice and preserves partial output. Automatic retries are disabled.

## Image generation

Ask Luna directly for an image or select **Create image** for a single request of up to 4,000 characters. Clear image requests include short subject changes immediately after a generated image, and confirmations of an image just discussed. The language check is conservative and English-based. Use the button for other phrasing. Attach one reference image for an edit. Both paths use one low-quality 816 × 816 WebP from GPT Image 2.5 Flare with no automatic retries.

New attachments stay in the browser until sent. The composer accepts up to three JPEG, PNG or WebP inputs of at most 5 MiB each and reduces large inputs to at most 1,600 pixels per side and 750 KB each. Requests over 4.3 MB are rejected locally. Paste images directly into the composer or choose **Add to chat** on an image to attach it without switching to image generation.

Luna gets labels for earlier uploads and generated images in the open chat. When a question depends on them, `viewImage` asks the browser for selected images. Up to three images can be viewed together, including current attachments. An edit uses one reference. The selected bytes go to OpenAI for processing. If an older public attachment is unavailable, attach it again.

A lookup continues the same chat turn with a second HTTP request. Redis holds a one-use ticket for up to two minutes with the requested IDs and a digest of the turn. Both calls count toward the middleware request limits and model spending, but the turn uses one daily chat allowance. Edits still use the image allowance.

Generated images stay inline until selected. Hover over the pencil or focus it with the keyboard to show Add to chat, Copy and Download. Touch devices show all four controls. In the canvas, click the image to toggle zoom, drag to pan, or double-tap and pinch on touchscreens. **Edit image** attaches that version to the composer. Sending the edit generates a new version in the same chat. The version arrows switch between related images, including after a reload.

Add to chat and Edit image keep the canvas open and reveal the composer. On desktop, **Full screen** expands any canvas across the app. Press Escape to return to the split view. Website previews keep their state as the layout changes. On mobile the canvas already uses the full viewport.

## Local development without Redis

Set `DISABLE_REDIS=true` in `.env.local` to test on localhost or a loopback IP with `next dev`. This skips Redis, the per-minute request limit and all daily limits. Image lookups still use single-use tickets. The spending and monthly search guards use a separate in-memory count for the running dev process and reset on restart. Provider calls are still billed. Set the flag to `false` or remove it to use Redis again. Production builds and non-loopback hosts always use Redis.

## Usage controls

Daily counters use UTC and apply in order to a signed browser cookie, a hashed IP address and the whole app. Both image paths share the same allowance. The original IP middleware still applies across endpoints.

| Resource | Browser | IP | Global |
| --- | ---: | ---: | ---: |
| CHAT | 30 | 100 | 500 |
| IMAGE | 3 | 8 | 30 |
| SEARCH | 5 | 15 | 30 |

Override limits with variables of the form `IMAGE_GLOBAL_DAILY`, `CHAT_USER_DAILY` or `SEARCH_IP_DAILY`. Set `AIPRO_COOKIE_SECRET` to a private random secret or allow the app to initialize one in Redis. Only trust forwarded IP headers from the deployment proxy. Clearing cookies resets browser identity.

`MONTHLY_BUDGET_USD` defaults to 10. Redis atomically reserves estimated costs before calls and reconciles reported usage in microdollars. Luna chat steps and artifact calls, search charges and image requests share one UTC calendar month. Missing usage, cancellation or failed settlement can leave the full reservation in place. Calls may pause early when the remaining balance cannot cover a reservation. This app estimate excludes other clients, charges before rollout and infrastructure costs. Review provider pricing when changing models.

## Web search

Set `TAVILY_API_KEY` in `.env.local` for development and in the deployment environment for production. All search credentials stay on the server. Choose a provider with `SEARCH_PROVIDER` and restart the app after changes.

| Value | Credential | How it works |
| --- | --- | --- |
| `tavily` (default) | `TAVILY_API_KEY` | One Basic search, up to five snippets with URLs, no extra model call |
| `brave` | `BRAVE_SEARCH_API_KEY` | Brave Web Search, budgeted at $0.005 per call |
| `openai` | `OPENAI_API_KEY` | One hosted search plus a separate metered Luna request |

The global caps are `SEARCH_GLOBAL_DAILY=30` and `SEARCH_GLOBAL_MONTHLY=1000`, shared across providers. Each attempted provider request takes one slot, including failed requests. Missing configuration disables search without spending a slot. There is no automatic paid fallback. Raw search results are excluded from saved chats and follow-up requests. Luna’s answer and citations remain.

The budget assumes a dedicated Tavily free allowance. Disable paid overages in Tavily and account for other apps using the same account. Luna tokens for reading results and writing replies still count toward the app budget.

## Local chat history

AIPro saves conversations in IndexedDB in the current browser profile. Use the sidebar button beside AIPRO to search titles, reopen a conversation or delete it. History docks on desktop and opens as a drawer on narrower screens. A saved chat URL only opens in the same browser profile and origin. For example, localhost and 127.0.0.1 have separate histories.

Consecutive reasoning paragraphs share one collapsible summary. Its heading follows the latest complete title while streaming and returns to “Reasoning summary” when the section ends. The first section opens automatically and collapses when it ends. Sections after answer text or an artifact start collapsed. Each can be toggled independently during streaming or when reopening the chat. Summaries are excluded from follow-up requests.

Saved chats have routes at `/chat/[id]`. Older `/?chat=[id]` links redirect to the same conversation. Switching chats in one tab keeps unfinished replies and artifacts streaming in the background. A pulsing blue dot marks active requests. A solid blue dot marks a background reply that finished while another chat was open. It stays until you open that chat, including across reloads. Reopen a chat to follow its progress or stop it. Deleting a chat cancels its active request. Background saves keep the sidebar ordered by when you sent each message.

Select an artifact card to reopen saved content. Drafts use local storage. Reloading or closing the tab interrupts active requests. AIPro periodically saves partial replies, but it does not reconnect after reload or recover unsaved changes.

Drag the divider between chat and canvas, or focus it and use the left and right arrow keys. Double-click or press Enter to restore the 55% canvas width. The browser remembers the desktop sidebar and split preferences. On phones, the canvas opens full screen.

History is not synced between devices. Anyone using the same browser profile can see it. Clearing site data removes saved conversations and drafts. Sending a message still sends its conversation context to the configured AI service. New image data is stored as binary Blobs in the images store and removed with its chat. Older public attachment URLs still work and deleting a local chat leaves those legacy remote files untouched. Download important images separately in case browser storage is cleared or evicted.

Run `npm test` for the storage regression tests.

## Getting Started

For a fresh checkout, copy [`.env.example`](.env.example) to `.env.local` and fill in the OpenAI, Redis and selected search provider credentials. If you already have a local file, copy only the settings you need.

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
