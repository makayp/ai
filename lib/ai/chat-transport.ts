import { DefaultChatTransport, type UIMessage, type UIMessageChunk } from 'ai';
import { imageRequest } from './image-request';
import { withoutSummaries } from './progress';

// A proxy can close an SSE response cleanly before its finish event. A normal
// user cancel bypasses flush and is handled as an abort by useChat.
export class ChatTransport extends DefaultChatTransport<UIMessage> {
  protected processResponseStream(stream: ReadableStream<Uint8Array>) {
    let ended = false;
    return super.processResponseStream(stream).pipeThrough(new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(part, controller) {
        if (part.type === 'finish') {
          if (part.finishReason === 'interrupted' || part.finishReason === 'error') {
            throw new Error(JSON.stringify({ code: 'failed' }));
          }
          ended = true;
        }
        if (part.type === 'abort' || part.type === 'error') ended = true;
        controller.enqueue(part);
      },
      flush() {
        if (!ended) throw new Error(JSON.stringify({ code: 'failed' }));
      },
    }));
  }
}

export const transport = new ChatTransport({
  fetch: async (url, init) => {
    if (typeof init?.body === 'string' && new Blob([init.body]).size > 4_300_000) {
      throw new Error(JSON.stringify({ code: 'tooLarge' }));
    }
    const response = await fetch(url, init);
    if (!response.ok) {
      const fallback = response.status === 413 ? 'tooLarge' : response.status === 429 ? 'busy'
        : response.status >= 500 ? 'unavailable' : 'invalid';
      const body = await response.json().catch(() => null);
      throw new Error(JSON.stringify({ code: body?.code ?? fallback, resetAt: body?.resetAt }));
    }
    return response;
  },
  prepareSendMessagesRequest: ({ messages, body, id, trigger, messageId }) =>
    imageRequest(messages.at(-1), trigger, body?.imageRequest) ?? {
      body: {
        ...body, id, trigger, messageId,
        messages: withoutSummaries(messages),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    },
});
