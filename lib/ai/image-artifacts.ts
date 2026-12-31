import type { UIMessage } from 'ai';
import type { Artifact } from './artifacts';
import { messageText } from './messages';

export type ImageArtifact = Artifact & { kind: 'image'; mediaType: string; series: string };

// Derive the gallery from file parts, including images saved before the canvas
// supported them. The parent ID lives on the edit request, never in the prompt.
export function imageArtifacts(messages: UIMessage[], includeLocalRefs = false) {
  const images = new Map<string, ImageArtifact>();
  for (const [i, message] of messages.entries()) {
    if (message.role !== 'assistant') continue;
    const files = message.parts.filter(part => part.type === 'file');
    if (!files.length) continue;
    const request = messages[i - 1];
    const meta = request?.role === 'user' ? request.metadata : undefined;
    const generation = message.parts.find(part => part.type === 'tool-generateImage');
    const output = generation?.type === 'tool-generateImage' && generation.state === 'output-available'
      ? generation.output : undefined;
    const source = output && typeof output === 'object' && 'imageParentId' in output ? output : meta;
    const parent = source && typeof source === 'object' && 'imageParentId' in source &&
      typeof source.imageParentId === 'string' ? images.get(source.imageParentId) : undefined;
    const prompt = request?.role === 'user' ? messageText(request).trim() : '';
    const title = parent?.title ?? (prompt.replace(/\s+/g, ' ').slice(0, 80) || 'Generated image');
    files.forEach((file, index) => {
      if (!(includeLocalRefs && file.url.startsWith('local-image:')) && !/^data:image\/(webp|png|jpeg);base64,/i.test(file.url)) return;
      const id = imageId(message.id, index);
      images.set(id, {
        id, series: parent?.series ?? id, title, kind: 'image', mediaType: file.mediaType,
        content: file.url, language: null, status: 'complete',
      });
    });
  }
  return images;
}

export function imageId(messageId: string, index = 0) {
  return `image:${messageId}:${index}`;
}
