This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Model and reasoning

AIPro uses Vercel AI SDK 7 with OpenAI's Responses API and `gpt-6-luna`. Use Node.js 22 or later and install the pinned dependencies with `npm ci`.

Use the reasoning menu to choose Instant, Low (default), Medium or High. The selected effort applies to the next message, regeneration and any artifact it creates. The browser remembers the selection. Higher effort can increase latency and token use. An artifact uses a separate model call.

## Image generation

Select **Create image** beside the attachment button and send a standalone text description of up to 4,000 characters. The selection resets after one submission. Only the prompt goes to the Images API. The server requests one low-quality 816 × 816 WebP from GPT Image 2.5 Flare with automatic retries disabled. The image endpoint shares the existing API rate limits and requires access to this model on the configured OpenAI project.

Generated images are downloadable and saved with local chat history. Later chat requests omit image bytes. Luna has no image generation tool.

## Local chat history

AIPro saves conversations in IndexedDB in the current browser profile. Use the sidebar button beside AIPRO to search titles, reopen a conversation or delete it. History docks on desktop and opens as a drawer on narrower screens. A saved chat URL only opens in the same browser profile and origin. For example, localhost and 127.0.0.1 have separate histories.

Consecutive reasoning paragraphs share one collapsible summary. Its heading follows the latest complete title while streaming and returns to “Reasoning summary” when the section ends. The first section opens automatically and collapses when it ends. Sections after answer text or an artifact start collapsed. Each can be toggled independently during streaming or when reopening the chat. Summaries are excluded from follow-up requests.

After reopening a chat, select an artifact card to view its saved content. A new chat starts separately. Drafts use local storage. Closing a chat during generation stops the request and preserves the latest available partial response. Abrupt browser exits may lose the last streaming changes.

Drag the divider between chat and canvas, or focus it and use the left and right arrow keys. Double-click or press Enter to restore the 55% canvas width. The browser remembers the desktop sidebar and split preferences. On phones, the canvas opens full screen.

History is not synced between devices. Anyone using the same browser profile can see it. Clearing site data removes saved conversations and drafts. Sending a message still sends its conversation context to the configured AI service. File attachments retain their existing upload URLs, and deleting a conversation does not delete previously uploaded files.

Run `npm test` for the storage regression tests.

## Getting Started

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
