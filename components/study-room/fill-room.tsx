'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useVideoPlayer } from '@/hooks/use-video-player';
import { usePlaybackProgress } from '@/hooks/use-playback-progress';
import { useTranscriptSync } from '@/hooks/use-transcript-sync';
import { VideoControls } from '@/components/video/video-controls';
import { SubtitleUploadPanel } from '@/components/transcript/subtitle-upload-panel';
import { FillPanel } from '@/components/fill/fill-panel';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { LogoutButton } from '@/components/layout/logout-button';
import { ThemeSwitcher } from '@/components/layout/theme-switcher';
import { VideoSessionHeader } from './video-session-header';
import { FeedbackBanner, type Feedback } from './feedback-banner';
import type { VideoMeta } from '@/lib/utils/video-meta';
import type { TranscriptSegment } from '@/types/transcript';

export interface FillRoomProps {
  videoId: string;
  /** Where the user left off last time. */
  initialPosition: number;
  videoMeta: VideoMeta;
  videoUrl: string;
  segments: TranscriptSegment[];
  transcriptError?: string;
}

/** Fill-in-the-blanks beside the video: each subtitle line becomes a row of word inputs. */
export function FillRoom({
  videoId,
  initialPosition,
  videoMeta,
  videoUrl,
  segments: initialSegments,
  transcriptError,
}: FillRoomProps) {
  const t = useTranslations('studyRoom');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>(initialSegments);

  const containerRef = useRef<HTMLDivElement>(null);
  const player = useVideoPlayer({ containerRef, videoUrl });
  usePlaybackProgress({
    videoId,
    initialPosition,
    currentTime: player.currentTime,
    duration: player.duration,
    isReady: player.isReady,
    playerState: player.playerState,
    seekTo: player.seekTo,
  });
  const { activeSegmentIndex } = useTranscriptSync(liveSegments, player.currentTime);

  const handleSubtitleUploaded = (segments: TranscriptSegment[]) => {
    setLiveSegments(segments);
    setFeedback({ tone: 'success', text: t('subtitleUploadSuccess') });
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      <VideoSessionHeader
        videoId={videoId}
        title={videoMeta.title}
        activeMode="fill"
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
        {/* Left — video + controls */}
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
        </section>

        {/* Right — the exercise */}
        <section className="flex min-h-0 flex-col overflow-hidden p-4">
          {liveSegments.length === 0 ? (
            <SubtitleUploadPanel videoId={videoId} onUploaded={handleSubtitleUploaded} />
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
