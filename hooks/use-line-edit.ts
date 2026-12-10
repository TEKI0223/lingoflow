'use client';

import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import { editTranscriptLine, LineEditRequestError } from '@/lib/api/transcripts';
import { replaceLineWords } from '@/lib/utils/line-edit';
import type { useSubtitleLookup } from '@/hooks/use-subtitle-lookup';
import type { UseVideoPlayerReturn } from '@/hooks/use-video-player';
import type { TranscriptSegment } from '@/types/transcript';

interface UseLineEditOptions {
  videoId: string;
  segments: TranscriptSegment[];
  setSegments: Dispatch<SetStateAction<TranscriptSegment[]>>;
  player: UseVideoPlayerReturn;
  lookup: ReturnType<typeof useSubtitleLookup>;
  /** Called with a message when saving fails (`conflict` when the line changed meanwhile). */
  onError: (error: { conflict: boolean; message: string }) => void;
  /** Called when the editor closes, to give keyboard shortcuts their focus back. */
  onDone: () => void;
}

/** Editing one subtitle line by hand: which line is open, and saving it. */
export function useLineEdit({
  videoId,
  segments,
  setSegments,
  player,
  lookup,
  onError,
  onDone,
}: UseLineEditOptions) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const start = useCallback(
    (index: number | null) => {
      if (index === null || index < 0 || index >= segments.length) return;
      if (player.playerState === 'playing') player.pause();
      lookup.close();
      setEditingIndex(index);
    },
    [segments.length, lookup, player],
  );

  const cancel = useCallback(() => {
    setEditingIndex(null);
    onDone();
  }, [onDone]);

  /** Saves new text for line `index`; reports and rethrows failures. */
  const commit = useCallback(
    async (index: number, text: string) => {
      try {
        const segment = await editTranscriptLine({
          videoId,
          index,
          expectedText: segments[index].text,
          text,
        });
        setSegments((prev) => prev.map((s, i) => (i === index ? segment : s)));
      } catch (err) {
        onError({
          conflict: err instanceof LineEditRequestError && err.code === 'conflict',
          message: (err as Error).message,
        });
        throw err;
      }
    },
    [onError, segments, setSegments, videoId],
  );

  /** Saves the open line editor. Rejects when saving failed, so the editor stays open. */
  const save = useCallback(
    async (text: string) => {
      if (editingIndex === null) return;
      await commit(editingIndex, text);
      setEditingIndex(null);
      onDone();
    },
    [commit, editingIndex, onDone],
  );

  /**
   * Replaces words `from`..`to` of line `s` (from the lookup card). Returns how many words were
   * put in their place. Rejects when saving failed.
   */
  const replaceWords = useCallback(
    async (range: { s: number; from: number; to: number }, replacement: string) => {
      const { text, wordCount } = replaceLineWords(
        segments[range.s].text,
        range.from,
        range.to,
        replacement,
      );
      await commit(range.s, text);
      return wordCount;
    },
    [commit, segments],
  );

  return { editingIndex, start, cancel, save, replaceWords, saveLine: commit };
}
