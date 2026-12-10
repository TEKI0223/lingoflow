'use client';

import type { useLineEdit } from '@/hooks/use-line-edit';
import type { useSubtitleLookup } from '@/hooks/use-subtitle-lookup';
import {
  diffLineWords,
  findLineChange,
  restoreLineChange,
  selectedWordsText,
} from '@/lib/utils/line-edit';
import { getWordTokens } from '@/lib/utils/subtitle-tokens';
import type { TranscriptSegment } from '@/types/transcript';

/** Editing the selected subtitle words from the lookup card (one run of words on one line). */
export interface WordEdit {
  /** The selected words as they are in the subtitle (outer punctuation left out). */
  initial: string;
  /** Saves the replacement; rejects on failure. */
  onSave: (replacement: string) => Promise<void>;
  /** When the selection touches words changed by hand: what the subtitle had ('' = added). */
  original: string | null;
  /** Puts those words back to the original; rejects on failure. */
  onRestore: () => Promise<void>;
}

interface UseWordEditOptions {
  lookup: ReturnType<typeof useSubtitleLookup>;
  segments: TranscriptSegment[];
  lineEdit: ReturnType<typeof useLineEdit>;
}

/**
 * The lookup card's word editing for the current selection (or open lookup), or null when that
 * is not one run of words on one line. Before a lookup, the words in the selection's place after
 * a change become the selection, ready to look up; a saved lookup follows its words by itself.
 */
export function useWordEdit({ lookup, segments, lineEdit }: UseWordEditOptions): WordEdit | null {
  const range = lookup.selectedRange;
  const line = range ? segments[range.s] : undefined;
  if (!range || !line) return null;

  const change = line.original_text
    ? findLineChange(diffLineWords(line.original_text, line.text), range.from, range.to)
    : null;
  const hadLookup = lookup.activeLookup !== null;
  const reselect = (from: number, count: number) => {
    if (hadLookup) return;
    if (count > 0) lookup.selectWords(range.s, from, count);
    else lookup.close();
  };

  return {
    initial: selectedWordsText(line.text, range.from, range.to),
    onSave: async (replacement) => {
      reselect(range.from, await lineEdit.replaceWords(range, replacement));
    },
    original: change ? change.original : null,
    onRestore: async () => {
      if (!change) return;
      await lineEdit.saveLine(range.s, restoreLineChange(line.text, change));
      reselect(change.from, getWordTokens(change.original).length);
    },
  };
}
