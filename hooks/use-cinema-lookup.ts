'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_MODEL_ID, MODEL_OPTIONS } from '@/lib/ai/models';
import { editLookup, removeLookup, requestLookup } from '@/lib/api/lookups';
import { onLookupsChange } from '@/lib/dictionary/events';
import {
  buildSelectionText,
  attachTokenText,
  comparePositions,
  expandRange,
  positionKey,
  resolveTokenPositions,
  type TokenPosition,
} from '@/lib/utils/subtitle-tokens';
import type { UseVideoPlayerReturn } from '@/hooks/use-video-player';
import type { LookupEditPayload, WordLookup } from '@/types/lookup';
import type { TranscriptSegment } from '@/types/transcript';

const MODEL_STORAGE_KEY = 'lingo-lookup-model-id';

export type LookupStatus = 'idle' | 'loading' | 'error';

export interface WordPointerModifiers {
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}

interface UseCinemaLookupOptions {
  videoId: string;
  segments: TranscriptSegment[];
  initialLookups: WordLookup[];
  player: UseVideoPlayerReturn;
  locale: string;
}

/**
 * Selection + AI lookup state for cinema-mode subtitles: click a word, drag or
 * Shift+click across lines for a phrase, Cmd/Ctrl+click for separate words.
 * Lookups are saved by the server as soon as they return.
 */
