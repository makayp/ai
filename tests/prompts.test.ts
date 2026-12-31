import assert from 'node:assert/strict';
import test from 'node:test';
import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test';
import { ARTIFACT_KINDS, CREATE_ARTIFACT_TOOL } from '../lib/ai/artifacts';
import { createArtifact } from '../lib/ai/create-artifact';
import { generationOptions } from '../lib/ai/models';
import { artifactSystemPrompt } from '../lib/ai/prompts/artifacts/base';
import { codePrompt } from '../lib/ai/prompts/artifacts/code';
import { documentPrompt } from '../lib/ai/prompts/artifacts/document';
import { htmlPrompt } from '../lib/ai/prompts/artifacts/html';
import { orchestratorPrompt } from '../lib/ai/prompts/orchestrator';
import { sharedPrompt } from '../lib/ai/prompts/shared';

test('only the orchestrator coordinates tools and each artifact gets one format', () => {
  assert.ok(orchestratorPrompt.includes(sharedPrompt));
  assert.ok(orchestratorPrompt.includes(CREATE_ARTIFACT_TOOL));
  assert.match(orchestratorPrompt, /web_search/);
  for (const kind of ARTIFACT_KINDS) {
    const prompt = artifactSystemPrompt(kind);
    assert.ok(prompt.includes(sharedPrompt));
    assert.doesNotMatch(prompt, /web_search|createArtifact/);
    for (const [name, format] of Object.entries({ code: codePrompt, document: documentPrompt, html: htmlPrompt })) {
      assert.equal(prompt.includes(format), name === kind);
      assert.ok(!orchestratorPrompt.includes(format));
    }
  }
});

test('artifact calls keep history and research outside system instructions and retain effort', async () => {
  const model = new MockLanguageModelV4({
    doStream: {
      stream: convertArrayToReadableStream([
        { type: 'text-start', id: 'a' },
        { type: 'text-delta', id: 'a', delta: 'Updated report' },
        { type: 'text-end', id: 'a' },
        {
          type: 'finish', finishReason: { unified: 'stop', raw: 'stop' },
          usage: {
            inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 2, text: 2, reasoning: 0 },
          },
        },
      ]),
    },
  });
  const tool = createArtifact({
    model,
    effort: 'medium',
    dataStream: { write() {}, merge() {}, onError: undefined },
    history: [
      { role: 'assistant', content: '<artifact>Original report</artifact>' },
      { role: 'user', content: 'Add sources.' },
    ],
  });
  const instructions = 'Cite https://example.org/report for the survey results.';
  await tool.execute!(
    { kind: 'document', title: 'Survey', language: null, instructions },
    { toolCallId: 'report', messages: [], context: {} }
  );
  const [call] = model.doStreamCalls;
  assert.equal(call.prompt[0].content, artifactSystemPrompt('document'));
  assert.match(JSON.stringify(call.prompt.slice(1)), /Original report/);
  assert.equal(call.prompt.at(-1)?.role, 'user');
  assert.ok(JSON.stringify(call.prompt.at(-1)).includes(instructions));
  assert.deepEqual(call.providerOptions?.openai, generationOptions('medium', true).providerOptions.openai);
});
