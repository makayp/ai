import type { UIMessage, UIMessageStreamWriter } from 'ai';
import type { Effort } from './models';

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
  // Each model call may have several reasoning sections. A new section can
  // start after a tool call, even though the assistant message is the same.
  let thinking: boolean | undefined;
  function setThinking(value: boolean) {
    if (thinking === value) return;
    thinking = value;
    writer.write({ type: 'data-thinking', data: value, transient: true });
  }

  return ({ chunk }: { chunk: { type: string; id?: string; text?: string } }) => {
    if (effort === 'none') return;
    switch (chunk.type) {
      case 'reasoning-start':
        setThinking(true);
        break;
      case 'reasoning-delta':
        if (!chunk.text) return;
        setThinking(true);
        writer.write({
          type: 'data-summary',
          data: (!started || lastSummaryId !== chunk.id ? '\n\n' : '') + chunk.text,
        });
        started = true;
        lastSummaryId = chunk.id;
        break;
      case 'reasoning-end':
      // Some responses skip an explicit end or have no reasoning at all.
      case 'text-start':
      case 'text-delta':
      case 'tool-input-start':
      case 'tool-call':
      case 'finish-step':
        setThinking(false);
        break;
    }
  };
}
