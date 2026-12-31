import { searchTool } from '@/lib/ai/search';
import {
  APICallError,
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
  RetryError,
  safeValidateUIMessages,
  smoothStream,
  streamText,
  wrapLanguageModel,
} from 'ai';
import { openai } from '@ai-sdk/openai';
import { NextRequest, NextResponse } from 'next/server';
import { orchestratorPrompt } from '@/lib/ai/prompts/orchestrator';
import { createArtifact } from '@/lib/ai/create-artifact';
import { CREATE_ARTIFACT_TOOL } from '@/lib/ai/artifacts';
import { DEFAULT_EFFORT, generationOptions, isEffort, MODEL_ID } from '@/lib/ai/models';
import { reportProgress } from '@/lib/ai/progress';
import { conversationContext } from '@/lib/ai/context';

import { imageTool, referenceImage, requestsImage } from '@/lib/ai/paid-tools';
import { meterLuna, usageFor } from '@/lib/usage';
import { messageText } from '@/lib/ai/messages';

export const maxDuration = 300;

function streamError(error: unknown) {
  if (error instanceof Error && error.message === 'Monthly budget reached') {
    return JSON.stringify({ limitReached: true, message: 'Monthly AI budget reached. Please try again next month.' });
  }
  const cause = RetryError.isInstance(error) ? error.lastError : error;
  const status = APICallError.isInstance(cause) ? cause.statusCode : undefined;
  console.error('Chat generation failed', status, cause instanceof Error ? cause.name : 'unknown');
  if (status === 429) {
    return JSON.stringify({ rateLimit: { type: 'too-many-requests' } });
  }
  return JSON.stringify({ message: 'Generation failed. Please try again.' });
}

export async function POST(req: NextRequest) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) {
    return NextResponse.json({ message: 'Expected JSON.' }, { status: 415 });
  }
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

  const last = validated.data.at(-1)!;
  const files = last.parts.filter(part => part.type === 'file');
  if (files.length > 3 || files.some(file => !referenceImage.safeParse(file.url).success)) {
    return NextResponse.json({ message: 'Reattach up to three local images.' }, { status: 400 });
  }
  const { reserve, headers } = await usageFor(req);
  const admission = await reserve(0, 'chat');
  if (typeof admission !== 'function') {
    return NextResponse.json({ limitReached: true, message: admission === 'monthly' ? 'Monthly AI budget reached.' : 'Daily chat limit reached.' }, { status: 429, headers });
  }
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const model = wrapLanguageModel({ model: openai.responses(MODEL_ID), middleware: meterLuna(reserve) });
      const messages = await conversationContext(validated.data);
      const result = streamText({
        model,
        maxRetries: 0,
        instructions: orchestratorPrompt,
        messages,
        ...generationOptions(effort),
        stopWhen: isStepCount(5),
        onChunk: reportProgress(writer, effort),
        abortSignal: req.signal,
        experimental_transform: smoothStream({ chunking: 'word' }),
        tools: {
          searchWeb: searchTool(reserve),
          ...(requestsImage(messageText(last)) && files.length <= 1 && body.trigger === 'submit-message'
            ? { generateImage: imageTool(writer, reserve, files[0]?.url) } : {}),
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
  return createUIMessageStreamResponse({ stream, headers });
}
