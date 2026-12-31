import { openai } from '@ai-sdk/openai';
import { createUIMessageStream, createUIMessageStreamResponse, generateImage } from 'ai';
import { z } from 'zod';

export const maxDuration = 180;

const requestSchema = z.strictObject({
  action: z.literal('generate-image'),
  prompt: z.string().trim().min(1).max(4000),
});

export async function POST(request: Request) {
  const input = requestSchema.safeParse(await request.json().catch(() => null));
  if (!request.headers.get('content-type')?.startsWith('application/json') || !input.success) {
    return Response.json({ message: 'Invalid image request.' }, { status: 400 });
  }
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      writer.write({ type: 'start', messageMetadata: { createdAt: new Date().toISOString() } });
      try {
        const { image } = await generateImage({
          model: openai.image('gpt-image-2.5-flare'),
          prompt: input.data.prompt,
          size: '816x816',
          n: 1,
          maxRetries: 0,
          abortSignal: request.signal,
          providerOptions: { openai: { quality: 'low', outputFormat: 'webp' } },
        });
        writer.write({ type: 'file', mediaType: image.mediaType,
          url: `data:${image.mediaType};base64,${image.base64}` });
      } catch (error) {
        if (request.signal.aborted) return;
        console.error('Image generation failed', error instanceof Error ? error.name : 'unknown');
        writer.write({ type: 'text-start', id: 'error' });
        writer.write({ type: 'text-delta', id: 'error', delta: 'Could not generate this image. Select Create image to try again.' });
        writer.write({ type: 'text-end', id: 'error' });
      }
      writer.write({ type: 'finish' });
    },
  });
  return createUIMessageStreamResponse({ stream });
}
