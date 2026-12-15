'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { fetchTopics } from '@/lib/api/writing';
import type { WritingTopicSummary } from '@/types/writing';

interface WritingState {
  /** All topics with their versions, the most recently changed first; null while loading. */
  topics: WritingTopicSummary[] | null;
  error: string | null;
  /** Reads the topics again after something changed them. */
  refresh: () => Promise<void>;
  /** Saves what is being typed right now (set by the open editor), before a new version copies it. */
  saveRef: React.RefObject<(() => Promise<void>) | null>;
}

const WritingContext = createContext<WritingState | null>(null);

/** The writing pages' shared state: the topic list in the sidebar, and the open editor. */
export function WritingProvider({ children }: { children: React.ReactNode }) {
  const [topics, setTopics] = useState<WritingTopicSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saveRef = useRef<(() => Promise<void>) | null>(null);

  const refresh = useCallback(async () => {
    try {
      setTopics(await fetchTopics());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    fetchTopics()
      .then(setTopics)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  return (
    <WritingContext.Provider value={{ topics, error, refresh, saveRef }}>
      {children}
    </WritingContext.Provider>
  );
}

export function useWriting(): WritingState {
  const state = useContext(WritingContext);
  if (!state) throw new Error('useWriting must be used inside WritingProvider');
  return state;
}
