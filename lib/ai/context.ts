import { convertToModelMessages, type UIMessage } from 'ai';
import { taskInstruction } from './chat-task';
import { localTime } from './notices';
import { isArtifactResult } from './artifacts';

export function userZone(value: unknown) {
  if (typeof value === 'string' && value.length <= 64) {
    try { return new Intl.DateTimeFormat('en', { timeZone: value }).resolvedOptions().timeZone; }
    catch { /* Unknown client zone. */ }
  }
  return 'UTC';
}

// Replay only visible content and saved artifacts, omitting prior provider IDs.
export async function conversationContext(messages: UIMessage[], timeZone = 'UTC', now = Date.now()) {
  const history = messages.map((message, index) => {
    const { role, parts } = message;
    const content: UIMessage['parts'] = [];
    const instruction = taskInstruction(message);
    if (instruction) content.push({ type: 'text', text: `[Selected task: ${instruction}]\n` });
    for (const part of parts) {
      if (part.type === 'data-imageRef' && part.id) {
        const source = role === 'assistant' ? 'Generated' : 'Uploaded';
        const name = typeof part.data === 'string' && part.data ? ' ' + JSON.stringify(part.data) : '';
        content.push({ type: 'text', text: `[${source} image ${part.id}${name}. Use viewImage to inspect.]` });
      }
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
  const modelMessages = await convertToModelMessages(history);
  // End the reusable prefix at the user text, before per-request clock data.
  // Keep the previous user boundary too, so a changed follow-up can reuse it.
  const users = modelMessages.filter(message => message.role === 'user');
  for (const user of users.slice(-2)) {
    if (typeof user.content === 'string') user.content = [{ type: 'text', text: user.content }];
    const last = user.content.at(-1);
    if (last?.type === 'text') last.providerOptions = {
      openai: { promptCacheBreakpoint: { mode: 'explicit' } },
    };
  }
  const latest = modelMessages.at(-1);
  if (latest?.role === 'user' && Array.isArray(latest.content)) {
    latest.content.push({ type: 'text', text: '\n[Current local time: ' + localTime(now, timeZone) + ' (' + timeZone + ')]' });
  }
  return modelMessages;
}
