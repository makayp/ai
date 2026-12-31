'use client';

import {
  listChats,
  loadChat,
  removeChat,
  saveChat,
  snapshotMessages,
  type ChatSummary,
  type StoredChat,
} from '@/lib/chat-history';
import { toast } from 'sonner';
import { generateRandomUUID } from '@/lib/utils';
import type { UIMessage } from 'ai';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ArtifactStore } from './use-artifacts';

type History = {
  chats: ChatSummary[];
  current: StoredChat | null;
  activeId: string | null;
  isLoading: boolean;
  storageError: string | null;
  openChat(id: string): void;
  newChat(): void;
  deleteChat(id: string): Promise<void>;
  persist(id: string, messages: UIMessage[], first: boolean): void;
};

const HistoryContext = createContext<History | null>(null);
const unavailable = 'Could not save chat history in this browser. Check site storage and available space.';

function setChatUrl(id: string | null, replace = false) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('chat', id);
  else url.searchParams.delete('chat');
  window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
}

export function draftKey(id: string | null) {
  return id ? 'aipro:draft:' + id : 'input';
}

export function ChatHistoryProvider({ children }: { children: ReactNode }) {
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [current, setCurrent] = useState<StoredChat | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const active = useRef<string | null>(null);
  const deleted = useRef(new Set<string>());

  const start = useCallback(() => {
    const id = generateRandomUUID();
    active.current = id;
    setCurrent({ id, messages: [] });
  }, []);

  const navigate = useCallback(async (id: string | null) => {
    if (!id) return start();
    if (active.current === id) return;
    active.current = id;
    setCurrent(null);
    try {
      const chat = await loadChat(id);
      // A more recent back/forward action may have won the race.
      if (active.current !== id) return;
      if (chat) return setCurrent(chat);
      setChatUrl(null, true);
    } catch {
      if (active.current !== id) return;
      setStorageError(unavailable);
    }
    start();
  }, [start]);

  useEffect(() => {
    const restore = () => navigate(new URLSearchParams(location.search).get('chat'));
    restore();
    listChats().then(setChats).catch(() => setStorageError(unavailable));
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [navigate]);

  const persist = useCallback((id: string, messages: UIMessage[], first: boolean) => {
    if (deleted.current.has(id)) return;
    saveChat(id, messages, first).then((saved) => {
      if (!saved || deleted.current.has(id)) return;
      setStorageError(null);
      if (first && active.current === id) setChatUrl(id, true);
      setChats((previous) => [saved, ...previous.filter((chat) => chat.id !== id)]);
    }).catch(error => {
      const warning = error?.name === 'QuotaExceededError'
        ? 'Browser storage is full. Download important images and free up space to save this chat.'
        : unavailable;
      setStorageError(warning);
      toast.error(warning, { id: 'chat-storage' });
    });
  }, []);

  function newChat() {
    // A draft with no messages has no history entry.
    try {
      localStorage.removeItem(draftKey(null));
    } catch { /* Local storage can be disabled independently of IndexedDB. */ }
    if (new URLSearchParams(location.search).has('chat')) setChatUrl(null);
    start();
  }

  function openChat(id: string) {
    if (active.current === id || deleted.current.has(id)) return;
    setChatUrl(id);
    navigate(id);
  }

  async function deleteChat(id: string) {
    deleted.current.add(id);
    try {
      await removeChat(id);
    } catch (error) {
      deleted.current.delete(id);
      throw error;
    }
    try {
      localStorage.removeItem(draftKey(id));
    } catch { /* The conversation has already been deleted. */ }
    setChats((previous) => previous.filter((chat) => chat.id !== id));
    if (active.current === id) {
      setChatUrl(null, true);
      start();
    }
  }

  return (
    <HistoryContext.Provider
      value={{
        chats, current, activeId: current?.id ?? null,
        isLoading: !current, storageError, newChat, openChat, deleteChat, persist,
      }}
    >
      {children}
    </HistoryContext.Provider>
  );
}

export function useChatHistory() {
  const value = useContext(HistoryContext);
  if (!value) throw new Error('ChatHistoryProvider is missing');
  return value;
}

// Save submissions and final messages immediately. Checkpoint long streams
// periodically and flush the latest partial answer before leaving a chat.
export function usePersistChat(
  id: string,
  messages: UIMessage[],
  streaming: boolean,
  store: ArtifactStore,
  stop: () => void
) {
  const { current, persist } = useChatHistory();
  const first = useRef(!current?.messages.length);
  const previous = useRef(messages);
  const pending = useRef<UIMessage[] | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (!pending.current) return;
    const snapshot = snapshotMessages(pending.current, store.getState().artifacts);
    pending.current = null;
    persist(id, snapshot, first.current);
    first.current = false;
  }, [id, persist, store]);

  useEffect(() => {
    // Reading a saved chat must not touch its timestamp or reorder history.
    if (messages.length && previous.current !== messages) {
      pending.current = messages;
    }
    previous.current = messages;
    if (!pending.current) return;
    if (!streaming || first.current) flush();
    else timer.current ??= window.setTimeout(flush, 1000);
  }, [messages, streaming, flush]);

  useEffect(() => {
    // Transient SDK 7 artifact chunks do not update the messages array.
    const unsubscribe = store.subscribe(() => {
      const latest = previous.current;
      if (!latest.length || !latest.at(-1)?.parts.some(part =>
        part.type === 'tool-createArtifact' && part.state !== 'output-available'
      )) return;
      pending.current = latest;
      timer.current ??= window.setTimeout(flush, 1000);
    });
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      unsubscribe();
      stop();
      flush();
    };
  }, [flush, stop, store]);
}
