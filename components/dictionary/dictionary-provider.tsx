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
import { buildVideoModeHref } from '@/lib/study-room/study-mode-routing';
import { buildEntries, normalizeText, type DictionaryEntry } from '@/lib/dictionary/entries';
import { onLookupsChange } from '@/lib/dictionary/events';
import type { DictionaryLookup } from '@/types/lookup';
import { DictionaryWindow } from './dictionary-window';

type LoadState = 'loading' | 'ready' | 'error';

interface PlayerHandle {
  videoExtId: string;
  seek: (time: number) => void;
  /** Pauses if playing; true when it did. */
  pauseIfPlaying: () => boolean;
  /** Resumes playback paused by the dictionary. */
  resume: () => void;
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
  /** Entries with lookups made since the window was last tucked away. */
  freshKeys: ReadonlySet<string>;
  /** Bumped each time the window opens on its own (not for a given entry). */
  openCount: number;
  selectedKey: string | null;
  selectEntry: (key: string | null) => void;
  /** Opens the window on the entry for a canonical form. */
  openEntry: (canonicalForm: string) => void;
  /** Plays a lookup's place: seeks the open player, or opens that video in watch mode. */
  jumpTo: (lookup: DictionaryLookup) => void;
  /** Lets the watch-mode player handle jumps within its own video. Returns the unregister function. */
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
  // Lookup ids the user has already had the chance to see in the window.
  const [seenIds, setSeenIds] = useState<ReadonlySet<string> | null>(null);
  const [openCount, setOpenCount] = useState(0);
  const lookupsRef = useRef(lookups);
  useEffect(() => {
    lookupsRef.current = lookups;
  }, [lookups]);
  const pausedByDictionaryRef = useRef(false);

  const reload = useCallback(() => {
    const loadId = ++loadIdRef.current;
    return fetchAllLookups().then(
      (next) => {
        if (loadId !== loadIdRef.current) return;
        setLookups(next);
        setSeenIds((prev) => prev ?? new Set(next.map((l) => l.id)));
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
  const freshKeys = useMemo(() => {
    const keys = new Set<string>();
    if (!seenIds) return keys;
    for (const entry of entries) {
      if (entry.occurrences.some((o) => !seenIds.has(o.id))) keys.add(entry.key);
    }
    return keys;
  }, [entries, seenIds]);

  // When an edit renames the open entry's only record, follow it to its new headword.
  useEffect(() => {
    const follow = followKeyRef.current;
    followKeyRef.current = null;
    if (!follow || !selectedKey || entries.some((e) => e.key === selectedKey)) return;
    if (entries.some((e) => e.key === follow)) setSelectedKey(follow);
  }, [entries, selectedKey]);

  const isOpenRef = useRef(false);
  const setOpen = useCallback(
    (next: boolean, forEntry = false) => {
      const wasOpen = isOpenRef.current;
      isOpenRef.current = next;
      setIsOpen(next);
      if (next && !wasOpen) {
        // Refresh in case lookups changed meanwhile, and hold the video while reading.
        void reload();
        if (!forEntry) setOpenCount((n) => n + 1);
        pausedByDictionaryRef.current = playerRef.current?.pauseIfPlaying() ?? false;
      } else if (!next && wasOpen) {
        setSeenIds(new Set(lookupsRef.current.map((l) => l.id)));
        if (pausedByDictionaryRef.current) playerRef.current?.resume();
        pausedByDictionaryRef.current = false;
      }
    },
    [reload],
  );
  const open = useCallback(() => setOpen(true), [setOpen]);
  const dock = useCallback(() => setOpen(false), [setOpen]);
  const toggle = useCallback(() => setOpen(!isOpenRef.current), [setOpen]);

  const openEntry = useCallback(
    (canonicalForm: string) => {
      setSelectedKey(normalizeText(canonicalForm));
      setOpen(true, true);
    },
    [setOpen],
  );

  const jumpTo = useCallback(
    (lookup: DictionaryLookup) => {
      const player = playerRef.current;
      if (player && player.videoExtId === lookup.videoExtId) {
        player.seek(lookup.startTime);
        return;
      }
      router.push(buildVideoModeHref(lookup.videoExtId, 'watch', lookup.startTime));
    },
    [router],
  );

  const registerPlayer = useCallback((handle: PlayerHandle) => {
    playerRef.current = handle;
    return () => {
      if (playerRef.current === handle) {
        playerRef.current = null;
        pausedByDictionaryRef.current = false;
      }
    };
  }, []);

  // D toggles the window from anywhere, except while typing; Esc tucks it away
  // unless something else (e.g. the lookup card) already used the key.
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
      freshKeys,
      openCount,
      selectedKey,
      selectEntry: setSelectedKey,
      openEntry,
      jumpTo,
      registerPlayer,
    }),
    [
      dock,
      entries,
      freshKeys,
      isOpen,
      jumpTo,
      loadState,
      lookups,
      open,
      openCount,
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
