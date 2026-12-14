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

/** A video in the home page library, with where the current user is in it. */
export interface LibraryVideoRow extends Pick<
  VideoRow,
  | 'id'
  | 'video_ext_id'
  | 'title'
  | 'channel_name'
  | 'thumbnail_url'
  | 'duration'
  | 'source_type'
  | 'created_at'
> {
  position: number | null;
  /** The player's duration, for videos imported without one. */
  progress_duration: number | null;
  watched_at: string | null;
  finished: number;
}

/**
 * Every video, the one watched (or, if never watched, imported) most recently first, with the
 * current user's progress and "finished" mark. The library is small and local: no paging.
 */
export async function listLibraryVideos(): Promise<LibraryVideoRow[]> {
  const userId = await getCurrentUserId();
  try {
    return await queryAll<LibraryVideoRow>(
      `SELECT v.id, v.video_ext_id, v.title, v.channel_name, v.thumbnail_url, v.duration,
              v.source_type, v.created_at,
              p.last_position AS position, p.duration AS progress_duration, p.watched_at,
              COALESCE(p.completed, 0) AS finished
       FROM videos v
       LEFT JOIN user_progress p ON p.video_id = v.id AND p.user_id = ?
       ORDER BY COALESCE(p.watched_at, v.created_at) DESC`,
      [userId],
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
 * Related transcripts and lookups go with it (foreign-key cascades).
 */
export async function deleteVideoById(videoId: string) {
  await run('DELETE FROM videos WHERE id = ?', [videoId]);
}
