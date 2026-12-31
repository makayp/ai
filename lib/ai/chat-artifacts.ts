import type { UIMessage } from 'ai';
import { type Artifact, isArtifactResult } from './artifacts';
import { messageDate } from './message-time';
import { imageId, type ImageArtifact } from './image-artifacts';

// Walk the visible conversation, not the store cache. Regeneration can remove
// a message while its old canvas is still cached.
export function chatArtifacts(
  messages: UIMessage[],
  images: ReadonlyMap<string, ImageArtifact>,
  live: Record<string, Artifact>,
) {
  const entries: { artifact: Artifact; version?: number; createdAt?: number }[] = [];
  const groups = new Map<string, typeof entries>();

  function add(artifact: Artifact, message: UIMessage) {
    const key = JSON.stringify([artifact.kind, artifact.title]);
    const group = groups.get(key) ?? [];
    const entry = { artifact, createdAt: messageDate(message)?.getTime(), version: group.length ? group.length + 1 : undefined };
    if (group.length === 1) group[0].version = 1;
    group.push(entry);
    groups.set(key, group);
    entries.push(entry);
  }

  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    let fileIndex = 0;
    for (const part of message.parts) {
      if (part.type === 'file') {
        const image = images.get(imageId(message.id, fileIndex++));
        if (image) add(image, message);
      }
      if (part.type !== 'tool-createArtifact') continue;
      const id = part.toolCallId;
      if (part.state === 'output-available') {
        if (!isArtifactResult(part.output)) continue;
        const { title, kind, content, language, status, stopReason } = part.output;
        add({ id, title, kind, content, language, status: status ?? 'complete', stopReason }, message);
      } else if (part.state === 'input-available' && live[id]) {
        add(live[id], message);
      }
    }
  }
  return entries.reverse();
}
