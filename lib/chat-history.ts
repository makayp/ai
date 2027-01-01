import { searchSources } from './ai/search/display';
import { restoreImages, splitImages } from './local-images';
import type { UIMessage } from 'ai';
import { messageText, restoreMessage } from './ai/messages';
import { type Artifact, cleanArtifactContent } from './ai/artifacts';
import { chatArtifacts } from './ai/chat-artifacts';
import { imageArtifacts } from './ai/image-artifacts';

export type ArtifactSummary = Pick<Artifact, 'id' | 'kind' | 'title' | 'language' | 'status'> & {
  chatId: string;
  createdAt: number;
  version?: number;
  imageKey?: string;
};
export type ChatSummary = {
  id: string; title: string; updatedAt: number; unread?: boolean; artifacts?: ArtifactSummary[];
};
export type StoredChat = { id: string; messages: UIMessage[] };

// Keep a small index for the sidebar. IndexedDB structured-clones messages, so
// Date, attachment metadata, tool results, and revision order all survive.
const IMAGES = 'images';
const INDEX = 'summaries';
const CHATS = 'conversations';
let opening: Promise<IDBDatabase> | undefined;

function database() {
  if (!opening) {
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('aipro-chat-history', 2);
      request.onupgradeneeded = () => {
        for (const name of [INDEX, CHATS]) {
          if (!request.result.objectStoreNames.contains(name)) request.result.createObjectStore(name, { keyPath: 'id' });
        }
        request.result.createObjectStore(IMAGES, { keyPath: ['chatId', 'key'] }).createIndex('chat', 'chatId');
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

// Index identifiers, never full HTML or image data. Use the same version
// numbers and IDs as the in-chat menu, including for older conversations.
function indexArtifacts(chatId: string, messages: UIMessage[], fallback: number): ArtifactSummary[] {
  return chatArtifacts(messages, imageArtifacts(messages, true), {}).map(({ artifact, version, createdAt }) => {
    const { id, title, kind, language, status, content } = artifact;
    const imageKey = kind === 'image' && content.startsWith('local-image:')
      ? content.slice('local-image:'.length) : undefined;
    return { chatId, id, title, kind, language, status, version, imageKey, createdAt: createdAt ?? fallback };
  });
}

export async function listChats() {
  const chats = await read<ChatSummary[]>(INDEX, (store) => store.getAll());
  // Backfill old summaries once without loading blobs, modifying conversations
  // or overwriting a newer save from another tab.
  const missing = chats.filter(chat => !chat.artifacts);
  if (missing.length) {
    await update((index, records) => {
      for (const chat of missing) {
        const current = index.get(chat.id);
        current.onsuccess = () => {
          if (!current.result) return;
          if (current.result.artifacts) {
            Object.assign(chat, current.result);
            return;
          }
          const request = records.get(chat.id);
          request.onsuccess = () => {
            const messages = request.result?.messages.map(restoreMessage) ?? [];
            Object.assign(chat, current.result, { artifacts: indexArtifacts(chat.id, messages, current.result.updatedAt) });
            index.put(chat);
          };
        };
      }
    });
  }
  return chats.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadArtifactPreview(item: ArtifactSummary): Promise<Blob | string | undefined> {
  const { imageKey } = item;
  if (imageKey) {
    const stored = await read(IMAGES, files => files.get([item.chatId, imageKey]));
    return stored?.blob;
  }
  const chat = await read<StoredChat | undefined>(CHATS, records => records.get(item.chatId));
  if (!chat) return;
  const messages = chat.messages.map(restoreMessage);
  if (item.kind === 'image') return imageArtifacts(messages).get(item.id)?.content;
  const match = chatArtifacts(messages, new Map(), {}).find(entry => entry.artifact.id === item.id);
  if (!match) return;
  const source = cleanArtifactContent(match.artifact.content);
  return item.kind === 'html' && item.status === 'complete' ? source : source.slice(0, 1200);
}

export async function loadChat(id: string) {
  const tx = (await database()).transaction([CHATS, IMAGES]);
  const record = tx.objectStore(CHATS).get(id);
  const files = tx.objectStore(IMAGES).index('chat').getAll(id);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
  });
  const chat: StoredChat | undefined = record.result;
  if (chat) {
    chat.messages = chat.messages.map(restoreMessage);
    await restoreImages(chat.messages, new Map(files.result.map(file => [file.key, file.blob])));
  }
  return chat;
}

async function update(
  action: (index: IDBObjectStore, chats: IDBObjectStore, images: IDBObjectStore) => void
) {
  const db = await database();
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction([INDEX, CHATS, IMAGES], 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Storage unavailable'));
    action(tx.objectStore(INDEX), tx.objectStore(CHATS), tx.objectStore(IMAGES));
  });
}

export async function saveChat(id: string, messages: UIMessage[], isNew = false, updatedAt = Date.now(), unread = false) {
  const first = messages.find((m) => m.role === 'user');
  if (!first) return;
  const title = messageText(first).trim().replace(/\s+/g, ' ').slice(0, 80)
    || first.parts.find(p => p.type === 'file')?.filename || 'New chat';
  const { images, records } = splitImages(messages);
  const summary: ChatSummary = { id, title, updatedAt, unread, artifacts: indexArtifacts(id, records, updatedAt) };
  let saved = false;
  await update((index, chats, files) => {
    const write = () => {
      const keys = files.index('chat').getAllKeys(id);
      keys.onsuccess = () => {
        for (const key of keys.result) {
          const name = String((key as IDBValidKey[])[1]);
          if (!images.delete(name)) files.delete(key);
        }
        for (const [key, blob] of images) files.put({ chatId: id, key, blob });
      };
      chats.put({ id, messages: records });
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

// Only touch the summary. Reading a reply must not rewrite its images, bump
// the timestamp, or restore a chat deleted in another tab.
export function markChatRead(id: string, updatedAt: number) {
  return update(index => {
    const request = index.get(id);
    request.onsuccess = () => {
      const chat = request.result as ChatSummary | undefined;
      if (chat?.unread && chat.updatedAt === updatedAt) index.put({ ...chat, unread: false });
    };
  });
}

export function removeChat(id: string) {
  return update((index, chats, files) => {
    const keys = files.index('chat').getAllKeys(id);
    keys.onsuccess = () => keys.result.forEach(key => files.delete(key));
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
  return messages.map((message) => ({
    ...message,
    parts: message.parts.flatMap<UIMessage['parts'][number]>((part) => {
      if (part.type === 'tool-viewImage') return [];
      if (part.type === 'tool-searchWeb') {
        const sources = part.state === 'output-available' ? searchSources(part.output) : undefined;
        if (!sources) return [];
        return {
          type: part.type, toolCallId: part.toolCallId, input: {},
          state: 'output-available', output: { available: true, sources },
        };
      }
      // A stored checkpoint is never a live stream. Keep each section where it
      // appeared, including sections between text and artifact parts.
      if (part.type === 'reasoning' && part.state === 'streaming') {
        return { ...part, state: 'done' as const };
      }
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
