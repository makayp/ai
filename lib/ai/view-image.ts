import { tool, type UIMessageStreamWriter } from 'ai';
import { z } from 'zod';
import { referenceImage } from './paid-tools';
import { toolFailure } from './failures';

export const viewResult = z.object({
  ticket: z.string().uuid(),
  images: z.array(referenceImage.nullable()).min(1).max(3),
});

// Pause once for the browser. Only a short-lived, single-use ticket and
// selected labels are kept server-side, never the image contents.
export function viewImageTool(writer: UIMessageStreamWriter, available: Set<string>, limit: number,
  issue: (ids: string[]) => Promise<string>) {
  let requested = false;
  const viewImage = tool({
    description: 'Inspect earlier images from this conversation. Request the relevant image IDs together once, before any other tool. Never guess IDs.',
    inputSchema: z.object({ imageIds: z.array(z.string()).min(1).max(limit) }),
    execute: async ({ imageIds }) => {
      const ids = [...new Set(imageIds)];
      if (requested || !ids.every(id => available.has(id))) return toolFailure('Image lookup', 'invalid_reference');
      try {
        const ticket = await issue(ids);
        requested = true;
        writer.write({ type: 'data-viewImage', data: { ids, ticket }, transient: true });
        return { available: true, ids };
      } catch {
        return toolFailure('Image lookup', 'unavailable');
      }
    },
  });
  return { viewImage, requested: () => requested };
}
