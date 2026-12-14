'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { editLookup, previewLookup, replaceLookup } from '@/lib/api/lookups';
import { positionKey, type TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { useSubtitleLookup } from '@/hooks/use-subtitle-lookup';
import type { LookupEditPayload, WordLookup } from '@/types/lookup';

interface UseLookupRequeryOptions {
  lookup: ReturnType<typeof useSubtitleLookup>;
  videoId: string;
  locale: string;
}

interface Preview {
  forId: string;
  lookup: WordLookup;
  /** The AI kept the lookup's words, so they follow any subtitle edit made meanwhile. */
  sameWords: boolean;
}

const keysOf = (list: TokenPosition[]) => list.map((p) => positionKey(p.s, p.w)).join(' ');

/** What the learner changed on the kept card while comparing (only the fields changed). */
export type CompareEdits = Pick<LookupEditPayload, 'explanation' | 'question' | 'collocations'>;

/**
 * Looking a saved lookup up again, with a question (the saved one by default): the result is not
 * saved but shown next to the saved one, and the user picks which to keep, editing it first if
 * they like. Opening another lookup (or closing the card) drops the result.
 */
export function useLookupRequery({ lookup, videoId, locale }: UseLookupRequeryOptions) {
  const { activeLookup, activeTokens, modelId, replaceInState } = lookup;
  const activeId = activeLookup?.id ?? null;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A different (or no) lookup opened: forget the result, and any request still running.
  const [shownId, setShownId] = useState(activeId);
  if (shownId !== activeId) {
    setShownId(activeId);
    setPreview(null);
    setLoading(false);
    setError(null);
  }
  const activeIdRef = useRef(activeId);
  useEffect(() => {
    activeIdRef.current = activeId;
  }, [activeId]);

  const run = useCallback(
    async (question: string | null) => {
      if (!activeLookup || activeTokens.length === 0 || loading) return;
      const forId = activeLookup.id;
      const positions = activeTokens.map(({ s, w }) => ({ s, w }));
      setLoading(true);
      setError(null);
      try {
        const result = await previewLookup({
          videoId,
          positions,
          locale,
          modelId,
          question: question?.trim() || null,
        });
        if (activeIdRef.current !== forId) return;
        setPreview({
          forId,
          lookup: result,
          sameWords: keysOf(result.tokens) === keysOf(positions),
        });
      } catch (err) {
        if (activeIdRef.current !== forId) return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (activeIdRef.current === forId) setLoading(false);
      }
    },
    [activeLookup, activeTokens, loading, locale, modelId, videoId],
  );

  /** Use the new result: it replaces the saved lookup's content (same record), then the edits. */
  const acceptNew = useCallback(
    async (edits: CompareEdits = {}) => {
      if (!preview) return;
      const { forId, lookup: next, sameWords } = preview;
      const positions = (sameWords && activeTokens.length ? activeTokens : next.tokens).map(
        ({ s, w }) => ({ s, w }),
      );
      const updated = await replaceLookup(forId, {
        positions,
        canonicalForm: next.canonicalForm,
        kind: next.kind,
        partOfSpeech: next.partOfSpeech,
        explanation: next.explanation,
        usageNote: next.usageNote,
        collocations: next.collocations,
        components: next.components,
        model: next.model,
        subtitleFix: next.subtitleFix,
        question: next.question,
        senseId: next.sense?.id ?? 'new',
        senseDefinition: next.sense?.definition ?? '',
      });
      replaceInState(Object.keys(edits).length ? await editLookup(forId, edits) : updated);
      setPreview(null);
    },
    [activeTokens, preview, replaceInState],
  );

  /**
   * Keep the saved lookup, with the edits. A subtitle fix the new result found is kept on it all
   * the same: it is about the subtitle, not the explanation.
   */
  const keepOriginal = useCallback(
    async (edits: CompareEdits = {}) => {
      if (!preview) return;
      const { forId, lookup: next } = preview;
      const payload: LookupEditPayload = { ...edits };
      const savedFix = JSON.stringify(activeLookup?.subtitleFix ?? null);
      if (next.subtitleFix && JSON.stringify(next.subtitleFix) !== savedFix) {
        payload.subtitleFix = next.subtitleFix;
      }
      if (Object.keys(payload).length) replaceInState(await editLookup(forId, payload));
      setPreview(null);
    },
    [activeLookup, preview, replaceInState],
  );

  /** Hides the new result's subtitle fix (nothing is saved yet). */
  const dismissPreviewFix = useCallback(() => {
    setPreview((prev) =>
      prev ? { ...prev, lookup: { ...prev.lookup, subtitleFix: null } } : prev,
    );
  }, []);

  return {
    run,
    loading,
    error,
    /** The new result for the open lookup, while the user compares. */
    preview: preview && preview.forId === activeId ? preview.lookup : null,
    acceptNew,
    keepOriginal,
    dismissPreviewFix,
  };
}
