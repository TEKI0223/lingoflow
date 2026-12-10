'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CheckCircle2, TriangleAlert } from 'lucide-react';
import { useTranscriptSync } from '@/hooks/use-transcript-sync';
import { useVideoPlayer } from '@/hooks/use-video-player';
import { useCinemaLookup } from '@/hooks/use-cinema-lookup';
import { usePlaybackProgress } from '@/hooks/use-playback-progress';
import { SubtitleUploadPanel } from '@/components/transcript/subtitle-upload-panel';
import { VideoProgressLine } from '@/components/video/video-progress-line';
import { useSeekStep, VideoTransportControls } from '@/components/video/video-transport-controls';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { LogoutButton } from '@/components/layout/logout-button';
import { ThemeSwitcher } from '@/components/layout/theme-switcher';
import { VideoSessionHeader } from './video-session-header';
import { CinemaSubtitleLine } from './cinema-subtitle-line';
import { LookupCard } from './lookup-card';
import { PriorLookupHint } from '@/components/dictionary/prior-lookup-hint';
import { usePocketDictionary } from '@/components/dictionary/dictionary-provider';
import type { WordLookup } from '@/types/lookup';
import type { TranscriptSegment } from '@/types/transcript';

interface CinemaRoomProps {
  videoId: string;
  title?: string | null;
  videoUrl: string;
  segments: TranscriptSegment[];
  initialLookups?: WordLookup[];
  transcriptError?: string;
  /** Seconds to start playback at (?t=…, e.g. a jump from the pocket dictionary). */
  startTime?: number;
}

type FeedbackState = {
  tone: 'success' | 'error';
  text: string;
} | null;

const HEADER_IDLE_MS = 1600;

function getCenteredSubtitleRows(
  segments: TranscriptSegment[],
  activeIndex: number,
  currentTime: number,
  rowOffset = 0,
) {
  if (segments.length === 0) return [];

  const nextIndex = segments.findIndex((segment) => segment.start_time > currentTime);
  const baseIndex =
    activeIndex >= 0 ? activeIndex : nextIndex >= 0 ? nextIndex : Math.max(segments.length - 1, 0);
  const centerIndex = Math.min(Math.max(baseIndex + rowOffset, 0), segments.length - 1);
  const start = Math.max(0, Math.min(centerIndex - 1, segments.length - 3));

  return segments.slice(start, start + 3).map((segment, offset) => ({
    segment,
    index: start + offset,
  }));
}

