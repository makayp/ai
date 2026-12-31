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

// The leading summary opens while streaming. A summary that follows another
// section, an answer or a tool stays compact, even if that tool is a canvas.
export function isLeadingSummary(parts: UIMessage['parts'], index: number) {
  return parts.slice(0, index).every(part =>
    part.type === 'step-start' ||
    ((part.type === 'reasoning' || part.type === 'text') && !part.text.trim())
  );
}

// Both the old data-summary and the new per-section parts are display only.
export function withoutSummaries(messages: UIMessage[]): UIMessage[] {
  return messages.map(message => ({
    ...message,
    parts: message.parts.filter(part =>
      part.type !== 'reasoning' && part.type !== 'data-summary'
    ),
  }));
}

// Forward only OpenAI's public summary text, without provider metadata. The
// SDK appends each start to the current position and updates that part by ID.
export function reportProgress(writer: UIMessageStreamWriter, effort: Effort) {
  let active: { source?: string; id: string } | undefined;

  function finish() {
    if (!active) return;
    writer.write({ type: 'reasoning-end', id: active.id });
    active = undefined;
  }

  function begin(source?: string) {
    if (active && (!source || active.source === source)) return active.id;
    finish();
    // Nested artifact calls may use the same upstream IDs as the outer call.
    const id = crypto.randomUUID();
    active = { source, id };
    writer.write({ type: 'reasoning-start', id });
    return id;
  }

  return ({ chunk }: { chunk: { type: string; id?: string; text?: string } }) => {
    if (effort === 'none') return;
    switch (chunk.type) {
      case 'reasoning-start':
        begin(chunk.id);
        break;
      case 'reasoning-delta':
        if (chunk.text) {
          writer.write({ type: 'reasoning-delta', id: begin(chunk.id), delta: chunk.text });
        }
        break;
      case 'reasoning-end':
        if (!chunk.id || active?.source === chunk.id) finish();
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