export function useCinemaLookup({
  videoId,
  segments,
  initialLookups,
  player,
  locale,
}: UseCinemaLookupOptions) {
  const [lookups, setLookups] = useState<WordLookup[]>(initialLookups);
  const [selection, setSelection] = useState<TokenPosition[]>([]);
  const [activeLookupId, setActiveLookupId] = useState<string | null>(null);
  const [status, setStatus] = useState<LookupStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [modelId, setModelIdState] = useState<string>(DEFAULT_MODEL_ID);

  const anchorRef = useRef<TokenPosition | null>(null);
  const draggingRef = useRef(false);
  const pausedByLookupRef = useRef(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const saved = localStorage.getItem(MODEL_STORAGE_KEY);
    if (saved && MODEL_OPTIONS.some((m) => m.id === saved)) setModelIdState(saved);
  }, []);

  const setModelId = useCallback((id: string) => {
    setModelIdState(id);
    localStorage.setItem(MODEL_STORAGE_KEY, id);
  }, []);

  // Where each saved lookup sits in the current transcript (re-located when
  // the subtitles changed since it was saved). Later lookups win on overlap.
  const { resolvedTokens, lookupByPosition } = useMemo(() => {
    const resolved = new Map<string, TokenPosition[]>();
    const byPosition = new Map<string, WordLookup>();
    const ordered = [...lookups].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const lookup of ordered) {
      const tokens = resolveTokenPositions(segments, lookup.tokens, {
        start: lookup.startTime,
        end: lookup.endTime,
      });
      if (!tokens) continue;
      resolved.set(lookup.id, tokens);
      for (const tok of tokens) byPosition.set(positionKey(tok.s, tok.w), lookup);
    }
    return { resolvedTokens: resolved, lookupByPosition: byPosition };
  }, [lookups, segments]);

  const activeLookup = useMemo(
    () => lookups.find((l) => l.id === activeLookupId) ?? null,
    [activeLookupId, lookups],
  );

  const selectionKeys = useMemo(
    () => new Set(selection.map((p) => positionKey(p.s, p.w))),
    [selection],
  );
  const activeKeys = useMemo(
    () =>
      new Set(
        (activeLookupId ? (resolvedTokens.get(activeLookupId) ?? []) : []).map((p) =>
          positionKey(p.s, p.w),
        ),
      ),
    [activeLookupId, resolvedTokens],
  );

  const selectionText = useMemo(() => {
    const tokens = attachTokenText(segments, selection);
    return tokens ? buildSelectionText(segments, tokens) : '';
  }, [segments, selection]);

  const pauseForLookup = useCallback(() => {
    if (player.playerState === 'playing') {
      pausedByLookupRef.current = true;
      player.pause();
    }
  }, [player]);

  const reset = useCallback(() => {
    requestIdRef.current++;
    anchorRef.current = null;
    draggingRef.current = false;
    setSelection([]);
    setActiveLookupId(null);
    setStatus('idle');
    setError(null);
  }, []);

  /** Close everything and resume playback if the lookup paused it. */
  const dismiss = useCallback(() => {
    reset();
    if (pausedByLookupRef.current) {
      pausedByLookupRef.current = false;
      player.play();
    }
  }, [player, reset]);

  // Playback resumed some other way (space, click on video): drop the card.
  const isOpen = selection.length > 0 || activeLookupId !== null;
  useEffect(() => {
    if (player.playerState === 'playing' && isOpen && !draggingRef.current) {
      pausedByLookupRef.current = false;
      reset();
    }
    // Only react to playback changes, not to the card opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.playerState]);

  useEffect(() => {
    const stopDrag = () => {
      draggingRef.current = false;
    };
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, []);

  // Edits and deletes made elsewhere (the pocket dictionary) update the subtitles too.
  useEffect(
    () =>
      onLookupsChange((change) => {
        if (change.type === 'updated') {
          setLookups((prev) => prev.map((l) => (l.id === change.lookup.id ? change.lookup : l)));
        } else if (change.type === 'deleted') {
          setLookups((prev) => prev.filter((l) => l.id !== change.id));
          setActiveLookupId((id) => (id === change.id ? null : id));
        }
      }),
    [],
  );

  const onWordPointerDown = useCallback(
    (pos: TokenPosition, mods: WordPointerModifiers) => {
      if (status === 'loading') return;
      const key = positionKey(pos.s, pos.w);
      const plain = !mods.shiftKey && !mods.metaKey && !mods.ctrlKey;
      // A second plain click on the current selection or on the open lookup's
      // words closes it again (and resumes playback if the lookup paused it).
      if (plain && (selectionKeys.has(key) || activeKeys.has(key))) {
        dismiss();
        return;
      }
      pauseForLookup();
      setError(null);
      setStatus('idle');

      const additive = mods.metaKey || mods.ctrlKey;
      const saved = lookupByPosition.get(key);
      if (saved && !additive && !mods.shiftKey) {
        anchorRef.current = null;
        setSelection([]);
        setActiveLookupId(saved.id);
        return;
      }

      setActiveLookupId(null);
      if (mods.shiftKey && anchorRef.current) {
        setSelection(expandRange(segments, anchorRef.current, pos));
        return;
      }
      if (additive) {
        anchorRef.current = pos;
        setSelection((prev) => {
          const exists = prev.some((p) => positionKey(p.s, p.w) === key);
          const next = exists ? prev.filter((p) => positionKey(p.s, p.w) !== key) : [...prev, pos];
          return next.sort(comparePositions);
        });
        return;
      }
      anchorRef.current = pos;
      draggingRef.current = true;
      setSelection([pos]);
    },
    [activeKeys, dismiss, lookupByPosition, pauseForLookup, segments, selectionKeys, status],
  );

  const onWordPointerEnter = useCallback(
    (pos: TokenPosition) => {
      if (!draggingRef.current || !anchorRef.current) return;
      setSelection(expandRange(segments, anchorRef.current, pos));
    },
    [segments],
  );

  const runLookup = useCallback(async () => {
    if (selection.length === 0 || status === 'loading') return;
    const requestId = ++requestIdRef.current;
    setStatus('loading');
    setError(null);
    try {
      const lookup = await requestLookup({ videoId, positions: selection, locale, modelId });
      // The server has saved it either way, so it always gets its underline;
      // the card only opens if this request is still the current one (not
      // dismissed with Esc or by resuming playback while it ran).
      setLookups((prev) => (prev.some((l) => l.id === lookup.id) ? prev : [...prev, lookup]));
      if (requestId !== requestIdRef.current) return;
      anchorRef.current = null;
      setSelection([]);
      setActiveLookupId(lookup.id);
      setStatus('idle');
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setStatus('error');
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [locale, modelId, selection, status, videoId]);

  const saveEdit = useCallback(async (id: string, payload: LookupEditPayload) => {
    const updated = await editLookup(id, payload);
    setLookups((prev) => prev.map((l) => (l.id === id ? updated : l)));
    return updated;
  }, []);

  const deleteActive = useCallback(async () => {
    if (!activeLookupId) return;
    await removeLookup(activeLookupId);
    setLookups((prev) => prev.filter((l) => l.id !== activeLookupId));
    dismiss();
  }, [activeLookupId, dismiss]);

  return {
    lookups,
    selection,
    selectionKeys,
    selectionText,
    activeLookup,
    activeKeys,
    lookupByPosition,
    status,
    error,
    isOpen,
    modelId,
    setModelId,
    onWordPointerDown,
    onWordPointerEnter,
    runLookup,
    saveEdit,
    deleteActive,
    dismiss,
  };
}
