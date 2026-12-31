import { CREATE_ARTIFACT_TOOL } from '../artifacts';

export const artifactRoutingPrompt = `Answer questions, explanations and short illustrative snippets in chat. Honor explicit requests for inline output.
Use ${CREATE_ARTIFACT_TOOL} for standalone deliverables and revisions. Choose document for Markdown or prose, code for a source file, and html for a runnable browser experience.
Create one artifact unless asked for several. For revisions, identify the target and keep its title, kind and language unless asked to change them.
Before the call, use at most one short sentence. After success, briefly describe the result and any essential usage steps. Never duplicate the artifact in chat.`;
