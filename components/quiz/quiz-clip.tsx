'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Play, RotateCcw, Snail } from 'lucide-react';
import { useVideoPlayer } from '@/hooks/use-video-player';

const SLOW_RATE = 0.75;

/**
 * A small player for the sentence of a quiz example: plays from its start to its end and stops;
 * can replay, and play slower.
 */
export function QuizClip({
  videoUrl,
  startTime,
  endTime,
  active,
}: {
  videoUrl: string;
  startTime: number;
  endTime: number;
  /** Shown now: plays the first time; stops when the question moves on. */
  active: boolean;
}) {
  const t = useTranslations('quiz');
  const containerRef = useRef<HTMLDivElement>(null);
  const player = useVideoPlayer({ containerRef, videoUrl });
  const [slow, setSlow] = useState(false);
  const playingClipRef = useRef(false);

  const { isReady, seekTo, play, pause, currentTime, playerState, setPlaybackRate } = player;

  const playClip = () => {
    seekTo(startTime);
    play();
    playingClipRef.current = true;
  };

  // Play once as soon as the player is ready.
  const autoPlayedRef = useRef(false);
  useEffect(() => {
    if (!isReady || !active || autoPlayedRef.current) return;
    autoPlayedRef.current = true;
    seekTo(startTime);
    play();
    playingClipRef.current = true;
  }, [active, isReady, play, seekTo, startTime]);

  useEffect(() => {
    if (!active) pause();
  }, [active, pause]);

  // Stop at the end of the sentence.
  useEffect(() => {
    if (!playingClipRef.current || playerState !== 'playing') return;
    if (currentTime >= endTime) {
      playingClipRef.current = false;
      pause();
    }
  }, [currentTime, endTime, pause, playerState]);

  useEffect(() => {
    if (isReady) setPlaybackRate(slow ? SLOW_RATE : 1);
  }, [isReady, setPlaybackRate, slow]);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
        <div ref={containerRef} className="absolute inset-0 [&>iframe]:h-full [&>iframe]:w-full" />
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={playClip}
          disabled={!isReady}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border px-3 text-xs font-medium hover:bg-muted disabled:opacity-50"
        >
          {playerState === 'playing' ? (
            <RotateCcw className="h-3.5 w-3.5" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          {t('playSentence')}
        </button>
        <button
          type="button"
          onClick={() => setSlow((v) => !v)}
          aria-pressed={slow}
          className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium ${
            slow ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted'
          }`}
        >
          <Snail className="h-3.5 w-3.5" />
          {t('slow')}
        </button>
      </div>
    </div>
  );
}
