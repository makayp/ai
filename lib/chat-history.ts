import type { UIMessage } from 'ai';
import { CREATE_ARTIFACT_TOOL, type Artifact } from './ai/artifacts';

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

export function loadChat(id: string) {
  return read<StoredChat | undefined>(CHATS, (store) => store.get(id));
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
  const title = first.content.trim().replace(/\s+/g, ' ').slice(0, 80)
    || first.experimental_attachments?.[0]?.name || 'New chat';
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

// The SDK rejects conversations containing an unfinished tool call on the
// next request. Keep partial canvas work as an explicitly interrupted result.
export function snapshotMessages(
  messages: UIMessage[],
  artifacts: Record<string, Artifact> = {}
): UIMessage[] {
  return messages.map((message) => {
    if (!message.parts.some((p) =>
      p.type === 'tool-invocation' && p.toolInvocation.state !== 'result'
    )) return message;

    const parts = message.parts.map((part) => {
      if (part.type !== 'tool-invocation' || part.toolInvocation.state === 'result') {
        return part;
      }
      const call = part.toolInvocation;
      const artifact = artifacts[call.toolCallId];
      const result = call.toolName === CREATE_ARTIFACT_TOOL && artifact
        ? { ...artifact, status: 'stopped', message: 'Artifact generation was interrupted.' }
        : { message: 'Tool execution was interrupted.' };
      return {
        ...part,
        toolInvocation: { ...call, state: 'result' as const, result },
      };
    });
    const toolInvocations = parts.flatMap((part) =>
      part.type === 'tool-invocation' ? [part.toolInvocation] : []
    );
    return { ...message, parts, toolInvocations };
  });
}
