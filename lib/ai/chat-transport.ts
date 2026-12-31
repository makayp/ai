import { readReference } from '../local-images';
import { asksForEdit, priorImages, type ImageLookup } from './image-history';
import { DefaultChatTransport, type UIMessage, type UIMessageChunk } from 'ai';
import { imageRequest } from './image-request';
import { withoutSummaries } from './progress';

// A proxy can close an SSE response cleanly before its finish event. A normal
// user cancel bypasses flush and is handled as an abort by useChat.
export class ChatTransport extends DefaultChatTransport<UIMessage> {
  // Keep one assistant reply and one chat admission across the browser round
  // trip. Resolve against this send's snapshot, never a newly opened chat.
  async sendMessages(options: Parameters<DefaultChatTransport<UIMessage>['sendMessages']>[0]) {
    const stream = await super.sendMessages(options);
    const local = priorImages(options.messages);
    if (!local.size) return stream;
    let lookup: ImageLookup | undefined;
    const resume = async ({ ids, ticket }: ImageLookup) => {
      const images = await Promise.all(ids.map(async id => {
        const file = local.get(id);
        if (!file) return null;
        return readReference(file, options.abortSignal).catch(() => null);
      }));
      options.abortSignal?.throwIfAborted();
      return super.sendMessages({ ...options, body: { ...options.body, view: { ticket, images } } });
    };
    return stream.pipeThrough(new TransformStream<UIMessageChunk, UIMessageChunk>({
      async transform(part, controller) {
        if (part.type === 'data-viewImage') {
          lookup = part.data as ImageLookup;
          return;
        }
        if (part.type === 'error' || part.type === 'abort') lookup = undefined;
        if (part.type === 'finish' && lookup) {
          const next = await resume(lookup);
          const reader = next.getReader();
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value.type !== 'start') controller.enqueue(value);
            }
          } finally {
            reader.releaseLock();
          }
          return;
        }
        controller.enqueue(part);
      },
    }));
  }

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
  prepareSendMessagesRequest: ({ messages, body, id, trigger, messageId }) => {
    const last = messages.at(-1);
    const direct = imageRequest(last, trigger, body?.imageRequest);
    if (direct && (direct.body.reference || !priorImages(messages).size || !asksForEdit(direct.body.prompt))) {
      return direct;
    }
    return {
      body: {
        ...body, id, trigger, messageId,
        messages: withoutSummaries(messages),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    };
  },
});
