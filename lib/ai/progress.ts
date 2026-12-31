import type { UIMessage, UIMessageStreamWriter } from 'ai';
import type { Effort } from './models';

// Only complete, paragraph-leading bold headings can replace the live label.
// A heading split across deltas keeps the previous title until the closing mark.
export function summaryTitle(text: string) {
  const headings = /(?:^|\n)[ \t]*(?:#{1,6}[ \t]+)?(\*\*|__)([^\n]+?)\1/g;
  let title = '';
  for (const match of text.matchAll(headings)) {
    const heading = match[2].trim().replace(/:$/, '').trim();
    if (heading) title = heading;
  }
  return title;
}

// Older chats and separate model calls can emit several parts for a single
// visible section. Combine them for display without changing saved messages.
export function assistantDisplayParts(parts: UIMessage['parts']) {
  const result: UIMessage['parts'] = [];
  for (const part of parts) {
    if (part.type === 'tool-createArtifact' || (part.type === 'text' && part.text.trim())) {
      result.push(part);
      continue;
    }
    const summary = part.type === 'data-summary' && typeof part.data === 'string'
      ? { type: 'reasoning' as const, text: part.data, state: 'done' as const }
      : part;
    if (summary.type !== 'reasoning') continue;

    const previous = result.at(-1);
    if (previous?.type === 'reasoning') {
      result[result.length - 1] = {
        ...previous,
        text: [previous.text, summary.text].filter(Boolean).join('\n\n'),
        state: summary.state,
      };
    } else {
      result.push(summary);
    }
  }
  return result;
}

// Both the old data-summary and the new per-section parts are display only.
export function withoutSummaries(messages: UIMessage[]): UIMessage[] {
  let number = 0;
  return messages.map((message, index) => ({
    ...message,
    parts: message.parts.filter(part =>
      !['reasoning', 'data-summary', 'tool-searchWeb', 'tool-generateImage', 'tool-viewImage'].includes(part.type)
    ).map(part => {
      if (part.type !== 'file' || (message.role === 'user' && index === messages.length - 1)) return part;
      if (!part.mediaType.startsWith('image/')) return { type: 'text' as const, text: '[File omitted]' };
      return {
        type: 'data-imageRef' as const, id: 'img' + (++number),
        data: message.role === 'user' ? part.filename?.slice(0, 100) ?? '' : '',
      };
    }),
  })).filter(message => message.role !== 'assistant' || message.parts.some(part => part.type !== 'step-start'));
}

// Forward only OpenAI's public summary text, without provider metadata. The
// SDK appends each start to the current position and updates that part by ID.
export function reportProgress(writer: UIMessageStreamWriter, effort: Effort) {
  let active: { source?: string; id: string; hasText: boolean; paragraphEnded: boolean } | undefined;

  function finish() {
    if (!active) return;
    writer.write({ type: 'reasoning-end', id: active.id });
    active = undefined;
  }

  function begin() {
    if (!active) {
      // Nested artifact calls may use the same upstream IDs as the outer call.
      active = { id: crypto.randomUUID(), hasText: false, paragraphEnded: false };
      writer.write({ type: 'reasoning-start', id: active.id });
    }
    return active;
  }

  return ({ chunk }: { chunk: { type: string; id?: string; text?: string } }) => {
    if (effort === 'none') return;
    switch (chunk.type) {
      case 'reasoning-start':
        begin();
        break;
      case 'reasoning-delta':
        if (chunk.text) {
          const section = begin();
          const newParagraph = section.paragraphEnded || section.source !== chunk.id;
          const separator = section.hasText && newParagraph ? '\n\n' : '';
          writer.write({ type: 'reasoning-delta', id: section.id, delta: separator + chunk.text });
          section.source = chunk.id;
          section.hasText = true;
          section.paragraphEnded = false;
        }
        break;
      case 'reasoning-end':
        // OpenAI ends each paragraph separately. Wait for the next kind of
        // output before closing the section so its toggle never resets mid-run.
        if (active) active.paragraphEnded = true;
        break;
      case 'text-start':
      case 'text-delta':
      case 'tool-input-start':
      case 'tool-call':
      case 'finish-step':
      case 'finish':
        finish();
        break;
    }
  };
}