export function CinemaRoom({
  videoId,
  title,
  videoUrl,
  segments: initialSegments,
  initialLookups = [],
  transcriptError,
  startTime,
}: CinemaRoomProps) {
  const t = useTranslations('studyRoom');
  const locale = useLocale();
  const shellRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const headerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headerHoveredRef = useRef(false);
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>(initialSegments);
  const [feedback, setFeedback] = useState<FeedbackState>(null);
  const [showHeader, setShowHeader] = useState(true);
  // While paused, ↑/↓ shifts the visible subtitle window to earlier/later lines.
  const [rowOffset, setRowOffset] = useState(0);
  const seekStep = useSeekStep();

  const player = useVideoPlayer({ containerRef, videoUrl });
  usePlaybackProgress({
    videoId,
    currentTime: player.currentTime,
    duration: player.duration,
    isReady: player.isReady,
    playerState: player.playerState,
    seekTo: player.seekTo,
  });
  // A ?t= start time wins over the restored progress (this effect runs after it).
  const startAppliedRef = useRef(false);
  useEffect(() => {
    if (!player.isReady || startTime === undefined || startAppliedRef.current) return;
    startAppliedRef.current = true;
    player.seekTo(startTime);
    const url = new URL(window.location.href);
    url.searchParams.delete('t');
    window.history.replaceState(window.history.state, '', url);
  }, [player, startTime]);

  // Pocket dictionary jumps within this video seek here instead of reloading the page.
  const dictionary = usePocketDictionary();
  const seekRef = useRef(player.seekTo);
  useEffect(() => {
    seekRef.current = player.seekTo;
  }, [player.seekTo]);
  const livePlayerRef = useRef(player);
  useEffect(() => {
    livePlayerRef.current = player;
  }, [player]);
  const lookupOpenRef = useRef(false);
  const registerPlayer = dictionary?.registerPlayer;
  useEffect(
    () =>
      registerPlayer?.({
        videoExtId: videoId,
        seek: (time) => seekRef.current(time),
        pauseIfPlaying: () => {
          if (livePlayerRef.current.playerState !== 'playing') return false;
          livePlayerRef.current.pause();
          return true;
        },
        // Stay paused if a lookup card was opened while the dictionary was out.
        resume: () => {
          if (!lookupOpenRef.current) livePlayerRef.current.play();
        },
      }),
    [registerPlayer, videoId],
  );

  const { activeSegmentIndex } = useTranscriptSync(liveSegments, player.currentTime);
  const lookup = useCinemaLookup({
    videoId,
    segments: liveSegments,
    initialLookups,
    player,
    locale,
  });
  useEffect(() => {
    lookupOpenRef.current = lookup.isOpen;
  }, [lookup.isOpen]);

  // Snap back to the live subtitle window whenever playback resumes.
  const [lastPlayerState, setLastPlayerState] = useState(player.playerState);
  if (player.playerState !== lastPlayerState) {
    setLastPlayerState(player.playerState);
    if (player.playerState === 'playing') setRowOffset(0);
  }

  const subtitleRows = useMemo(
    () => getCenteredSubtitleRows(liveSegments, activeSegmentIndex, player.currentTime, rowOffset),
    [activeSegmentIndex, liveSegments, player.currentTime, rowOffset],
  );

  const handleSubtitleUploaded = useCallback(
    (segments: TranscriptSegment[]) => {
      setLiveSegments(segments);
      setFeedback({ tone: 'success', text: t('subtitleUploadSuccess') });
    },
    [t],
  );

  const clearHeaderTimer = useCallback(() => {
    if (headerTimerRef.current) {
      clearTimeout(headerTimerRef.current);
      headerTimerRef.current = null;
    }
  }, []);

  const scheduleHeaderHide = useCallback(() => {
    clearHeaderTimer();
    headerTimerRef.current = setTimeout(() => {
      if (!headerHoveredRef.current) {
        setShowHeader(false);
      }
    }, HEADER_IDLE_MS);
  }, [clearHeaderTimer]);

  const revealHeader = useCallback(() => {
    setShowHeader(true);
    scheduleHeaderHide();
  }, [scheduleHeaderHide]);

  const focusKeyboardSurface = useCallback(() => {
    shellRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    scheduleHeaderHide();
    return clearHeaderTimer;
  }, [clearHeaderTimer, scheduleHeaderHide]);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const target = document.activeElement as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === 'Escape' && lookup.adjusting) {
        e.preventDefault();
        lookup.cancelAdjust();
        return;
      }
      if (e.key === 'Escape' && lookup.isOpen) {
        e.preventDefault();
        lookup.dismiss();
        return;
      }
      if (
        e.key === 'Enter' &&
        lookup.adjusting &&
        lookup.selection.length > 0 &&
        lookup.status !== 'loading'
      ) {
        e.preventDefault();
        void lookup.saveAdjust();
        return;
      }

      if (
        e.key === 'Enter' &&
        lookup.selection.length > 0 &&
        !lookup.activeLookup &&
        lookup.status !== 'loading'
      ) {
        e.preventDefault();
        void lookup.runLookup();
        return;
      }

      if (
        (e.key === 'ArrowUp' || e.key === 'ArrowDown') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        player.playerState !== 'playing'
      ) {
        e.preventDefault();
        setRowOffset((offset) => offset + (e.key === 'ArrowUp' ? -1 : 1));
        return;
      }

      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        player.togglePlay();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          player.seekBy(-seekStep);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          player.seekBy(seekStep);
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown, true);
  }, [lookup, player, seekStep]);

  return (
    <div
      ref={shellRef}
      tabIndex={-1}
      className="relative flex h-full min-h-full flex-col overflow-hidden bg-background"
      onMouseMove={revealHeader}
      onFocus={revealHeader}
    >
      <VideoSessionHeader
        videoId={videoId}
        title={title}
        activeMode="cinema"
        onMouseEnter={() => {
          headerHoveredRef.current = true;
          clearHeaderTimer();
          setShowHeader(true);
        }}
        onMouseLeave={() => {
          headerHoveredRef.current = false;
          scheduleHeaderHide();
        }}
        className={`absolute inset-x-0 top-0 transition-all duration-300 ${
          showHeader ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-2 opacity-0'
        }`}
        actions={<VideoTransportControls player={player} />}
        trailing={
          <>
            <ThemeSwitcher />
            <LocaleSwitcher />
            <LogoutButton />
          </>
        }
      />

      {feedback && (
        <div className="absolute inset-x-0 top-12 z-20 px-4">
          <div
            className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${
              feedback.tone === 'success'
                ? 'border-emerald-300/70 bg-emerald-50 text-emerald-700 dark:border-emerald-700/60 dark:bg-emerald-950/40 dark:text-emerald-200'
                : 'border-red-300/70 bg-red-50 text-red-700 dark:border-red-700/60 dark:bg-red-950/40 dark:text-red-200'
            }`}
          >
            {feedback.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        </div>
      )}

      <main className="flex min-h-0 flex-1 flex-col items-center overflow-hidden px-2 py-2 sm:px-3 lg:px-4">
        {liveSegments.length === 0 ? (
          <div className="flex min-h-full w-full max-w-3xl items-center">
            <SubtitleUploadPanel videoId={videoId} onUploaded={handleSubtitleUploaded} />
          </div>
        ) : (
          <div className="flex min-h-full w-full flex-col justify-center gap-2">
            <div
              className="relative mx-auto aspect-video w-full overflow-hidden rounded-xl bg-black shadow-lg ring-1 ring-white/10"
              style={{ maxWidth: 'min(99vw, calc((100vh - 3rem) * 16 / 9))' }}
            >
              <div ref={containerRef} className="h-full w-full" />

              <div
                className="absolute inset-0 z-10 cursor-pointer"
                role="presentation"
                onPointerDown={focusKeyboardSurface}
                onClick={player.togglePlay}
              />

              <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-4 sm:bottom-7 sm:px-8">
                {subtitleRows.length > 0 ? (
                  <div className="flex w-full flex-col items-center gap-2">
                    {lookup.isOpen && (
                      <PriorLookupHint
                        selectionText={lookup.selectionText}
                        activeLookup={lookup.activeLookup}
                        videoExtId={videoId}
                      />
                    )}
                    {lookup.isOpen && (
                      <LookupCard
                        selectionText={lookup.selectionText}
                        lookup={lookup.activeLookup}
                        status={lookup.status}
                        error={lookup.error}
                        modelId={lookup.modelId}
                        onModelChange={lookup.setModelId}
                        onQuery={() => void lookup.runLookup()}
                        onClose={lookup.dismiss}
                        onSave={lookup.saveEdit}
                        onDelete={lookup.deleteActive}
                        adjusting={lookup.adjusting}
                        correctedFrom={lookup.correction?.originalText ?? null}
                        onStartAdjust={lookup.startAdjust}
                        onCancelAdjust={lookup.cancelAdjust}
                        onSaveAdjust={lookup.saveAdjust}
                        onRequeryAdjust={lookup.requeryAdjust}
                        onUndoCorrection={lookup.undoCorrection}
                        onSeek={player.seekTo}
                      />
                    )}
                    <div className="pointer-events-auto max-w-[92%] space-y-1 text-center text-white">
                      {subtitleRows.map(({ segment, index }) => (
                        <CinemaSubtitleLine
                          key={`${segment.start_time}-${index}`}
                          text={segment.text}
                          segmentIndex={index}
                          isActive={index === activeSegmentIndex}
                          selectionKeys={lookup.selectionKeys}
                          activeKeys={lookup.activeKeys}
                          lookupByPosition={lookup.lookupByPosition}
                          onWordPointerDown={lookup.onWordPointerDown}
                          onWordPointerEnter={lookup.onWordPointerEnter}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="pointer-events-auto max-w-[92%] select-text rounded bg-black/55 px-3 py-1.5 text-center text-sm text-white/75 shadow-[0_2px_10px_rgba(0,0,0,0.65)] [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
                    {transcriptError || t('ccNoSubtitle')}
                  </p>
                )}
              </div>
            </div>

            <div
              className="mx-auto w-full"
              style={{ maxWidth: 'min(99vw, calc((100vh - 3rem) * 16 / 9))' }}
            >
              <VideoProgressLine player={player} onSeekCommit={focusKeyboardSurface} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
