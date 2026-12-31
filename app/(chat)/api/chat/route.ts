import { searchTool } from '@/lib/ai/search';
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  isStepCount,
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
import { failure } from '@/lib/ai/failures';
import { nextReset } from '@/lib/ai/notices';
import { conversationContext, userZone } from '@/lib/ai/context';
import { imageTool, referenceImage, requestsImage } from '@/lib/ai/paid-tools';
import { meterLuna, usageFor } from '@/lib/usage';
import { messageText } from '@/lib/ai/messages';

export const maxDuration = 300;

function streamError(error: unknown) {
  return JSON.stringify(failure(error));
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
  const timeZone = userZone(body.timeZone);
  const access = await usageFor(req).catch(() => null);
  if (!access) return NextResponse.json({ code: 'unavailable' }, { status: 503 });
  const { reserve, headers } = access;
  const admission = await reserve(0, 'chat').catch(() => null);
  if (!admission) return NextResponse.json({ code: 'unavailable' }, { status: 503, headers });
  if (typeof admission !== 'function') {
    return NextResponse.json({ code: admission, resetAt: nextReset(admission) }, { status: 429, headers });
  }
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const model = wrapLanguageModel({ model: openai.responses(MODEL_ID), middleware: meterLuna(reserve) });
      const messages = await conversationContext(validated.data, timeZone);
      const result = streamText({
        model,
        maxRetries: 0,
        instructions: orchestratorPrompt,
        messages,
        ...generationOptions(effort),
        stopWhen: isStepCount(5),
        // A failed tool gets a final text-only step. Keep the same tool schemas
        // for prefix reuse and prevent a second paid attempt.
        prepareStep: ({ steps }) => {
          const failed = steps.at(-1)?.content.some(part => part.type === 'tool-error' ||
            (part.type === 'tool-result' && part.output && typeof part.output === 'object' &&
              'available' in part.output && part.output.available === false));
          return failed || steps.length === 4 ? { toolChoice: 'none' } : {};
        },
        onChunk: reportProgress(writer, effort),
        abortSignal: req.signal,
        experimental_transform: smoothStream({ chunking: 'word' }),
        tools: {
          searchWeb: searchTool(reserve, undefined, timeZone),
          ...(requestsImage(messageText(last)) && files.length <= 1 && body.trigger === 'submit-message'
            ? { generateImage: imageTool(writer, reserve, files[0]?.url, timeZone) } : {}),
          [CREATE_ARTIFACT_TOOL]: createArtifact({ dataStream: writer, model, history: messages, effort, timeZone }),
        },
        onError: () => {},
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
