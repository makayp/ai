import type { UIMessage } from 'ai';
import { CREATE_ARTIFACT_TOOL } from './artifacts';

export type Attachment = { imageId?: string; name?: string; url: string; contentType?: string };

export function messageText(message: UIMessage) {
  return message.parts.filter((part) => part.type === 'text').map((part) => part.text).join('');
}

type OldCall = { toolName: string; toolCallId: string; args?: unknown; result?: unknown };
type OldMessage = {
  id: string;
  role: UIMessage['role'];
  content?: string;
  createdAt?: Date;
  parts?: Array<UIMessage['parts'][number] | { type: 'tool-invocation'; toolInvocation: OldCall }>;
  toolInvocations?: OldCall[];
  experimental_attachments?: Attachment[];
};

// Upgrade v4 history in memory. Opening an old conversation never rewrites it.
export function restoreMessage(message: OldMessage): UIMessage {
  if (message.parts && !('content' in message || 'toolInvocations' in message ||
      'experimental_attachments' in message || message.parts.some(p => p.type === 'tool-invocation'))) {
    return message as UIMessage;
  }

  const parts: UIMessage['parts'] = [];
  for (const file of message.experimental_attachments ?? []) {
    parts.push({ type: 'file', url: file.url, filename: file.name, mediaType: file.contentType ?? 'image/jpeg' });
  }
  const calls = new Set<string>();
  function addArtifact(call: OldCall) {
    if (call.toolName !== CREATE_ARTIFACT_TOOL || calls.has(call.toolCallId)) return;
    calls.add(call.toolCallId);
    const common = { type: 'tool-createArtifact' as const, toolCallId: call.toolCallId, input: call.args ?? {} };
    parts.push(call.result != null
      ? { ...common, state: 'output-available', output: call.result }
      : { ...common, state: 'output-error', errorText: 'Generation stopped' });
  }
  for (const part of message.parts ?? []) {
    if ('toolInvocation' in part) addArtifact(part.toolInvocation);
    else if (part.type === 'text' || part.type === 'step-start') parts.push(part);
  }
  if (message.content && !parts.some(p => p.type === 'text')) {
    parts.push({ type: 'text', text: message.content });
  }
  for (const call of message.toolInvocations ?? []) addArtifact(call);
  return {
    id: message.id, role: message.role, parts,
    ...(message.createdAt && { metadata: { createdAt: message.createdAt } }),
  };
}
