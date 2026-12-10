import 'server-only';

import { getCurrentUserId } from '@/lib/auth/current-user';
import { newId, queryAll, queryOne, run } from '@/lib/db/client';
import type { VideoSourceType } from '@/types/video';

export interface VideoInsertData {
  url: string;
  source_type: VideoSourceType;
  video_ext_id: string;
  title: string | null;
  channel_name: string | null;
  thumbnail_url: string | null;
  duration?: number | null;
  language?: string;
}

export interface VideoRow {
  id: string;
  user_id: string | null;
  url: string;
  source_type: VideoSourceType;
  video_ext_id: string;
  title: string | null;
  channel_name: string | null;
  thumbnail_url: string | null;
  duration: number | null;
  language: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * Check if a video with the given external ID exists in the database.
 */
export async function getVideoByExtId(videoExtId: string): Promise<VideoRow | null> {
  try {
    return await queryOne<VideoRow>('SELECT * FROM videos WHERE video_ext_id = ? LIMIT 1', [
      videoExtId,
    ]);
  } catch (err) {
    console.error('[DB: Videos] Failed to read video:', err);
    return null;
  }
}

/**
 * Fetch a page of recently imported videos for the dashboard.
 */
export async function getRecentVideos(limit: number = 24, offset: number = 0) {
  try {
    return await queryAll<
      Pick<
        VideoRow,
        | 'id'
        | 'video_ext_id'
        | 'title'
        | 'channel_name'
        | 'thumbnail_url'
        | 'duration'
        | 'source_type'
        | 'created_at'
      >
    >(
      `SELECT id, video_ext_id, title, channel_name, thumbnail_url, duration, source_type, created_at
       FROM videos ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [limit, offset],
    );
  } catch (err) {
    console.error('[DB: Videos] Failed to list videos:', err);
    return [];
  }
}

/**
 * Insert a new video record into the database. Returns the new row's id.
 */
export async function insertVideo(videoData: VideoInsertData): Promise<{ id: string }> {
  const id = newId();
  await run(
    `INSERT INTO videos (id, user_id, url, source_type, video_ext_id, title, channel_name, thumbnail_url, duration, language)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      await getCurrentUserId(),
      videoData.url,
      videoData.source_type,
      videoData.video_ext_id,
      videoData.title,
      videoData.channel_name,
      videoData.thumbnail_url,
      videoData.duration ?? null,
      videoData.language || 'en',
    ],
  );
  return { id };
}

/**
 * Delete a video by its internal DB id.
 * Related transcripts, annotations, lookups and dictations go with it (foreign-key cascades).
 */
export async function deleteVideoById(videoId: string) {
  await run('DELETE FROM videos WHERE id = ?', [videoId]);
}
