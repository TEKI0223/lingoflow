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

/** `{s, from, to}` when the positions are consecutive words of one line, else null. */
function toLineRange(positions: TokenPosition[]): { s: number; from: number; to: number } | null {
  if (positions.length === 0) return null;
  const sorted = [...positions].sort(comparePositions);
  const s = sorted[0].s;
  const ok = sorted.every((p, i) => p.s === s && p.w === sorted[0].w + i);
  return ok ? { s, from: sorted[0].w, to: sorted[sorted.length - 1].w } : null;
}

export type LookupStatus = 'idle' | 'loading' | 'error';

export interface WordPointerModifiers {
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
}

interface UseSubtitleLookupOptions {
  videoId: string;
  segments: TranscriptSegment[];
  initialLookups: WordLookup[];
  player: UseVideoPlayerReturn;
  locale: string;
}

/**
 * Selection + AI lookup state for watch-mode subtitles: click a word, drag or
 * Shift+click across lines for a phrase, Cmd/Ctrl+click for separate words.
 * Lookups are saved by the server as soon as they return.
 */
export function useSubtitleLookup({
  videoId,
  segments,
  initialLookups,
  player,
  locale,
}: UseSubtitleLookupOptions) {
  const [lookups, setLookups] = useState<WordLookup[]>(initialLookups);
  const [selection, setSelection] = useState<TokenPosition[]>([]);
  const [activeLookupId, setActiveLookupId] = useState<string | null>(null);
  const [status, setStatus] = useState<LookupStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [modelId, setModelIdState] = useState<string>(DEFAULT_MODEL_ID);
  // Moving a saved lookup onto other words: its id while the selection is being edited.
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  // The AI corrected the selection of this lookup; what the user had selected.
  const [correction, setCorrection] = useState<{
    lookupId: string;
    original: TokenPosition[];
    originalText: string;
  } | null>(null);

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
        (activeLookupId && !adjustingId ? (resolvedTokens.get(activeLookupId) ?? []) : []).map(
          (p) => positionKey(p.s, p.w),
        ),
      ),
    [activeLookupId, adjustingId, resolvedTokens],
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
    setAdjustingId(null);
    setCorrection(null);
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

  /** Selects `count` words of line `s` from word `from` (e.g. the words just typed into the line). */
  const selectWords = useCallback(
    (s: number, from: number, count: number) => {
      reset();
      setSelection(Array.from({ length: count }, (_, i) => ({ s, w: from + i })));
    },
    [reset],
  );

  /** Closes the card and leaves playback as it is (e.g. to edit the subtitle line instead). */
  const close = useCallback(() => {
    pausedByLookupRef.current = false;
    reset();
  }, [reset]);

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
      // Adjusting a saved lookup's words: every click adds or removes one word.
      if (adjustingId) {
        setSelection((prev) =>
          (prev.some((p) => positionKey(p.s, p.w) === key)
            ? prev.filter((p) => positionKey(p.s, p.w) !== key)
            : [...prev, pos]
          ).sort(comparePositions),
        );
        return;
      }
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
    [
      activeKeys,
      adjustingId,
      dismiss,
      lookupByPosition,
      pauseForLookup,
      segments,
      selectionKeys,
      status,
    ],
  );

  const onWordPointerEnter = useCallback(
    (pos: TokenPosition) => {
      if (adjustingId || !draggingRef.current || !anchorRef.current) return;
      setSelection(expandRange(segments, anchorRef.current, pos));
    },
    [adjustingId, segments],
  );

  /**
   * Looks up the selection. With `replaceId`, the new lookup takes the place
   * of that saved one (removed once the new one is saved).
   */
  /** Looks `positions` up; with `replaceId`, the new lookup replaces that saved one. */
  const lookUp = useCallback(
    async (positions: TokenPosition[], requestedText: string, replaceId?: string) => {
      if (positions.length === 0 || status === 'loading') return;
      const requestId = ++requestIdRef.current;
      setStatus('loading');
      setError(null);
      try {
        const lookup = await requestLookup({ videoId, positions, locale, modelId });
        if (replaceId) {
          await removeLookup(replaceId).catch(() => undefined);
          setLookups((prev) => prev.filter((l) => l.id !== replaceId));
        }
        // The server has saved it either way, so it always gets its underline;
        // the card only opens if this request is still the current one (not
        // dismissed with Esc or by resuming playback while it ran).
        setLookups((prev) => (prev.some((l) => l.id === lookup.id) ? prev : [...prev, lookup]));
        if (requestId !== requestIdRef.current) return;
        anchorRef.current = null;
        setSelection([]);
        setAdjustingId(null);
        setActiveLookupId(lookup.id);
        const requestedKeys = positions.map((p) => positionKey(p.s, p.w)).join(' ');
        const savedKeys = lookup.tokens.map((p) => positionKey(p.s, p.w)).join(' ');
        setCorrection(
          requestedKeys === savedKeys
            ? null
            : { lookupId: lookup.id, original: positions, originalText: requestedText },
        );
        setStatus('idle');
      } catch (err) {
        if (requestId !== requestIdRef.current) return;
        setStatus('error');
        setError(err instanceof Error ? err.message : String(err));
      }
    },
    [locale, modelId, status, videoId],
  );

  /** Looks the selection up (replacing the lookup being adjusted, if any). */
  const runLookup = useCallback(
    (replaceId?: string) => lookUp(selection, selectionText, replaceId),
    [lookUp, selection, selectionText],
  );

  /** Looks the open saved lookup's words up again; the new lookup replaces it. */
  const requery = useCallback(async () => {
    const active = lookups.find((l) => l.id === activeLookupId);
    const tokens = activeLookupId ? resolvedTokens.get(activeLookupId) : undefined;
    if (!active || !tokens?.length) return;
    await lookUp(
      tokens.map(({ s, w }) => ({ s, w })),
      active.selectedText,
      active.id,
    );
  }, [activeLookupId, lookUp, lookups, resolvedTokens]);

  const moveLookup = useCallback(async (id: string, positions: TokenPosition[]) => {
    const updated = await editLookup(id, { positions });
    setLookups((prev) => prev.map((l) => (l.id === id ? updated : l)));
    return updated;
  }, []);

  /** Start editing which words the open lookup is attached to. */
  const startAdjust = useCallback(() => {
    if (!activeLookupId) return;
    anchorRef.current = null;
    setAdjustingId(activeLookupId);
    setSelection(resolvedTokens.get(activeLookupId)?.map(({ s, w }) => ({ s, w })) ?? []);
    setError(null);
  }, [activeLookupId, resolvedTokens]);

  const cancelAdjust = useCallback(() => {
    setAdjustingId(null);
    setSelection([]);
    setError(null);
  }, []);

  /** Keep the explanation, attach it to the adjusted words. */
  const saveAdjust = useCallback(async () => {
    if (!adjustingId || selection.length === 0) return;
    await moveLookup(adjustingId, selection);
    setCorrection((c) => (c?.lookupId === adjustingId ? null : c));
    setAdjustingId(null);
    setSelection([]);
  }, [adjustingId, moveLookup, selection]);

  /** Look the adjusted words up again; the new lookup replaces the old one. */
  const requeryAdjust = useCallback(async () => {
    if (!adjustingId || selection.length === 0) return;
    await runLookup(adjustingId);
  }, [adjustingId, runLookup, selection.length]);

  /** Put an AI-corrected lookup back on the words the user had selected. */
  const undoCorrection = useCallback(async () => {
    if (!correction) return;
    await moveLookup(correction.lookupId, correction.original);
    setCorrection(null);
  }, [correction, moveLookup]);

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
    adjusting: adjustingId !== null,
    correction: correction && correction.lookupId === activeLookupId ? correction : null,
    startAdjust,
    cancelAdjust,
    saveAdjust,
    requeryAdjust,
    requery,
    undoCorrection,
    saveEdit,
    deleteActive,
    dismiss,
    close,
    selectWords,
    /** The selection (or the open saved lookup) when it is one run of words on one line. */
    selectedRange: toLineRange(
      selection.length > 0
        ? selection
        : activeLookupId
          ? (resolvedTokens.get(activeLookupId) ?? [])
          : [],
    ),
    /** Where the open saved lookup's words are now. */
    activeTokens: activeLookupId ? (resolvedTokens.get(activeLookupId) ?? []) : [],
    /** Line of the selection, or of the open saved lookup. */
    selectedLine:
      selection[0]?.s ??
      (activeLookupId ? resolvedTokens.get(activeLookupId)?.[0]?.s : undefined) ??
      null,
  };
}
