'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useTranscriptSync } from '@/hooks/use-transcript-sync';
import { useVideoPlayer } from '@/hooks/use-video-player';
import { useSubtitleLookup } from '@/hooks/use-subtitle-lookup';
import { useLineLoop } from '@/hooks/use-line-loop';
import { useWatchShortcuts } from '@/hooks/use-watch-shortcuts';
import { useLineEdit } from '@/hooks/use-line-edit';
import { useWordEdit } from '@/hooks/use-word-edit';
import { useSubtitleFix } from '@/hooks/use-subtitle-fix';
import { useLookupRequery } from '@/hooks/use-lookup-requery';
import { usePlaybackProgress } from '@/hooks/use-playback-progress';
import { SubtitleUploadPanel } from '@/components/transcript/subtitle-upload-panel';
import { VideoProgressLine } from '@/components/video/video-progress-line';
import { useSeekStep, VideoTransportControls } from '@/components/video/video-transport-controls';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { LogoutButton } from '@/components/layout/logout-button';
import { ThemeSwitcher } from '@/components/layout/theme-switcher';
import { VideoSessionHeader } from './video-session-header';
import { SubtitleWordLine } from './subtitle-word-line';
import { LookupCompare } from './lookup-compare';
import { WatchSubtitleList } from './watch-subtitle-list';
import { FeedbackBanner, type Feedback } from './feedback-banner';
import { WatchLayoutToggle } from './watch-layout-toggle';
import { SubtitleLineEditor } from './subtitle-line-editor';
import { LookupCard } from './lookup-card';
import { PriorLookupHint } from '@/components/dictionary/prior-lookup-hint';
import { usePocketDictionary } from '@/components/dictionary/dictionary-provider';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/utils/format';
import { getCenteredSubtitleRows, getCurrentLineIndex } from '@/lib/study-room/subtitle-rows';
import { parseWatchLayout, type WatchLayout } from '@/lib/study-room/study-mode-routing';
import type { TranscriptSource } from '@/lib/pipeline/transcription-pipeline';
import type { WordLookup } from '@/types/lookup';
import type { TranscriptSegment } from '@/types/transcript';

interface WatchRoomProps {
  videoId: string;
  title?: string | null;
  videoUrl: string;
  segments: TranscriptSegment[];
  transcriptSource?: TranscriptSource;
  initialLookups?: WordLookup[];
  transcriptError?: string;
  /** Seconds to start playback at (?t=…, e.g. a jump from the pocket dictionary). */
  startTime?: number;
}

const HEADER_IDLE_MS = 1600;
const LAYOUT_STORAGE_KEY = 'lingo-watch-layout';

/**
 * Watch mode: the video with selectable subtitles and AI lookups. Two layouts — theater (big
 * video, lines overlaid) and list (video beside the whole transcript).
 */
