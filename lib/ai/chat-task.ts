import type { UIMessage } from 'ai';

export const chatTasks = {
  image: { label: 'Create image', placeholder: 'Describe the image you want…' },
  code: { label: 'Write code', placeholder: 'What should the code do?' },
  website: { label: 'Build a website', placeholder: 'Describe the website you want to build…' },
  document: { label: 'Draft a document', placeholder: 'What are you writing, and who is it for?' },
  search: { label: 'Search the web', placeholder: 'What would you like to look up?' },
};

export type ChatTask = keyof typeof chatTasks;

// Only known selections become context. Keep the user's actual text intact
// for copying, titles and regenerations. Images use the direct image route.
const instructions = {
  code: 'Write code for this request. Use a code artifact for a standalone file.',
  website: 'Build a working website for this request as an HTML artifact.',
  document: 'Draft the requested document as a document artifact.',
  search: 'Search the web for this request and cite the sources used.',
};

export function taskInstruction(message: UIMessage) {
  const meta = message.metadata;
  if (message.role !== 'user' || !meta || typeof meta !== 'object' || !('task' in meta)) return;
  const task = meta.task;
  if (typeof task === 'string' && Object.hasOwn(instructions, task)) {
    return instructions[task as keyof typeof instructions];
  }
}
