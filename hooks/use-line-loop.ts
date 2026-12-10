'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { TranscriptSegment } from '@/types/transcript';

interface LoopPlayer {
  currentTime: number;
  playerState: string;
  seekTo: (time: number) => void;
  play: () => void;
}

/**
 * Loops one subtitle line: while locked, playback that leaves the line jumps back to its start.
 * `toggle` locks the line playing now (or unlocks).
 */
export function useLineLoop(
  segments: TranscriptSegment[],
  activeSegmentIndex: number,
  player: LoopPlayer,
) {
  const [lockedIndex, setLockedIndex] = useState<number | null>(null);
  const lastSeekRef = useRef(0);
  const activeIndexRef = useRef(activeSegmentIndex);
  useEffect(() => {
    activeIndexRef.current = activeSegmentIndex;
  }, [activeSegmentIndex]);

  const toggle = useCallback(() => {
    setLockedIndex((current) => {
      if (current !== null) return null;
      const index = activeIndexRef.current;
      return index >= 0 ? index : null;
    });
  }, []);

  // New segments (upload, re-cut) may no longer have the locked line.
  const lockedSegment = lockedIndex === null ? undefined : segments[lockedIndex];
  const effectiveIndex = lockedSegment ? lockedIndex : null;

  const { currentTime, playerState, seekTo, play } = player;
  useEffect(() => {
    if (!lockedSegment || playerState !== 'playing') return;
    const outside =
      currentTime < lockedSegment.start_time - 0.15 || currentTime >= lockedSegment.end_time - 0.05;
    const now = Date.now();
    if (!outside || now - lastSeekRef.current < 250) return;
    lastSeekRef.current = now;
    seekTo(lockedSegment.start_time);
    play();
  }, [currentTime, lockedSegment, play, playerState, seekTo]);

  return { lockedIndex: effectiveIndex, isLocked: effectiveIndex !== null, toggle };
}
