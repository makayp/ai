'use client';

import {
  listChats,
  loadChat,
  markChatRead,
  removeChat,
  saveChat,
  snapshotMessages,
  type ChatSummary,
  type StoredChat,
} from '@/lib/chat-history';
import { toast } from 'sonner';
import { generateRandomUUID } from '@/lib/utils';
import type { ChatStatus, UIMessage } from 'ai';
import { useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { ArtifactStore } from './use-artifacts';

type History = {
  chats: ChatSummary[];
  current: StoredChat | null;
  activeId: string | null;
  isLoading: boolean;
  storageError: string | null;
  running: ReadonlyMap<string, StoredChat>;
  setRunning(chat: StoredChat, busy: boolean): void;
  selectRoute(id: string | null): void;
  newChat(): void;
  deleteChat(id: string): Promise<void>;
  persist(id: string, messages: UIMessage[], first: boolean, updatedAt: number, completed: boolean): void;
};

const HistoryContext = createContext<History | null>(null);
const unavailable = 'Could not save chat history in this browser. Check site storage and available space.';

export function chatPath(id: string) {
  return '/chat/' + encodeURIComponent(id);
}

export function draftKey(id: string | null) {
  return id ? 'aipro:draft:' + id : 'input';
}

export function ChatHistoryProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [current, setCurrent] = useState<StoredChat | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const active = useRef<string | null>(null);
  const deleted = useRef(new Set<string>());
  const live = useRef(new Map<string, StoredChat>());
  const [running, publishRunning] = useState<ReadonlyMap<string, StoredChat>>(live.current);

  const setRunning = useCallback((chat: StoredChat, busy: boolean) => {
    if (live.current.has(chat.id) === busy || (busy && deleted.current.has(chat.id))) return;
    const next = new Map(live.current);
    if (busy) next.set(chat.id, chat);
    else next.delete(chat.id);
    live.current = next;
    publishRunning(next);
  }, []);

  const start = useCallback(() => {
    const id = generateRandomUUID();
    active.current = id;
    setCurrent({ id, messages: [] });
  }, []);

  const selectRoute = useCallback(async (id: string | null) => {
    if (!id) {
      const legacy = new URLSearchParams(location.search).get('chat');
      if (legacy) {
        router.replace(chatPath(legacy), { scroll: false });
        return;
      }
      return start();
    }
    if (active.current === id) return;
    active.current = id;
    const session = live.current.get(id);
    if (session) return setCurrent(session);
    try {
      // Keep the current UI until the next record is ready. A newer navigation
      // always wins, including back/forward during a slow image load.
      const chat = await loadChat(id);
      if (active.current !== id) return;
      if (chat && !deleted.current.has(id)) return setCurrent(chat);
    } catch {
      if (active.current !== id) return;
      setStorageError(unavailable);
    }
    router.replace('/', { scroll: false });
  }, [router, start]);

  useEffect(() => {
    let cancelled = false;
    listChats().then(list => {
      if (!cancelled) setChats(list);
    }).catch(() => {
      if (!cancelled) setStorageError(unavailable);
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const opened = chats.find(chat => chat.id === current?.id && chat.unread);
    if (!opened) return;
    setChats(list => list.map(chat => chat === opened ? { ...chat, unread: false } : chat));
    markChatRead(opened.id, opened.updatedAt).catch(() => setStorageError(unavailable));
  }, [current, chats]);

  const persist = useCallback((id: string, messages: UIMessage[], first: boolean, updatedAt: number, completed: boolean) => {
    if (deleted.current.has(id)) return;
    const unread = completed && active.current !== id;
    if (unread) setChats(list => list.map(chat => chat.id === id ? { ...chat, unread } : chat));
    saveChat(id, messages, first, updatedAt, unread).then((saved) => {
      if (!saved || deleted.current.has(id)) return;
      setStorageError(null);
      if (first && active.current === id) router.replace(chatPath(id), { scroll: false });
      setChats(previous => {
        // Streaming checkpoints update storage without moving sidebar entries.
        if (previous.some(c => c.id === id && c.updatedAt === saved.updatedAt && c.title === saved.title && c.unread === saved.unread &&
          JSON.stringify(c.artifacts) === JSON.stringify(saved.artifacts))) return previous;
        return [saved, ...previous.filter(c => c.id !== id)].sort((a, b) => b.updatedAt - a.updatedAt);
      });
    }).catch(error => {
      const warning = error?.name === 'QuotaExceededError'
        ? 'Browser storage is full. Download important images and free up space to save this chat.'
        : unavailable;
      setStorageError(warning);
      toast.error(warning, { id: 'chat-storage' });
    });
  }, [router]);

  function newChat() {
    // A draft with no messages has no history entry.
    try {
      localStorage.removeItem(draftKey(null));
    } catch { /* Local storage can be disabled independently of IndexedDB. */ }
    if (location.pathname === '/' && !location.search) start();
    else router.push('/', { scroll: false });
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
    const session = live.current.get(id);
    if (session) setRunning(session, false);
    if (active.current === id) router.replace('/', { scroll: false });
  }

  return (
    <HistoryContext.Provider
      value={{
        chats, current, activeId: current?.id ?? null,
        isLoading, storageError, newChat, selectRoute, deleteChat, persist, running, setRunning,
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
// periodically. Run this hook in the session, independent of the visible pane.
export function usePersistChat(
  session: StoredChat,
  messages: UIMessage[],
  status: ChatStatus,
  store: ArtifactStore,
  completed: RefObject<boolean>
) {
  const { id } = session;
  const { persist, setRunning } = useChatHistory();
  const first = useRef(!session.messages.length);
  const updatedAt = useRef(0);
  const streaming = status === 'streaming';
  const busy = streaming || status === 'submitted';
  const previous = useRef(messages);
  const pending = useRef<UIMessage[] | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const flush = useCallback((finished = false) => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    if (!pending.current) return;
    const snapshot = snapshotMessages(pending.current, store.getState().artifacts);
    pending.current = null;
    persist(id, snapshot, first.current, updatedAt.current, finished);
    first.current = false;
  }, [id, persist, store]);

  useEffect(() => {
    if (status === 'submitted' || !updatedAt.current) updatedAt.current = Date.now();
    // Reading a saved chat must not touch its timestamp or reorder history.
    const finished = status === 'ready' && completed.current;
    if (finished) completed.current = false;
    if (messages.length && (previous.current !== messages || finished)) {
      pending.current = messages;
    }
    previous.current = messages;
    if (!pending.current) return;
    if (!streaming || first.current) flush(finished);
    else timer.current ??= window.setTimeout(flush, 1000);
  }, [messages, status, streaming, flush, completed]);

  // Release the background session only after its final snapshot was queued.
  useEffect(() => {
    setRunning(session, busy);
  }, [busy, session, setRunning]);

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
    const checkpoint = () => flush();
    window.addEventListener('pagehide', checkpoint);
    return () => {
      window.removeEventListener('pagehide', checkpoint);
      unsubscribe();
      flush();
    };
  }, [flush, store]);
}
