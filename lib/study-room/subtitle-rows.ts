import type { TranscriptSegment } from '@/types/transcript';

/** The line playback is on (or the next one, between lines), moved by `rowOffset` lines. */
export function getCurrentLineIndex(
  segments: TranscriptSegment[],
  activeIndex: number,
  currentTime: number,
  rowOffset = 0,
) {
  const nextIndex = segments.findIndex((segment) => segment.start_time > currentTime);
  const baseIndex =
    activeIndex >= 0 ? activeIndex : nextIndex >= 0 ? nextIndex : Math.max(segments.length - 1, 0);
  return Math.min(Math.max(baseIndex + rowOffset, 0), segments.length - 1);
}

/** The three lines shown over the video in theater: the current line in the middle. */
export function getCenteredSubtitleRows(
  segments: TranscriptSegment[],
  activeIndex: number,
  currentTime: number,
  rowOffset = 0,
) {
  if (segments.length === 0) return [];

  const centerIndex = getCurrentLineIndex(segments, activeIndex, currentTime, rowOffset);
  const start = Math.max(0, Math.min(centerIndex - 1, segments.length - 3));

  return segments.slice(start, start + 3).map((segment, offset) => ({
    segment,
    index: start + offset,
  }));
}
