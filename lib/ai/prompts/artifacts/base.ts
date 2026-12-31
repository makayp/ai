import type { ArtifactKind } from '../../artifacts';
import { sharedPrompt } from '../shared';
import { codePrompt } from './code';
import { documentPrompt } from './document';
import { htmlPrompt } from './html';

const formatPrompts: Record<ArtifactKind, string> = {
  document: documentPrompt,
  code: codePrompt,
  html: htmlPrompt,
};

export function artifactSystemPrompt(kind: ArtifactKind) {
  return [
    `Create the requested canvas artifact using the conversation and the final task brief.
For revisions, start from the latest matching <artifact> unless another version is specified. Preserve unrelated content, design and behavior.`,
    sharedPrompt,
    formatPrompts[kind],
    `Check the result against the requirements. Return only the complete artifact, without commentary, outer code fences or <artifact> wrappers.`,
  ].join('\n\n');
}
