import type { UIMessage } from 'ai';
import { messageText } from './messages';

export function isImageRequest(message?: UIMessage) {
  const meta = message?.metadata;
  return message?.role === 'user' && !!meta && typeof meta === 'object' &&
    'imageRequest' in meta && meta.imageRequest === true;
}

export function imageRequest(message: UIMessage | undefined, trigger: string, optIn: unknown) {
  if (optIn !== true || trigger !== 'submit-message' || !message || !isImageRequest(message)) return;
  const images = message.parts.filter(part => part.type === 'file');
  if (images.length > 1) throw new Error('Attach a single image to edit.');
  return { api: '/api/image', body: { action: 'generate-image', prompt: messageText(message), reference: images[0]?.url } };
}
