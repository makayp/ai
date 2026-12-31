import { createUIMessageStream, createUIMessageStreamResponse } from 'ai';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { imagePrompt, referenceImage, renderImage } from '@/lib/ai/paid-tools';
import { usageFor, type Reserve } from '@/lib/usage';

export const maxDuration = 180;

const requestSchema = z.strictObject({
  action: z.literal('generate-image'),
  prompt: imagePrompt,
  reference: referenceImage.optional(),
});

export async function POST(request: NextRequest) {
  const input = requestSchema.safeParse(await request.json().catch(() => null));
  if (!request.headers.get('content-type')?.startsWith('application/json') || !input.success) {
    return Response.json({ message: 'Invalid image request.' }, { status: 400 });
  }
  const { reserve, headers } = await usageFor(request);
  return imageResponse(input.data, reserve, request.signal, headers);
}

function imageResponse(data: z.infer<typeof requestSchema>, reserve: Reserve, signal: AbortSignal, headers: HeadersInit) {
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      writer.write({ type: 'start', messageMetadata: { createdAt: new Date().toISOString() } });
      const result = await renderImage(writer, reserve, data.prompt, signal, data.reference);
      if (!result.available && !signal.aborted) {
        writer.write({ type: 'text-start', id: 'error' });
        writer.write({ type: 'text-delta', id: 'error', delta: 'Image generation is currently unavailable. Please try again later.' });
        writer.write({ type: 'text-end', id: 'error' });
      }
      writer.write({ type: 'finish' });
    },
  });
  return createUIMessageStreamResponse({ stream, headers });
}
