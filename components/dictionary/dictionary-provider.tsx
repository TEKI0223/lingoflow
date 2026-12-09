'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRouter } from '@/i18n/navigation';
import { fetchAllLookups } from '@/lib/api/lookups';
import { buildEntries, normalizeText, type DictionaryEntry } from '@/lib/dictionary/entries';
import { onLookupsChange } from '@/lib/dictionary/events';
import type { DictionaryLookup } from '@/types/lookup';
import { DictionaryWindow } from './dictionary-window';

type LoadState = 'loading' | 'ready' | 'error';

interface PlayerHandle {
  videoExtId: string;
  seek: (time: number) => void;
}

interface DictionaryContextValue {
  entries: DictionaryEntry[];
  lookups: DictionaryLookup[];
  loadState: LoadState;
  reload: () => void;
  isOpen: boolean;
  open: () => void;
  dock: () => void;
  toggle: () => void;
  selectedKey: string | null;
  selectEntry: (key: string | null) => void;
  /** Opens the window on the entry for a canonical form. */
  openEntry: (canonicalForm: string) => void;
  /** Plays a lookup's place: seeks the open player, or opens that video in cinema mode. */
  jumpTo: (lookup: DictionaryLookup) => void;
  /** Lets the cinema player handle jumps within its own video. Returns the unregister function. */
  registerPlayer: (handle: PlayerHandle) => () => void;
}

const DictionaryContext = createContext<DictionaryContextValue | null>(null);

export function usePocketDictionary() {
  return useContext(DictionaryContext);
}

function isTypingTarget(el: Element | null) {
  if (!(el instanceof HTMLElement)) return false;
  return (
    el.tagName === 'INPUT' ||
    el.tagName === 'TEXTAREA' ||
    el.tagName === 'SELECT' ||
    el.isContentEditable
  );
}

/** App-wide pocket dictionary: every saved lookup, in a floating window opened with D. */
export function DictionaryProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [lookups, setLookups] = useState<DictionaryLookup[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [isOpen, setIsOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const playerRef = useRef<PlayerHandle | null>(null);
  const loadIdRef = useRef(0);
  const followKeyRef = useRef<string | null>(null);

  const reload = useCallback(() => {
    const loadId = ++loadIdRef.current;
    return fetchAllLookups().then(
      (next) => {
        if (loadId !== loadIdRef.current) return;
        setLookups(next);
        setLoadState('ready');
      },
      () => {
        if (loadId !== loadIdRef.current) return;
        setLoadState((s) => (s === 'ready' ? s : 'error'));
      },
    );
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Stay in step with lookups made, edited or deleted anywhere in the app.
  useEffect(
    () =>
      onLookupsChange((change) => {
        if (change.type === 'created') {
          void reload();
        } else if (change.type === 'updated') {
          followKeyRef.current = normalizeText(change.lookup.canonicalForm);
          setLookups((prev) =>
            prev.map((l) =>
              l.id === change.lookup.id
                ? { ...change.lookup, videoExtId: l.videoExtId, videoTitle: l.videoTitle }
                : l,
            ),
          );
        } else {
          setLookups((prev) => prev.filter((l) => l.id !== change.id));
        }
      }),
    [reload],
  );

  const entries = useMemo(() => buildEntries(lookups), [lookups]);

  // When an edit renames the open entry's only record, follow it to its new headword.
  useEffect(() => {
    const follow = followKeyRef.current;
    followKeyRef.current = null;
    if (!follow || !selectedKey || entries.some((e) => e.key === selectedKey)) return;
    if (entries.some((e) => e.key === follow)) setSelectedKey(follow);
  }, [entries, selectedKey]);

  const isOpenRef = useRef(false);
  const setOpen = useCallback(
    (next: boolean) => {
      // Refresh whenever the window comes out, in case lookups changed meanwhile.
      if (next && !isOpenRef.current) void reload();
      isOpenRef.current = next;
      setIsOpen(next);
    },
    [reload],
  );
  const open = useCallback(() => setOpen(true), [setOpen]);
  const dock = useCallback(() => setOpen(false), [setOpen]);
  const toggle = useCallback(() => setOpen(!isOpenRef.current), [setOpen]);

  const openEntry = useCallback(
    (canonicalForm: string) => {
      setSelectedKey(normalizeText(canonicalForm));
      open();
    },
    [open],
  );

  const jumpTo = useCallback(
    (lookup: DictionaryLookup) => {
      const player = playerRef.current;
      if (player && player.videoExtId === lookup.videoExtId) {
        player.seek(lookup.startTime);
        return;
      }
      router.push(`/video/${encodeURIComponent(lookup.videoExtId)}/cinema?t=${Math.floor(lookup.startTime)}`);
    },
    [router],
  );

  const registerPlayer = useCallback((handle: PlayerHandle) => {
    playerRef.current = handle;
    return () => {
      if (playerRef.current === handle) playerRef.current = null;
    };
  }, []);

  // D toggles the window from anywhere, except while typing; Esc tucks it away
  // unless something else (e.g. the cinema lookup card) already used the key.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isOpenRef.current && !e.defaultPrevented) dock();
        return;
      }
      if (e.code !== 'KeyD' || e.repeat || e.isComposing) return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (isTypingTarget(document.activeElement)) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dock, toggle]);

  const value = useMemo<DictionaryContextValue>(
    () => ({
      entries,
      lookups,
      loadState,
      reload: () => {
        setLoadState((s) => (s === 'ready' ? s : 'loading'));
        void reload();
      },
      isOpen,
      open,
      dock,
      toggle,
      selectedKey,
      selectEntry: setSelectedKey,
      openEntry,
      jumpTo,
      registerPlayer,
    }),
    [
      dock,
      entries,
      isOpen,
      jumpTo,
      loadState,
      lookups,
      open,
      openEntry,
      registerPlayer,
      reload,
      selectedKey,
      toggle,
    ],
  );

  return (
    <DictionaryContext.Provider value={value}>
      {children}
      <DictionaryWindow />
    </DictionaryContext.Provider>
  );
}
