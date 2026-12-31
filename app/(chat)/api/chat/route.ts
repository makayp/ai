import {
  APICallError,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  RetryError,
  safeValidateUIMessages,
  smoothStream,
  streamText,
} from 'ai';
import { openai } from '@ai-sdk/openai';
import { NextRequest, NextResponse } from 'next/server';
import { artifactsPrompt, base } from '@/lib/ai/system-prompts';
import { createArtifact } from '@/lib/ai/create-artifact';
import { CREATE_ARTIFACT_TOOL } from '@/lib/ai/artifacts';
import { DEFAULT_EFFORT, generationOptions, isEffort, MODEL_ID } from '@/lib/ai/models';
import { reportProgress } from '@/lib/ai/progress';
import { conversationContext } from '@/lib/ai/context';

export const maxDuration = 300;

function streamError(error: unknown) {
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  const status = APICallError.isInstance(cause) ? cause.statusCode : undefined;
  console.error('Chat generation failed', status, cause instanceof Error ? cause.name : 'unknown');
  if (status === 429) {
    return JSON.stringify({ rateLimit: { type: 'too-many-requests' } });
  }
  return JSON.stringify({ message: 'Generation failed. Please try again.' });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const effort = body?.reasoningEffort === undefined ? DEFAULT_EFFORT : body.reasoningEffort;
  if (!isEffort(effort)) {
    return NextResponse.json({ message: 'Invalid reasoning level.' }, { status: 400 });
  }
  const validated = await safeValidateUIMessages({ messages: body?.messages });
  if (!validated.success || validated.data.at(-1)?.role !== 'user' ||
      validated.data.some(m => m.role === 'system')) {
    return NextResponse.json({ message: 'Invalid conversation.' }, { status: 400 });
  }

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const model = openai.responses(MODEL_ID);
      const messages = await conversationContext(validated.data);
      const result = streamText({
        model,
        instructions: `${base}\n${artifactsPrompt}`,
        messages,
        ...generationOptions(effort),
        stopWhen: isStepCount(5),
        onChunk: reportProgress(writer, effort),
        abortSignal: req.signal,
        experimental_transform: smoothStream({ chunking: 'word' }),
        tools: {
          web_search: openai.tools.webSearch({ searchContextSize: 'low' }),
          [CREATE_ARTIFACT_TOOL]: createArtifact({ dataStream: writer, model, history: messages, effort }),
        },
        onError: ({ error }) => streamError(error),
      });
      writer.merge(result.toUIMessageStream({
        sendReasoning: false,
        onError: streamError,
        messageMetadata: ({ part }) =>
          part.type === 'start' ? { createdAt: new Date().toISOString() } : undefined,
      }));
    },
    onError: streamError,
  });
  return createUIMessageStreamResponse({ stream });
}
