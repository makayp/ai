import type { UIMessage, UIMessageStreamWriter } from 'ai';
import type { Effort } from './models';

export type Progress = 'thinking' | 'typing';

export function reasoningSummary(message: UIMessage) {
  return message.parts
    .flatMap(part => part.type === 'data-summary' && typeof part.data === 'string' ? [part.data] : [])
    .join('')
    .trim();
}

// These parts are for display only. Do not resend them on later turns.
export function withoutSummaries(messages: UIMessage[]): UIMessage[] {
  return messages.map(message => ({
    ...message,
    parts: message.parts.filter(part => part.type !== 'data-summary'),
  }));
}

// Retain only the public summary text from OpenAI Responses. Each invocation
// starts a new section so canvas summaries cannot overwrite the chat summary.
export function reportProgress(writer: UIMessageStreamWriter, effort: Effort) {
  let lastSummaryId: string | undefined;
  let started = false;
  let typing = false;
  return ({ chunk }: { chunk: { type: string; id?: string; text?: string } }) => {
    if (!chunk.text) return;
    if (chunk.type === 'reasoning-delta' && effort !== 'none') {
      writer.write({
        type: 'data-summary',
        data: (!started || lastSummaryId !== chunk.id ? '\n\n' : '') + chunk.text,
      });
      started = true;
      lastSummaryId = chunk.id;
      typing = false;
    } else if (chunk.type === 'text-delta' && !typing) {
      writer.write({ type: 'data-typing', data: true, transient: true });
      typing = true;
    }
  };
}
