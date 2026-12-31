/**
 * Shared artifact definitions used by both the server (tool + stream events)
 * and the client (canvas + message cards). Keep this file free of
 * server-only or browser-only imports.
 */

export const CREATE_ARTIFACT_TOOL = 'createArtifact';

export const ARTIFACT_KINDS = ['document', 'code', 'html'] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export type ArtifactStatus = 'streaming' | 'complete' | 'stopped';

export type ArtifactStopReason = 'length' | 'content-filter' | 'interrupted';

export function artifactStopLabel(reason?: ArtifactStopReason) {
  if (reason === 'length') return 'Output limit reached';
  if (reason === 'content-filter') return 'Content filtered';
  if (reason === 'interrupted') return 'Generation interrupted';
  return 'Generation stopped';
}

export type Artifact = {
  /** Tool call ID or a stable ID derived from an assistant image part. */
  id: string;
  title: string;
  kind: ArtifactKind | 'image';
  language: string | null;
  content: string;
  status: ArtifactStatus;
  stopReason?: ArtifactStopReason;
};

/** Events written to the data stream while an artifact is being generated. */
export type ArtifactStreamEvent =
  | {
      type: 'artifact-start';
      id: string;
      title: string;
      kind: ArtifactKind;
      language: string | null;
    }
  | { type: 'artifact-delta'; id: string; delta: string }
  | { type: 'artifact-finish'; id: string }
  | { type: 'artifact-stop'; id: string; stopReason?: ArtifactStopReason };

/** Shape of the `createArtifact` tool result stored in the message parts. */
export type ArtifactToolResult = {
  /** Partial drafts may come from a stop, a provider cutoff or an interrupted stream. */
  stopReason?: ArtifactStopReason;
  status?: 'stopped' | 'complete';
  id: string;
  title: string;
  kind: ArtifactKind;
  language: string | null;
  content: string;
  message: string;
};

/** Shape of the `createArtifact` tool arguments. */
export type ArtifactToolArgs = {
  title: string;
  kind: ArtifactKind;
  language?: string | null;
  instructions: string;
};

export function isArtifactStreamEvent(
  value: unknown
): value is ArtifactStreamEvent {
  if (!value || typeof value !== 'object') return false;
  const { type, id } = value as { type?: unknown; id?: unknown };
  return (
    typeof id === 'string' &&
    (type === 'artifact-start' ||
      type === 'artifact-delta' ||
      type === 'artifact-finish' || type === 'artifact-stop')
  );
}

/**
 * Models occasionally wrap the artifact in a markdown code fence even when
 * told not to. Strip a leading ```lang line and a trailing ``` so the canvas
 * (and the iframe) always receive the raw content. Safe to call on partial,
 * still-streaming content.
 */
export function cleanArtifactContent(content: string): string {
  let result = content.replace(/^\s*```[\w+#.-]*[^\S\n]*(\n|$)/, '');
  if (result !== content) {
    result = result.replace(/\n?```\s*$/, '');
  }
  return result;
}

const LANGUAGE_EXTENSIONS: Record<string, string> = {
  bash: 'sh',
  c: 'c',
  'c#': 'cs',
  'c++': 'cpp',
  cpp: 'cpp',
  csharp: 'cs',
  css: 'css',
  dart: 'dart',
  go: 'go',
  golang: 'go',
  html: 'html',
  java: 'java',
  javascript: 'js',
  js: 'js',
  json: 'json',
  jsx: 'jsx',
  kotlin: 'kt',
  lua: 'lua',
  markdown: 'md',
  php: 'php',
  python: 'py',
  py: 'py',
  r: 'r',
  ruby: 'rb',
  rust: 'rs',
  scala: 'scala',
  shell: 'sh',
  sh: 'sh',
  sql: 'sql',
  swift: 'swift',
  ts: 'ts',
  tsx: 'tsx',
  typescript: 'ts',
  xml: 'xml',
  yaml: 'yml',
  yml: 'yml',
};

export function getArtifactFilename(
  artifact: Pick<Artifact, 'title' | 'kind' | 'language'>
): string {
  const base =
    artifact.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'artifact';

  let extension = 'txt';
  if (artifact.kind === 'document') extension = 'md';
  else if (artifact.kind === 'html') extension = 'html';
  else if (artifact.language) {
    extension = LANGUAGE_EXTENSIONS[artifact.language.toLowerCase()] ?? 'txt';
  }

  return `${base}.${extension}`;
}

export const ARTIFACT_KIND_LABELS: Record<Artifact['kind'], string> = {
  image: 'Image',
  document: 'Document',
  code: 'Code',
  html: 'Interactive',
};

export function isArtifactResult(value: unknown): value is ArtifactToolResult {
  if (!value || typeof value !== 'object') return false;
  const result = value as Partial<ArtifactToolResult>;
  return (
    typeof result.content === 'string' &&
    typeof result.title === 'string' &&
    ARTIFACT_KINDS.some((kind) => result.kind === kind)
  );
}
