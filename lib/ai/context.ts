import { convertToModelMessages, type UIMessage } from 'ai';
import { isArtifactResult } from './artifacts';

// Replay only visible content and saved artifacts. Old provider tool IDs and
// reasoning metadata need not be valid in a new Responses API session.
export function conversationContext(messages: UIMessage[]) {
  const history = messages.map(({ role, parts }, index) => {
    const content: UIMessage['parts'] = [];
    for (const part of parts) {
      if (part.type === 'text') content.push({ type: 'text', text: part.text });
      if (role === 'user' && part.type === 'file' && index === messages.length - 1) {
        content.push({ type: 'file', mediaType: part.mediaType, url: part.url, filename: part.filename });
      }
      if (
        role === 'assistant' && part.type === 'tool-createArtifact' &&
        part.state === 'output-available' && isArtifactResult(part.output)
      ) {
        const { title, kind, language, content: body } = part.output;
        const lang = language ? ` language="${language}"` : '';
        content.push({ type: 'text', text: `\n<artifact title="${title}" kind="${kind}"${lang}>\n${body}\n</artifact>\n` });
      }
    }
    return { role, parts: content };
  }).filter((message) => message.parts.length > 0);
  return convertToModelMessages(history);
}
