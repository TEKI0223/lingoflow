import 'server-only';

import { notFound, redirect } from 'next/navigation';
import { runTranscriptionPipeline } from '@/lib/pipeline/transcription-pipeline';
import { fetchVideoMeta, type VideoMeta } from '@/lib/utils/video-meta';
import { parseJson, queryOne } from '@/lib/db/client';
import type { TranscriptSource } from '@/lib/pipeline/transcription-pipeline';
import type { TranscriptSegment } from '@/types/transcript';
import type { VideoSourceType } from '@/types/video';

const YT_ID_RE = /^[a-zA-Z0-9_-]{11}$/;

interface DBVideo {
  id: string;
  url: string;
  source_type: VideoSourceType;
  title: string | null;
  channel_name: string | null;
  thumbnail_url: string | null;
  duration: number | null;
}

interface DBTranscript {
  id: string;
  segments: TranscriptSegment[];
  quality: TranscriptSource;
}

interface StudyVideoData {
  videoMeta: VideoMeta;
  videoUrl: string;
  segments: TranscriptSegment[];
  transcriptSource: TranscriptSource;
}

async function getVideoFromDB(videoExtId: string): Promise<{
  video: DBVideo | null;
  transcript: DBTranscript | null;
}> {
  try {
    const video = await queryOne<DBVideo>(
      `SELECT id, url, source_type, title, channel_name, thumbnail_url, duration
       FROM videos WHERE video_ext_id = ? LIMIT 1`,
      [videoExtId],
    );

    if (!video) {
      return { video: null, transcript: null };
    }

    const transcript = await queryOne<{ id: string; segments: string; quality: string }>(
      `SELECT id, segments, quality FROM transcripts
       WHERE video_id = ? AND language = 'en' AND status = 'completed'`,
      [video.id],
    );

    return {
      video,
      transcript: transcript
        ? {
            id: transcript.id,
            segments: parseJson<TranscriptSegment[]>(transcript.segments, []),
            quality: transcript.quality as TranscriptSource,
          }
        : null,
    };
  } catch (err) {
    console.error('[Study data] Failed to load video from DB:', err);
    return { video: null, transcript: null };
  }
}

function inferVideoSource(id: string): VideoSourceType | null {
  if (YT_ID_RE.test(id)) return 'youtube';
  return null;
}

export async function loadStudyVideoData(id: string, locale: string): Promise<StudyVideoData> {
  const inferredSource = inferVideoSource(id);

  if (!inferredSource) notFound();

  const { video: dbVideo, transcript: dbTranscript } = await getVideoFromDB(id);

  const sourceType = dbVideo?.source_type ?? inferredSource;

  if (dbVideo) {
    return {
      videoMeta: {
        title: dbVideo.title ?? '',
        channelName: dbVideo.channel_name ?? '',
        thumbnailUrl: dbVideo.thumbnail_url ?? '',
        duration: dbVideo.duration ?? undefined,
      },
      videoUrl: dbVideo.url,
      segments: dbTranscript?.segments ?? [],
      transcriptSource: dbTranscript?.quality ?? 'failed',
    };
  }

  const [videoMeta, result] = await Promise.all([
    fetchVideoMeta(sourceType, id),
    runTranscriptionPipeline(sourceType, id, 'en'),
  ]);

  if (result.source === 'failed' || result.segments.length === 0) {
    redirect(`/${locale}/dashboard?error=no-subtitles&video=${id}`);
  }

  return {
    videoMeta,
    videoUrl: `https://www.youtube.com/watch?v=${id}`,
    segments: result.segments,
    transcriptSource: result.source,
  };
}
