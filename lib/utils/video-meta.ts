import type { VideoSourceType } from '@/types/video';
import { fetchYouTubeMeta } from './youtube-meta';

export interface VideoMeta {
  title: string;
  channelName: string;
  thumbnailUrl: string;
  duration?: number;
}

/** Title, channel and thumbnail for a video. Add a branch here when adding a video source. */
export async function fetchVideoMeta(source: VideoSourceType, videoId: string): Promise<VideoMeta> {
  switch (source) {
    case 'youtube': {
      const meta = await fetchYouTubeMeta(videoId);
      return {
        title: meta.title,
        channelName: meta.channelName,
        thumbnailUrl: meta.thumbnailUrl,
        duration: meta.duration,
      };
    }
  }
}
