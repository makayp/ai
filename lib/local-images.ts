import type { UIMessage } from 'ai';
import { ALLOWED_ATTACHMENT_TYPES } from './config';

// During dragover the browser exposes item metadata, not the files themselves.
// A text or URI item may point to an image without carrying any image bytes.
export function hasDraggedImage(items: ArrayLike<Pick<DataTransferItem, 'kind' | 'type'>>) {
  return Array.from(items).some(item =>
    item.kind === 'file' && ALLOWED_ATTACHMENT_TYPES.includes(item.type)
  );
}

export function imageDataUrl(file: Blob) {
  return new Promise<string>((resolve, reject) => {
    if (typeof FileReader === 'undefined') {
      file.arrayBuffer().then(bytes => resolve('data:' + file.type + ';base64,' + Buffer.from(bytes).toString('base64')), reject);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function prepareImage(file: File) {
  const image = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    // Three images plus base64 encoding must fit alongside chat context.
    for (const edge of [1600, 1200, 900]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      if (scale === 1 && file.size <= 750_000) return file;
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.85));
      if (blob && blob.size <= 750_000) return blob;
    }
    throw new Error('Image is too large');
  } finally {
    image.close();
  }
}

type ImagePart = Extract<UIMessage['parts'][number], { type: 'file' }>;
const cached = new WeakMap<ImagePart, { key: string; blob: Blob }>();

// A new file part gets its own key, including when a reply is regenerated.
export function splitImages(messages: UIMessage[]) {
  const images = new Map<string, Blob>();
  // An edit reuses a generated file as its input. Store identical bytes once.
  const keysByUrl = new Map<string, string>();
  const records = messages.map(message => ({
    ...message,
    parts: message.parts.map(part => {
      if (part.type !== 'file' || !part.url.startsWith('data:image/')) return part;
      const existing = keysByUrl.get(part.url);
      if (existing) return { ...part, url: 'local-image:' + existing };
      let stored = cached.get(part);
      if (!stored) {
        const raw = atob(part.url.slice(part.url.indexOf(',') + 1));
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        stored = { key: crypto.randomUUID(), blob: new Blob([bytes], { type: part.mediaType }) };
        cached.set(part, stored);
      }
      images.set(stored.key, stored.blob);
      keysByUrl.set(part.url, stored.key);
      return { ...part, url: 'local-image:' + stored.key };
    }),
  }));
  return { images, records };
}

export async function restoreImages(messages: UIMessage[], images: Map<string, Blob>) {
  const urls = new Map<string, Promise<string>>();
  await Promise.all(messages.flatMap(message => message.parts.map(async part => {
    if (part.type !== 'file' || !part.url.startsWith('local-image:')) return;
    const key = part.url.slice('local-image:'.length);
    const blob = images.get(key);
    if (!blob) throw new Error('Missing local image');
    const url = urls.get(key) ?? imageDataUrl(blob);
    urls.set(key, url);
    part.url = await url;
    cached.set(part, { key, blob });
  })));
}

// Resolve only the stored file selected by viewImage. Legacy Vercel uploads
// are fetched by the browser from their original public attachment path.
export async function readReference(part: ImagePart, signal?: AbortSignal) {
  const url = part.url;
  const local = /^data:image\/(png|jpeg|webp);base64,/i.test(url);
  if (local && url.length <= 1_200_000) return url;
  if (!local && !/^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\/message-attachments\//i.test(url)) {
    throw new Error('Unsupported image reference');
  }
  const response = await fetch(url, { signal, credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw new Error('Missing image');
  const blob = await response.blob();
  if (!/^image\/(png|jpeg|webp)$/i.test(blob.type)) throw new Error('Invalid image');
  return imageDataUrl(await prepareImage(new File([blob], 'reference', { type: blob.type })));
}
