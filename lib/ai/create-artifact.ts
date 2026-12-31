import { toolFailure } from './failures';
import {
  ModelMessage,
  UIMessageStreamWriter,
  LanguageModel,
  smoothStream,
  streamText,
  tool,
} from 'ai';
import { z } from 'zod';
import { generationOptions, type Effort } from './models';
import {
  ARTIFACT_KINDS,
  ArtifactStreamEvent,
  type ArtifactStopReason,
  artifactStopLabel,
  ArtifactToolResult,
  cleanArtifactContent,
} from './artifacts';
import { reportProgress } from './progress';
import { artifactSystemPrompt } from './prompts/artifacts/base';

type CreateArtifactOptions = {
  dataStream: UIMessageStreamWriter;
  model: LanguageModel;
  history: ModelMessage[];
  effort: Effort;
  timeZone?: string;
};

function writeEvent(dataStream: UIMessageStreamWriter, event: ArtifactStreamEvent) {
  dataStream.write({ type: 'data-artifact', data: event, transient: true });
}

export const createArtifact = ({ dataStream, model, history, effort, timeZone }: CreateArtifactOptions) =>
  tool({
    description:
      'Create or revise a single artifact and stream it into the canvas beside the chat.',
    inputSchema: z.object({
      title: z
        .string()
        .describe('Short, descriptive title, e.g. "Snake Game" or "Cover Letter".'),
      kind: z.enum(ARTIFACT_KINDS),
      language: z
        .string()
        .nullable()
        .describe(
          'Programming language for kind "code" (e.g. "python", "typescript"). null for other kinds.'
        ),
      instructions: z
        .string()
        .describe(
          'Include the goal, requirements, relevant findings with source URLs, and any requested changes to the target version.'
        ),
    }),
    execute: async (
      { title, kind, language, instructions },
      { toolCallId, abortSignal }
    ): Promise<ArtifactToolResult | ReturnType<typeof toolFailure>> => {
      const id = toolCallId;
      const normalizedLanguage =
        kind === 'code' ? language?.trim().toLowerCase() || null : null;

      writeEvent(dataStream, {
        type: 'artifact-start',
        id,
        title,
        kind,
        language: normalizedLanguage,
      });

      let content = '';
      let providerError: unknown;
      let stopReason: ArtifactStopReason | undefined;
      try {
        const result = streamText({
          model,
          maxRetries: 0,
          instructions: artifactSystemPrompt(kind),
          // Keep dynamic requirements and research separate from system instructions.
          messages: [
            ...history,
            {
              role: 'user',
              content: `Task brief\n${JSON.stringify({ title, kind, language: normalizedLanguage, instructions })}`,
            },
          ],
          ...generationOptions(effort, true),
          onChunk: reportProgress(dataStream, effort),
          abortSignal,
          // Documents stream word-by-word like the chat; code streams per line
          // so long files are not artificially slowed down.
          experimental_transform: smoothStream({
            chunking: kind === 'document' ? 'word' : 'line',
          }),
          // The text-only iterator may omit the error and end with no output.
          onError: ({ error }) => { providerError = error; },
        });

        for await (const delta of result.textStream) {
          content += delta;
          writeEvent(dataStream, { type: 'artifact-delta', id, delta });
        }

        if (abortSignal?.aborted) throw abortSignal.reason;
        const finish = await result.finishReason;
        if (finish === 'length' || finish === 'content-filter' || finish === 'interrupted') {
          stopReason = finish;
        }
        if (!content.trim() || finish !== 'stop') {
          throw new Error('Incomplete artifact');
        }
      } catch (error) {
        writeEvent(dataStream, { type: 'artifact-stop', id, stopReason });
        if (abortSignal?.aborted) throw error;
        const failure = toolFailure('Canvas generation', 'artifact_failed', timeZone, providerError ?? error);
        if (stopReason) {
          failure.reason = stopReason;
          failure.message = artifactStopLabel(stopReason) + '. Do not retry this turn.';
        }
        if (!content.trim()) return failure;
        return {
          ...failure, id, title, kind, language: normalizedLanguage,
          status: 'stopped', stopReason, content: cleanArtifactContent(content),
          message: failure.message + ' An incomplete draft was preserved. Mention that it is unfinished.',
        };
      }

      writeEvent(dataStream, { type: 'artifact-finish', id });

      return {
        id,
        title,
        kind,
        language: normalizedLanguage,
        content: cleanArtifactContent(content),
        message:
          'The artifact is available in chat and can be opened in the canvas. Do not repeat its content; briefly summarize what was created.',
      };
    },
  });
