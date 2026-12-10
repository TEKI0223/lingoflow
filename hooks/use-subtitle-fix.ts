'use client';

import type { useLineEdit } from '@/hooks/use-line-edit';
import type { useSubtitleLookup } from '@/hooks/use-subtitle-lookup';
import { applySubtitleFix, locateSubtitleFix } from '@/lib/utils/subtitle-fix';
import type { TranscriptSegment } from '@/types/transcript';

/** The subtitle fix the AI suggested for the open lookup, with what the card can do with it. */
export interface SubtitleFixAction {
  wrong: string;
  correct: string;
  /** Replaces the wrong words in the subtitle; rejects on failure. */
  onApply: () => Promise<void>;
  /** Hides the suggestion for good; rejects on failure. */
  onDismiss: () => Promise<void>;
}

interface UseSubtitleFixOptions {
  lookup: ReturnType<typeof useSubtitleLookup>;
  segments: TranscriptSegment[];
  lineEdit: ReturnType<typeof useLineEdit>;
}

/**
 * The open lookup's suggested subtitle fix, while its wrong words are still in the line. Once
 * applied it goes away by itself; restoring the original words brings it back.
 */
export function useSubtitleFix({
  lookup,
  segments,
  lineEdit,
}: UseSubtitleFixOptions): SubtitleFixAction | null {
  const active = lookup.activeLookup;
  const fix = active?.subtitleFix;
  if (!active || !fix) return null;
  const at = locateSubtitleFix(segments, lookup.activeTokens, fix.wrong);
  if (!at) return null;

  return {
    wrong: fix.wrong,
    correct: fix.correct,
    onApply: async () => {
      const text = applySubtitleFix(segments[at.s].text, at.from, at.to, fix.correct);
      await lineEdit.saveLine(at.s, text);
    },
    onDismiss: async () => {
      await lookup.saveEdit(active.id, { dismissSubtitleFix: true });
    },
  };
}
