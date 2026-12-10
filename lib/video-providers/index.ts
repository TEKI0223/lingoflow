import type { VideoSourceType, VideoProvider } from '@/types/video';
import { parseVideoUrl } from '@/lib/utils/url-parser';
import { YouTubeProvider } from './youtube-provider';

/** The player for a video source. Add a case here when adding a video source. */
export function createVideoProvider(source: VideoSourceType): VideoProvider {
  switch (source) {
    case 'youtube':
      return new YouTubeProvider();
  }
}

export function detectVideoSource(
  url: string,
): { source: VideoSourceType; videoId: string } | null {
  const parsed = parseVideoUrl(url);
  return parsed ? { source: parsed.source, videoId: parsed.videoId } : null;
}
