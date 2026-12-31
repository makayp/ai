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
};

function writeEvent(dataStream: UIMessageStreamWriter, event: ArtifactStreamEvent) {
  dataStream.write({ type: 'data-artifact', data: event, transient: true });
}

export const createArtifact = ({ dataStream, model, history, effort }: CreateArtifactOptions) =>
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
    ): Promise<ArtifactToolResult> => {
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
        onError: () => console.error('Artifact stream failed'),
      });

      let content = '';
      for await (const delta of result.textStream) {
        content += delta;
        writeEvent(dataStream, { type: 'artifact-delta', id, delta });
      }

      if (abortSignal?.aborted) throw abortSignal.reason;
      const finish = await result.finishReason;
      if (!content.trim() || finish !== 'stop') {
        throw new Error('Incomplete artifact');
      }

      writeEvent(dataStream, { type: 'artifact-finish', id });

      return {
        id,
        title,
        kind,
        language: normalizedLanguage,
        content: cleanArtifactContent(content),
        message:
          'The artifact was generated and is now displayed to the user in the canvas. Do not repeat its content; briefly summarize what was created.',
      };
    },
  });
