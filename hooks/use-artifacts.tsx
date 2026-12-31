'use client';

import {
  Artifact,
  ArtifactStatus,
  ArtifactStreamEvent,
} from '@/lib/ai/artifacts';
import {
  createContext,
  ReactNode,
  useContext,
  useState,
  useSyncExternalStore,
} from 'react';

export type ArtifactState = {
  artifacts: Record<string, Artifact>;
  /** The artifact currently shown in the canvas, or null when closed. */
  activeId: string | null;
};

export type ArtifactStore = ReturnType<typeof createArtifactStore>;
export const SPLIT_CANVAS_QUERY = '(min-width: 960px)';

/**
 * Minimal external store so that high-frequency streaming updates only
 * re-render the components that subscribe to the affected slice of state.
 */
export function createArtifactStore() {
  let state: ArtifactState = { artifacts: {}, activeId: null };
  // A user action always takes priority over the one automatic expansion.
  let awaitingOverflow: string | null = null;
  const listeners = new Set<() => void>();

  const setState = (updater: (prev: ArtifactState) => ArtifactState) => {
    const next = updater(state);
    if (next === state) return;
    state = next;
    listeners.forEach((listener) => listener());
  };

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** Applies a batch of data-stream events in a single update. */
    applyEvents(events: ArtifactStreamEvent[]) {
      if (events.length === 0) return;

      setState((prev) => {
        const artifacts = { ...prev.artifacts };
        let activeId = prev.activeId;

        for (const event of events) {
          if (event.type === 'artifact-start') {
            artifacts[event.id] = {
              id: event.id,
              title: event.title,
              kind: event.kind,
              language: event.language,
              content: '',
              status: 'streaming',
            };
            awaitingOverflow = event.id;
            continue;
          }

          const artifact = artifacts[event.id];
          if (!artifact) continue;

          if (event.type === 'artifact-delta') {
            artifacts[event.id] = {
              ...artifact,
              content: artifact.content + event.delta,
            };
          } else if (event.type === 'artifact-stop') {
            if (artifact.content.trim()) {
              artifacts[event.id] = { ...artifact, status: 'stopped', stopReason: event.stopReason };
            } else {
              delete artifacts[event.id];
              if (activeId === event.id) activeId = null;
            }
          } else if (event.type === 'artifact-finish') {
            artifacts[event.id] = { ...artifact, status: 'complete' };
          }
        }

        return { artifacts, activeId };
      });
    },

    openOnOverflow(id: string, canSplit: boolean) {
      if (awaitingOverflow !== id || state.artifacts[id]?.status !== 'streaming') return;
      // Consume the first overflow even on narrow screens. Rotating the device
      // later in the stream should not unexpectedly open the canvas.
      awaitingOverflow = null;
      if (!canSplit) return;
      setState(prev => ({ ...prev, activeId: id }));
    },

    /** Opens an artifact, inserting it first if it is not known yet. */
    open(id: string, fallback?: Artifact) {
      setState((prev) => {
        if (!prev.artifacts[id] && !fallback) return prev;
        awaitingOverflow = null;
        return {
          artifacts: prev.artifacts[id]
            ? prev.artifacts
            : { ...prev.artifacts, [id]: fallback! },
          activeId: id,
        };
      });
    },

    close() {
      awaitingOverflow = null;
      setState((prev) =>
        prev.activeId === null ? prev : { ...prev, activeId: null }
      );
    },

    /** Marks every artifact that is still streaming with the given status. */
    settleStreaming(status: Exclude<ArtifactStatus, 'streaming'>) {
      setState((prev) => {
        const streaming = Object.values(prev.artifacts).filter(
          (artifact) => artifact.status === 'streaming'
        );
        if (streaming.length === 0) return prev;

        const artifacts = { ...prev.artifacts };
        for (const artifact of streaming) {
          artifacts[artifact.id] = { ...artifact, status };
        }
        return { ...prev, artifacts };
      });
    },
  };
}

const ArtifactStoreContext = createContext<ArtifactStore | null>(null);

export function ArtifactProvider({
  store,
  children,
}: {
  store: ArtifactStore;
  children: ReactNode;
}) {
  return (
    <ArtifactStoreContext.Provider value={store}>
      {children}
    </ArtifactStoreContext.Provider>
  );
}

/** Creates a store that lives for the lifetime of the calling component. */
export function useCreateArtifactStore() {
  const [store] = useState(createArtifactStore);
  return store;
}

export function useArtifactStore() {
  const store = useContext(ArtifactStoreContext);
  if (!store) {
    throw new Error('useArtifactStore must be used within an ArtifactProvider');
  }
  return store;
}

/**
 * Subscribes to a slice of artifact state. The selector must return either a
 * primitive or a reference that already exists in the state.
 */
export function useArtifactSelector<T>(selector: (state: ArtifactState) => T) {
  const store = useArtifactStore();
  const getSnapshot = () => selector(store.getState());
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
