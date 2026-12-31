import type { UIMessage } from 'ai';
import { messageText } from './messages';

export function isImageRequest(message?: UIMessage) {
  const meta = message?.metadata;
  return message?.role === 'user' && !!meta && typeof meta === 'object' &&
    'imageRequest' in meta && meta.imageRequest === true;
}

export function imageRequest(message: UIMessage | undefined, trigger: string, optIn: unknown) {
  if (optIn !== true || trigger !== 'submit-message' || !message || !isImageRequest(message)) return;
  if (message.parts.some(part => part.type !== 'text')) throw new Error('Image prompts must be text only.');
  return { api: '/api/image', body: { action: 'generate-image', prompt: messageText(message) } };
}
