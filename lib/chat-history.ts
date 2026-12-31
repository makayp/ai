import type { UIMessage } from 'ai';
import { reasoningSummary, withoutSummaries } from './ai/progress';
import { messageText, restoreMessage } from './ai/messages';
import { type Artifact } from './ai/artifacts';

export type ChatSummary = { id: string; title: string; updatedAt: number };
export type StoredChat = { id: string; messages: UIMessage[] };

// Keep a small index for the sidebar. IndexedDB structured-clones messages, so
// Date, attachment metadata, tool results, and revision order all survive.
const INDEX = 'summaries';
const CHATS = 'conversations';
let opening: Promise<IDBDatabase> | undefined;

function database() {
  if (!opening) {
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('aipro-chat-history', 1);
      request.onupgradeneeded = () => {
        for (const name of [INDEX, CHATS]) {
          request.result.createObjectStore(name, { keyPath: 'id' });
        }
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = undefined;
        };
        resolve(db);
      };
    }).catch((error) => {
      opening = undefined;
      throw error;
    });
  }
  return opening;
}

async function read<T>(name: string, query: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const request = query(db.transaction(name).objectStore(name));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listChats() {
  const chats = await read<ChatSummary[]>(INDEX, (store) => store.getAll());
  return chats.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadChat(id: string) {
  const chat = await read<StoredChat | undefined>(CHATS, (store) => store.get(id));
  if (chat) chat.messages = chat.messages.map(restoreMessage);
  return chat;
}

async function update(
  action: (index: IDBObjectStore, chats: IDBObjectStore) => void
) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction([INDEX, CHATS], 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Storage unavailable'));
    action(tx.objectStore(INDEX), tx.objectStore(CHATS));
  });
}

export async function saveChat(id: string, messages: UIMessage[], isNew = false) {
  const first = messages.find((m) => m.role === 'user');
  if (!first) return;
  const title = messageText(first).trim().replace(/\s+/g, ' ').slice(0, 80)
    || first.parts.find(p => p.type === 'file')?.filename || 'New chat';
  const summary: ChatSummary = { id, title, updatedAt: Date.now() };
  let saved = false;
  await update((index, chats) => {
    const write = () => {
      chats.put({ id, messages });
      index.put(summary);
      saved = true;
    };
    if (isNew) return write();
    // In the same transaction as the write, check for deletion in another tab.
    const exists = index.getKey(id);
    exists.onsuccess = () => {
      if (exists.result !== undefined) write();
    };
  });
  return saved ? summary : undefined;
}

export function removeChat(id: string) {
  return update((index, chats) => {
    index.delete(id);
    chats.delete(id);
  });
}

// Keep incomplete canvas work accessible after cancellation or reload.
// Never mutate the SDK's live tool state while a response is still streaming.
export function snapshotMessages(
  messages: UIMessage[],
  artifacts: Record<string, Artifact> = {}
): UIMessage[] {
  // Compact the streamed summary deltas to one part per saved reply.
  const compact = messages.map((message) => {
    const summary = reasoningSummary(message);
    if (!summary) return message;
    const [copy] = withoutSummaries([message]);
    copy.parts.unshift({ type: 'data-summary', data: summary });
    return copy;
  });
  return compact.map((message) => ({
    ...message,
    parts: message.parts.map((part) => {
      if (part.type !== 'tool-createArtifact' || part.state === 'output-available') return part;
      const artifact = artifacts[part.toolCallId];
      const common = {
        type: part.type,
        toolCallId: part.toolCallId,
        input: part.input ?? {},
      } as const;
      if (!artifact?.content) {
        return { ...common, state: 'output-error' as const, errorText: 'Generation stopped' };
      }
      return {
        ...common,
        state: 'output-available' as const,
        output: { ...artifact, status: 'stopped', message: 'Artifact generation was interrupted.' },
      };
    }),
  }));
}
