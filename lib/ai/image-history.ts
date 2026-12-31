import type { UIMessage } from 'ai';
import { imageId } from './image-artifacts';

type FilePart = Extract<UIMessage['parts'][number], { type: 'file' }>;
export type ImageLookup = { ticket: string; ids: string[] };

// Keys are scoped to the immutable message list for this send. The model
// never supplies a URL, storage key or chat ID to the browser.
export function priorImages(messages: UIMessage[]) {
  const files = new Map<string, FilePart>();
  for (const message of messages.slice(0, -1)) {
    for (const part of message.parts) {
      if (part.type === 'file' && part.mediaType.startsWith('image/')) {
        files.set('img' + (files.size + 1), part);
      }
    }
  }
  return files;
}

export function imageCatalog(messages: UIMessage[]) {
  const catalog = new Map<string, { parent?: string }>();
  for (const message of messages.slice(0, -1)) {
    let index = 0;
    for (const part of message.parts) {
      if (part.type !== 'data-imageRef' || typeof part.id !== 'string' || !/^img\d+$/.test(part.id)) continue;
      catalog.set(part.id, { parent: message.role === 'assistant' ? imageId(message.id, index++) : undefined });
    }
  }
  return catalog;
}

// Permit contextual edits such as "make it brighter" only in a chat that
// contains an image. Viewing, discussing and requesting prompts stay read-only.
export function asksForEdit(text: string) {
  const request = text.trim().replace(/^(?:(?:can|could|would|will) you |please |now |then )+/i, '');
  if (/\b(?:not|never|don't|don’t|prompt|tutorial|code|website|webpage|html|explain|describe|instructions|caption|article|report|summary)\b/i.test(request)) return false;
  const subject = '(?:image|photo|picture|logo|illustration|drawing|portrait|screenshot|upload|artwork)';
  const refersBack = new RegExp(
    String.raw`\b(?:previous|prior|last|first|second|third|earlier|original|uploaded|generated|attached|that|this|same|my)\s+(?:\w+\s+){0,2}${subject}\b|\b${subject} (?:you|I|we)\b`, 'i'
  ).test(request);
  const editVerb = /^(edit|modify|adjust|change|revise|redo|recolor|crop|resize|retouch|transform|convert|make|turn|remove|replace|add|apply|brighten|darken|blur|sharpen|rotate|flip|upscale)\b/i.test(request);

  if (/^(use|create|generate|draw|paint)\b/i.test(request)) {
    return (refersBack || /\b(as a reference|as the base)\b/i.test(request)) &&
      /\b(edit|modify|generate|create|draw|make|paint|reference|base)\b/i.test(request);
  }
  if (!editVerb) return false;
  if (refersBack || new RegExp(String.raw`^\w+ the ${subject}\b`, 'i').test(request)) return true;
  return /^(crop|resize|recolor|retouch|brighten|darken|blur|sharpen|rotate|flip|upscale|edit) (it|this|that)\b/i.test(request) ||
    /^(make|turn|change) (it|this|that|the \w+ one) (look |a little |much |more )?(darker|lighter|brighter|warmer|cooler|colorful|colourful|realistic|blue|red|green|black and white|grayscale|transparent|into (a |an )?(painting|cartoon|watercolor|sketch|portrait))\b/i.test(request) ||
    /^(remove|replace|blur|change|make) (its|the|that) background\b/i.test(request) ||
    /^(add|remove|replace|apply) .+ (to|from|in|on) it\b/i.test(request);
}
