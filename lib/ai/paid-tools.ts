import { messageText } from './messages';
import { toolFailure } from './failures';
import { openai } from '@ai-sdk/openai';
import { generateImage, tool, type UIMessage, type UIMessageStreamWriter } from 'ai';
import { z } from 'zod';
import type { Reserve } from '../usage';

export const referenceImage = z.string().max(1200000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/);
export const imagePrompt = z.string().trim().min(1).max(4000);

export async function renderImage(writer: UIMessageStreamWriter, reserve: Reserve, prompt: string,
  signal?: AbortSignal, reference?: string, timeZone = 'UTC') {
  try {
    const settle = await reserve(reference ? 100000 : 30000, 'image');
    if (typeof settle !== 'function') return toolFailure('Image generation', settle, timeZone);
    const { image, usage } = await generateImage({
      model: openai.image('gpt-image-2.5-flare'),
      prompt: reference ? { text: prompt, images: [reference] } : prompt,
      size: '816x816', n: 1, maxRetries: 0, abortSignal: signal,
      providerOptions: { openai: { quality: 'low', outputFormat: 'webp' } },
    });
    if (usage.inputTokens != null && usage.outputTokens != null) {
      await settle(usage.inputTokens * (reference ? 8 : 5) + usage.outputTokens * 30);
    }
    writer.write({ type: 'file', mediaType: image.mediaType, url: `data:${image.mediaType};base64,${image.base64}` });
    return { available: true as const, message: 'The image is displayed in chat. Do not repeat or link it.' };
  } catch (error) {
    return toolFailure('Image generation', 'generation_failed', timeZone, error);
  }
}

// A conservative second gate in addition to Luna choosing the tool. Ambiguous
// phrasing can always use the explicit Create image control.
export function requestsImage(text: string) {
  const request = text.trim();
  if (/\b(no|not|never|without|don't|don’t|prompt|tutorial|code|website|html|explain)\b/i.test(request)) return false;
  return /^(?:(?:can|could|would|will) you |please |i (?:want|need|would like) )*(?:draw|paint|illustrate|sketch)\b/i.test(request) ||
    /^(?:(?:can|could|would|will) you |please |i (?:want|need|would like) )*(?:generate|create|make|design|render|edit|modify|give me|show me)\b[^.!?\n]{0,90}\b(?:image|picture|photo|illustration|portrait|logo|poster|artwork|drawing|wallpaper|icon)\b/i.test(request);
}

// A short confirmation is meaningful only within the immediately preceding
// image exchange. An old gallery item alone cannot authorize a new generation.
export function continuesImageRequest(messages: UIMessage[]) {
  const current = messages.at(-1);
  const previous = messages.at(-2);
  if (current?.role !== 'user' || previous?.role !== 'assistant') return false;
  const request = messageText(current).trim().replace(/[.!]+$/, '');
  const command = /^(?:yes[, ]+|please |go ahead and )*(?:create|make|generate|draw|render|paint) (?:it|that|one|another one|the next one)(?:,? please)?$/i.test(request);
  const affirmative = /^(?:yes|yes,? please|go ahead|please do|sure)$/i.test(request);
  if (previous.parts.some(p => p.type === 'tool-createArtifact')) return false;
  const justGenerated = previous.parts.some(part => part.type === 'data-imageRef');
  if (justGenerated && !command && !affirmative) {
    // A subject substitution is meaningful immediately after a generated image.
    // Luna still distinguishes a new subject from a question about it.
    const followUp = request.replace(/^(?:(?:great|nice|perfect|awesome|thanks|cool|okay|ok|love it)[,! .]+)+/i, '');
    if (/\b(?:no|not|never|don't|don’t|instead of|explain|compare|describe|price|cost|speed|specs|prompt|code|website|article|caption)\b/i.test(followUp)) return false;
    return /^(?:(?:and |now )?(?:how about|what about|same for|do|show me|try)|now|another one (?:of|with))\s+[^?!.\n]+[?]?$/i.test(followUp);
  }
  if (!command && !affirmative) return false;
  const reply = messageText(previous).replace(/[*_]/g, '').trim();
  if (/\b(?:prompt|website|webpage|html|code|tutorial|article|script)\b/i.test(reply)) return false;
  const imageOffer = /\b(?:generate|create|draw|render|make|paint|would you like)\b[^.!?\n]{0,80}\b(?:images?|pictures?|photos?|illustrations?|logos?|posters?|portraits?|artwork)\b/i.test(reply);
  if (affirmative) return imageOffer && reply.endsWith('?') && /\b(?:would you like|should I|shall I|want me to)\b/i.test(reply);
  const prior = messages.at(-3);
  return imageOffer || justGenerated ||
    (prior?.role === 'user' && requestsImage(messageText(prior)));
}

export function imageTool(writer: UIMessageStreamWriter, reserve: Reserve, reference?: string, timeZone = 'UTC', imageParentId?: string) {
  let attempted = false;
  return tool({
    description: 'Generate one image only for an explicit request in the latest user message.',
    inputSchema: z.object({ prompt: imagePrompt }),
    execute: async ({ prompt }, { abortSignal }) => {
      if (attempted) return toolFailure('Image generation', 'already_requested');
      attempted = true;
      const result = await renderImage(writer, reserve, prompt, abortSignal, reference, timeZone);
      return result.available && imageParentId ? { ...result, imageParentId } : result;
    },
  });
}
