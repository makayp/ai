import { createHash } from 'node:crypto';
import { imageCatalog, asksForEdit } from '@/lib/ai/image-history';
import { viewImageTool, viewResult } from '@/lib/ai/view-image';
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
import { continuesImageRequest, imageTool, referenceImage, requestsImage } from '@/lib/ai/paid-tools';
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
  const catalog = imageCatalog(validated.data);
  const prompt = messageText(last);
  const edit = (catalog.size > 0 || files.length > 0) && asksForEdit(prompt);
  const wantsImage = requestsImage(prompt) || edit || continuesImageRequest(validated.data);
  const maxViewed = wantsImage ? 1 : 3 - files.length;
  const turn = () => createHash('sha256').update(JSON.stringify([
    body.id, body.trigger, effort, validated.data,
  ])).digest('hex');

  let reference: string | undefined = files[0]?.url;
  let imageParentId: string | undefined;
  let unavailable = false;
  if (body.view !== undefined) {
    const parsed = viewResult.safeParse(body.view);
    if (!parsed.success) return NextResponse.json({ code: 'invalid' }, { status: 400 });
    const { ticket, images } = parsed.data;
    const ids = await access.consumeView(turn(), ticket).catch(() => undefined);
    if (!ids || ids.length !== images.length || ids.length > maxViewed || ids.some(id => !catalog.has(id))) {
      return NextResponse.json({ code: 'invalid' }, { status: 400 });
    }
    unavailable = images.some(url => !url);
    for (const [i, url] of images.entries()) {
      const id = ids[i];
      last.parts.push({ type: 'text', text: url ? `[viewImage returned ${id}]` : `[viewImage could not load ${id}. Ask for it again.]` });
      if (url) last.parts.push({ type: 'file', mediaType: url.slice(5, url.indexOf(';')), url });
    }
    reference = images[0] ?? undefined;
    imageParentId = catalog.get(ids[0])?.parent;
  } else {
    const admission = await reserve(0, 'chat').catch(() => null);
    if (!admission) return NextResponse.json({ code: 'unavailable' }, { status: 503, headers });
    if (typeof admission !== 'function') {
      return NextResponse.json({ code: admission, resetAt: nextReset(admission) }, { status: 429, headers });
    }
  }
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      const model = wrapLanguageModel({ model: openai.responses(MODEL_ID), middleware: meterLuna(reserve) });
      const messages = await conversationContext(validated.data, timeZone);
      const lookup = !body.view && catalog.size && maxViewed > 0 && !(wantsImage && files.length)
        ? viewImageTool(writer, new Set(catalog.keys()), maxViewed, ids => access.issueView(turn(), ids))
        : undefined;
      const options = generationOptions(effort);
      const result = streamText({
        model,
        maxRetries: 0,
        instructions: orchestratorPrompt,
        messages,
        ...options,
        providerOptions: { openai: { ...options.providerOptions.openai, parallelToolCalls: false } },
        stopWhen: [isStepCount(5), () => lookup?.requested() ?? false],
        // A failed tool gets a final text-only step. Keep the same tool schemas
        // for prefix reuse and prevent a second paid attempt.
        prepareStep: ({ steps }) => {
          const failed = steps.at(-1)?.content.some(part => part.type === 'tool-error' ||
            (part.type === 'tool-result' && part.output && typeof part.output === 'object' &&
              'available' in part.output && part.output.available === false));
          if (failed || unavailable || steps.length === 4) return { toolChoice: 'none' };
          if (lookup && steps.length) {
            return { activeTools: ['searchWeb', CREATE_ARTIFACT_TOOL] };
          }
          return {};
        },
        onChunk: reportProgress(writer, effort),
        abortSignal: req.signal,
        experimental_transform: smoothStream({ chunking: 'word' }),
        tools: {
          searchWeb: searchTool(reserve, undefined, timeZone),
          ...(lookup ? { viewImage: lookup.viewImage } : {}),
          ...(wantsImage && (!edit || reference) && !unavailable && files.length <= 1 && body.trigger === 'submit-message'
            ? { generateImage: imageTool(writer, reserve, reference, timeZone, imageParentId) } : {}),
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
