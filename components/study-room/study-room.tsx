'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Eye, EyeOff } from 'lucide-react';
import { useVideoPlayer } from '@/hooks/use-video-player';
import { usePlaybackProgress } from '@/hooks/use-playback-progress';
import { useTranscriptSync } from '@/hooks/use-transcript-sync';
import { VideoControls } from '@/components/video/video-controls';
import { SubtitleUploadPanel } from '@/components/transcript/subtitle-upload-panel';
import { FillPanel } from '@/components/fill/fill-panel';
import { EchoEditor } from '@/components/scribe/echo-editor';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { LogoutButton } from '@/components/layout/logout-button';
import { ThemeSwitcher } from '@/components/layout/theme-switcher';
import { Button } from '@/components/ui/button';
import { VideoSessionHeader } from './video-session-header';
import { FeedbackBanner, type Feedback } from './feedback-banner';
import type { StudyMode } from '@/lib/study-room/study-mode-routing';
import type { VideoMeta } from '@/lib/utils/video-meta';
import type { TranscriptSegment } from '@/types/transcript';

export interface StudyRoomProps {
  videoId: string;
  videoMeta: VideoMeta;
  videoUrl: string;
  segments: TranscriptSegment[];
  transcriptError?: string;
  defaultMode?: StudyMode;
}

function pushModeToUrl(mode: StudyMode) {
  const url = new URL(window.location.href);
  url.searchParams.set('mode', mode);
  window.history.replaceState({}, '', url.toString());
}

/** Dictation practice beside the video: Echo Scribe (free typing) or fill-in-the-blanks. */
export function StudyRoom({
  videoId,
  videoMeta,
  videoUrl,
  segments: initialSegments,
  transcriptError,
  defaultMode = 'scribe',
}: StudyRoomProps) {
  const t = useTranslations('studyRoom');
  const [mode, setMode] = useState<StudyMode>(defaultMode);
  const [showCC, setShowCC] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>(initialSegments);

  const containerRef = useRef<HTMLDivElement>(null);
  const player = useVideoPlayer({ containerRef, videoUrl });
  usePlaybackProgress({
    videoId,
    currentTime: player.currentTime,
    duration: player.duration,
    isReady: player.isReady,
    playerState: player.playerState,
    seekTo: player.seekTo,
  });
  const { activeSegment, activeSegmentIndex } = useTranscriptSync(liveSegments, player.currentTime);

  const handleModeChange = useCallback((next: StudyMode) => {
    setMode(next);
    pushModeToUrl(next);
  }, []);

  // Scribe: Enter outside the editor pauses and jumps into the editor.
  const { pause } = player;
  useEffect(() => {
    if (mode !== 'scribe') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isTyping =
        target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
      if (isTyping || e.repeat || e.key !== 'Enter') return;
      e.preventDefault();
      pause();
      document.querySelector<HTMLElement>('.ProseMirror')?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, pause]);

  const handleSubtitleUploaded = (segments: TranscriptSegment[]) => {
    setLiveSegments(segments);
    setFeedback({ tone: 'success', text: t('subtitleUploadSuccess') });
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <VideoSessionHeader
        videoId={videoId}
        title={videoMeta.title}
        activeMode={mode}
        onStudyModeChange={handleModeChange}
        trailing={
          <>
            <ThemeSwitcher />
            <LocaleSwitcher />
            <LogoutButton />
          </>
        }
      />

      {feedback && <FeedbackBanner feedback={feedback} className="shrink-0 px-4 pt-3" />}

      <main className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-2">
        {/* Left — video + controls (+ Scribe's hideable subtitle line) */}
        <section className="flex min-h-0 flex-col gap-3 overflow-hidden border-r border-border/50 p-4">
          {(videoMeta.title || videoMeta.channelName) && (
            <div className="shrink-0 px-1">
              {videoMeta.title && (
                <h1 className="line-clamp-1 text-sm font-semibold leading-tight">
                  {videoMeta.title}
                </h1>
              )}
              {videoMeta.channelName && (
                <p className="mt-0.5 text-xs text-muted-foreground">{videoMeta.channelName}</p>
              )}
            </div>
          )}

          <div className="aspect-video w-full shrink-0 overflow-hidden rounded-xl bg-black shadow-lg ring-1 ring-white/10">
            <div ref={containerRef} className="h-full w-full" />
          </div>

          <VideoControls player={player} />

          {mode === 'scribe' && (
            <>
              <div
                className={`flex min-h-[80px] flex-col items-center justify-center rounded-xl border border-dashed border-border p-4 text-center transition-all duration-300 ${
                  showCC ? 'bg-card opacity-100' : 'bg-muted/5 opacity-40'
                }`}
              >
                {!showCC ? (
                  <p className="text-xs text-muted-foreground">{t('ccHidden')}</p>
                ) : activeSegment ? (
                  <p className="animate-in fade-in text-base font-medium leading-relaxed">
                    {activeSegment.text}
                  </p>
                ) : (
                  <p className="text-xs italic text-muted-foreground">{t('ccNoSubtitle')}</p>
                )}
              </div>

              <div className="flex shrink-0 items-center justify-between">
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                      Enter
                    </kbd>
                    {t('shortcutPause')}
                  </span>
                  <span className="flex items-center gap-1">
                    <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
                      Shift+Enter
                    </kbd>
                    {t('shortcutResume')}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowCC((v) => !v)}
                  className="h-7 gap-1 px-2 text-xs"
                >
                  {showCC ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showCC ? t('hideCC') : t('showCC')}
                </Button>
              </div>
            </>
          )}
        </section>

        {/* Right — the exercise */}
        <section className="flex min-h-0 flex-col overflow-hidden p-4">
          {liveSegments.length === 0 ? (
            <SubtitleUploadPanel videoId={videoId} onUploaded={handleSubtitleUploaded} />
          ) : mode === 'scribe' ? (
            <EchoEditor
              className="min-h-0 flex-1"
              onCommit={player.play}
              currentTime={player.currentTime}
              draftKey={videoId}
            />
          ) : (
            <FillPanel
              segments={liveSegments}
              activeSegmentIndex={activeSegmentIndex}
              onSegmentClick={player.seekTo}
              errorMessage={transcriptError}
            />
          )}
        </section>
      </main>
    </div>
  );
}