export function WatchRoom({
  videoId,
  title,
  videoUrl,
  segments: initialSegments,
  transcriptSource,
  initialLookups = [],
  transcriptError,
  startTime,
}: WatchRoomProps) {
  const t = useTranslations('studyRoom');
  const tTranscript = useTranslations('transcript');
  const locale = useLocale();
  const shellRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const headerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const headerHoveredRef = useRef(false);
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>(initialSegments);
  const [source, setSource] = useState(transcriptSource);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [layout, setLayout] = useState<WatchLayout>('theater');
  const isList = layout === 'list';
  const layoutRef = useRef(layout);
  useEffect(() => {
    layoutRef.current = layout;
  }, [layout]);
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
  const lookup = useSubtitleLookup({
    videoId,
    segments: liveSegments,
    initialLookups,
    player,
    locale,
  });
  useEffect(() => {
    lookupOpenRef.current = lookup.isOpen;
  }, [lookup.isOpen]);

  const loop = useLineLoop(liveSegments, activeSegmentIndex, player);
  const playLine = useCallback(
    (time: number, isActive: boolean) => {
      if (isActive && player.playerState === 'playing') {
        player.pause();
        return;
      }
      player.seekTo(time);
      player.play();
    },
    [player],
  );

  useEffect(() => {
    // The saved layout lives in localStorage, which is only readable after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLayout(parseWatchLayout(localStorage.getItem(LAYOUT_STORAGE_KEY)));
  }, []);
  const changeLayout = useCallback((next: WatchLayout) => {
    setLayout(next);
    setShowHeader(true);
    localStorage.setItem(LAYOUT_STORAGE_KEY, next);
  }, []);

  // Snap back to the live subtitle window whenever playback resumes.
  const [lastPlayerState, setLastPlayerState] = useState(player.playerState);
  if (player.playerState !== lastPlayerState) {
    setLastPlayerState(player.playerState);
    if (player.playerState === 'playing') setRowOffset(0);
  }

  // While paused, ↑/↓ moved the overlay to this line: it is shown as the main line, outlined.
  const browsedIndex =
    rowOffset === 0
      ? null
      : getCurrentLineIndex(liveSegments, activeSegmentIndex, player.currentTime, rowOffset);
  const subtitleRows = useMemo(
    () => getCenteredSubtitleRows(liveSegments, activeSegmentIndex, player.currentTime, rowOffset),
    [activeSegmentIndex, liveSegments, player.currentTime, rowOffset],
  );

  const handleSubtitleUploaded = useCallback(
    (segments: TranscriptSegment[]) => {
      setLiveSegments(segments);
      setSource('subtitle-raw');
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
      // Only the theater layout hides the header over the video.
      if (layoutRef.current === 'list') return;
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

  const lineEdit = useLineEdit({
    videoId,
    segments: liveSegments,
    setSegments: setLiveSegments,
    player,
    lookup,
    onError: ({ conflict, message }) =>
      setFeedback({
        tone: 'error',
        text: conflict
          ? tTranscript('lineEditConflict')
          : tTranscript('lineEditFailed', { error: message }),
      }),
    onDone: focusKeyboardSurface,
  });
  const { editingIndex, start: startLineEdit } = lineEdit;
  const lineEditor =
    editingIndex !== null && liveSegments[editingIndex] ? (
      <SubtitleLineEditor
        key={editingIndex}
        segment={liveSegments[editingIndex]}
        variant={isList ? 'list' : 'overlay'}
        onSave={lineEdit.save}
        onCancel={lineEdit.cancel}
      />
    ) : null;

  useWatchShortcuts({
    lookup,
    player,
    seekStep,
    onToggleLoop: loop.toggle,
    // ↑/↓ only page the overlaid lines; the list layout scrolls on its own.
    onShiftRows: isList ? undefined : (delta) => setRowOffset((offset) => offset + delta),
    onEditLine: () =>
      startLineEdit(
        getCurrentLineIndex(
          liveSegments,
          activeSegmentIndex,
          player.currentTime,
          isList ? 0 : rowOffset,
        ),
      ),
  });

  const wordEdit = useWordEdit({ lookup, segments: liveSegments, lineEdit });
  const requery = useLookupRequery({ lookup, videoId, locale });
  const subtitleFix = useSubtitleFix({ lookup, requery, segments: liveSegments, lineEdit });

  const lookupPanel = lookup.isOpen && (
    <>
      <PriorLookupHint
        selectionText={lookup.selectionText}
        activeLookup={lookup.activeLookup}
        videoExtId={videoId}
      />
      {requery.preview && lookup.activeLookup ? (
        <LookupCompare
          original={lookup.activeLookup}
          next={requery.preview}
          subtitleFix={subtitleFix}
          onAcceptNew={requery.acceptNew}
          onKeepOriginal={requery.keepOriginal}
          onClose={lookup.dismiss}
        />
      ) : (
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
          requery={requery}
          onEditSubtitle={() => startLineEdit(lookup.selectedLine)}
          wordEdit={wordEdit}
          subtitleFix={subtitleFix}
          onSeek={player.seekTo}
        />
      )}
    </>
  );

  // Theater fits the video to the window; list leaves room for the header and the lookup card.
  const videoMaxWidth = isList
    ? 'calc((100vh - 9rem) * 16 / 9)'
    : 'min(99vw, calc((100vh - 3rem) * 16 / 9))';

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
        activeMode="watch"
        onMouseEnter={() => {
          headerHoveredRef.current = true;
          clearHeaderTimer();
          setShowHeader(true);
        }}
        onMouseLeave={() => {
          headerHoveredRef.current = false;
          scheduleHeaderHide();
        }}
        className={cn(
          'transition-all duration-300',
          isList ? 'relative shrink-0' : 'absolute inset-x-0 top-0',
          showHeader || isList
            ? 'translate-y-0 opacity-100'
            : 'pointer-events-none -translate-y-2 opacity-0',
        )}
        actions={
          <>
            <WatchLayoutToggle layout={layout} onChange={changeLayout} />
            <VideoTransportControls player={player} />
          </>
        }
        trailing={
          <>
            <ThemeSwitcher />
            <LocaleSwitcher />
            <LogoutButton />
          </>
        }
      />

      {feedback && (
        <FeedbackBanner feedback={feedback} className="absolute inset-x-0 top-12 z-40 px-4" />
      )}

      {liveSegments.length === 0 ? (
        <main className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
          <div className="w-full max-w-3xl">
            <SubtitleUploadPanel videoId={videoId} onUploaded={handleSubtitleUploaded} />
          </div>
        </main>
      ) : (
        // The player element must keep its place in the tree in both layouts, or switching
        // layout would remount it and lose the YouTube iframe.
        <main
          className={cn(
            'min-h-0 flex-1 overflow-hidden',
            isList
              ? 'grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-3 p-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(22rem,1fr)] lg:grid-rows-1'
              : 'flex flex-col items-center px-2 py-2 sm:px-3 lg:px-4',
          )}
        >
          <section
            className={cn(
              'flex min-h-0 w-full flex-col gap-2',
              isList ? 'overflow-hidden' : 'min-h-full justify-center',
            )}
          >
            <div
              className="relative mx-auto aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-black shadow-lg ring-1 ring-white/10"
              style={{ maxWidth: videoMaxWidth }}
            >
              <div ref={containerRef} className="h-full w-full" />

              <div
                className="absolute inset-0 z-10 cursor-pointer"
                role="presentation"
                onPointerDown={focusKeyboardSurface}
                onClick={player.togglePlay}
              />

              {!isList && (
                <div className="pointer-events-none absolute inset-x-0 bottom-5 z-20 flex justify-center px-4 sm:bottom-7 sm:px-8">
                  {subtitleRows.length > 0 ? (
                    <div className="flex w-full flex-col items-center gap-2">
                      {lookupPanel}
                      {browsedIndex !== null && liveSegments[browsedIndex] && (
                        <p className="rounded-full bg-black/70 px-3 py-0.5 text-[11px] text-white/80">
                          {t('browsingLine', {
                            time: formatTime(liveSegments[browsedIndex].start_time),
                          })}
                        </p>
                      )}
                      <div className="pointer-events-auto max-w-[92%] space-y-1 text-center text-white">
                        {subtitleRows.map(({ segment, index }) =>
                          index === editingIndex ? (
                            <div
                              key={`${segment.start_time}-${index}`}
                              className="flex justify-center"
                            >
                              {lineEditor}
                            </div>
                          ) : (
                            <SubtitleWordLine
                              key={`${segment.start_time}-${index}`}
                              text={segment.text}
                              originalText={segment.original_text}
                              segmentIndex={index}
                              isActive={index === (browsedIndex ?? activeSegmentIndex)}
                              marked={index === browsedIndex}
                              selectionKeys={lookup.selectionKeys}
                              activeKeys={lookup.activeKeys}
                              lookupByPosition={lookup.lookupByPosition}
                              onWordPointerDown={lookup.onWordPointerDown}
                              onWordPointerEnter={lookup.onWordPointerEnter}
                            />
                          ),
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="pointer-events-auto max-w-[92%] select-text rounded bg-black/55 px-3 py-1.5 text-center text-sm text-white/75 shadow-[0_2px_10px_rgba(0,0,0,0.65)] [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]">
                      {transcriptError || t('ccNoSubtitle')}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="mx-auto w-full shrink-0" style={{ maxWidth: videoMaxWidth }}>
              <VideoProgressLine player={player} onSeekCommit={focusKeyboardSurface} />
            </div>

            {isList && (
              <div className="flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto pb-2">
                {lookupPanel}
              </div>
            )}
          </section>

          {isList && (
            <aside className="min-h-0 overflow-hidden">
              <WatchSubtitleList
                segments={liveSegments}
                activeSegmentIndex={activeSegmentIndex}
                isPlaying={player.playerState === 'playing'}
                source={source}
                onPlayLine={playLine}
                loopIndex={loop.lockedIndex}
                onToggleLoop={loop.toggle}
                selectionKeys={lookup.selectionKeys}
                activeKeys={lookup.activeKeys}
                lookupByPosition={lookup.lookupByPosition}
                onWordPointerDown={lookup.onWordPointerDown}
                onWordPointerEnter={lookup.onWordPointerEnter}
                editingIndex={editingIndex}
                editor={lineEditor}
                onEditLine={startLineEdit}
              />
            </aside>
          )}
        </main>
      )}
    </div>
  );
}
