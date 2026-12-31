import type { UIMessageStreamWriter } from 'ai';
import type { Effort } from './models';

export type Progress = { phase: 'thinking' | 'typing'; summary: string };

// OpenAI Responses reports public summary text through reasoning-delta. Forward
// only this text, transiently, without storing provider metadata in chat history.
export function reportProgress(writer: UIMessageStreamWriter, effort: Effort) {
  let lastSummaryId: string | undefined;
  let typing = false;
  return ({ chunk }: { chunk: { type: string; id?: string; text?: string } }) => {
    if (!chunk.text) return;
    if (chunk.type === 'reasoning-delta' && effort !== 'none') {
      const separate = lastSummaryId && lastSummaryId !== chunk.id;
      writer.write({
        type: 'data-summary',
        data: (separate ? '\n\n' : '') + chunk.text,
        transient: true,
      });
      lastSummaryId = chunk.id;
      typing = false;
    } else if (chunk.type === 'text-delta' && !typing) {
      writer.write({ type: 'data-typing', data: true, transient: true });
      typing = true;
    }
  };
}
