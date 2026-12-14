'use client';

import { useCallback, useEffect, useRef } from 'react';
import { MIN_RESUME_SECONDS, resumePosition } from '@/lib/utils/playback-progress';
import type { PlayerState } from '@/types/video';

interface UsePlaybackProgressOptions {
  videoId: string;
  /** Where the user left off last time (saved on the server). */
  initialPosition: number;
  currentTime: number;
  duration: number;
  isReady: boolean;
  playerState: PlayerState;
  seekTo: (time: number) => void;
}

const SAVE_INTERVAL_MS = 5000;
const MIN_SAVE_DELTA_SECONDS = 2;

/** Sends the position to the server; with `leaving`, by beacon so it survives the page closing. */
function sendProgress(videoId: string, position: number, duration: number, leaving = false) {
  const body = JSON.stringify({ videoId, position, duration });
  if (leaving && navigator.sendBeacon) {
    navigator.sendBeacon('/api/progress', new Blob([body], { type: 'application/json' }));
    return;
  }
  void fetch('/api/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

/** Resumes a video where the user left off, and saves the position while they watch. */
export function usePlaybackProgress({
  videoId,
  initialPosition,
  currentTime,
  duration,
  isReady,
  playerState,
  seekTo,
}: UsePlaybackProgressOptions) {
  const restoredRef = useRef(false);
  const currentTimeRef = useRef(currentTime);
  const durationRef = useRef(duration);
  const playerStateRef = useRef(playerState);
  const lastSavedAtRef = useRef(0);
  const lastSavedPositionRef = useRef(0);
  // Nothing is saved before the user has played: just opening a video is not watching it.
  const startedRef = useRef(false);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    playerStateRef.current = playerState;
    if (playerState === 'playing') startedRef.current = true;
  }, [playerState]);

  useEffect(() => {
    restoredRef.current = false;
    startedRef.current = false;
    lastSavedAtRef.current = 0;
    lastSavedPositionRef.current = 0;
  }, [videoId]);

  useEffect(() => {
    if (!isReady || restoredRef.current) return;
    restoredRef.current = true;
    const position = resumePosition(initialPosition, durationRef.current);
    if (position > 0) seekTo(position);
  }, [initialPosition, isReady, seekTo, videoId]);

  const save = useCallback(
    (leaving = false) => {
      if (!startedRef.current) return;
      const ended = playerStateRef.current === 'ended';
      const rawPosition = currentTimeRef.current;
      if (!ended && rawPosition < MIN_RESUME_SECONDS) return;
      const position = ended ? 0 : resumePosition(rawPosition, durationRef.current);
      sendProgress(videoId, position, durationRef.current, leaving);
    },
    [videoId],
  );

  useEffect(() => {
    if (!isReady || playerState === 'unstarted' || playerState === 'cued') return;

    const now = Date.now();
    const shouldSaveImmediately = playerState === 'paused' || playerState === 'ended';
    const movedEnough =
      Math.abs(currentTime - lastSavedPositionRef.current) >= MIN_SAVE_DELTA_SECONDS;
    const intervalElapsed = now - lastSavedAtRef.current >= SAVE_INTERVAL_MS;

    if (!shouldSaveImmediately && (!movedEnough || !intervalElapsed)) return;

    lastSavedAtRef.current = now;
    lastSavedPositionRef.current = currentTime;
    save();
  }, [currentTime, isReady, playerState, save]);

  useEffect(() => {
    const handlePageHide = () => save(true);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      save(true);
    };
  }, [save]);
}
