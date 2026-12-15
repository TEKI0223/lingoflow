'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { claimDailyQuiz } from '@/lib/api/quiz';
import type { PlayerState } from '@/types/video';
import type { QuizItem } from '@/types/quiz';

/**
 * The quiz that pops up on the first play of the day: when the video first starts playing on this
 * page, asks the server whether today's quiz is still due; if so, pauses the video and returns the
 * questions. Closing it plays the video on.
 */
export function useDailyQuiz(player: {
  playerState: PlayerState;
  play: () => void;
  pause: () => void;
}) {
  const [items, setItems] = useState<QuizItem[] | null>(null);
  const askedRef = useRef(false);
  const { playerState, pause, play } = player;

  useEffect(() => {
    if (playerState !== 'playing' || askedRef.current) return;
    askedRef.current = true;
    void claimDailyQuiz().then((next) => {
      if (next.length === 0) return;
      pause();
      setItems(next);
    });
  }, [pause, playerState]);

  const close = useCallback(() => {
    setItems(null);
    play();
  }, [play]);

  return { items, close };
}
