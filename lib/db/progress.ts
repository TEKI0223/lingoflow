import 'server-only';

import { getCurrentUserId } from '@/lib/auth/current-user';
import { newId, nowIso, queryOne, run } from '@/lib/db/client';

/**
 * Where each user left off in each video (`user_progress`), and their "finished" mark. Saved
 * every few seconds while watching; the home page sorts by `watched_at`.
 */

async function videoIdFor(videoExtId: string): Promise<string | null> {
  const row = await queryOne<{ id: string }>(
    'SELECT id FROM videos WHERE video_ext_id = ? LIMIT 1',
    [videoExtId],
  );
  return row?.id ?? null;
}

/** The saved position in a video (by its external id) for the current user, 0 if none. */
export async function getResumePosition(videoExtId: string): Promise<number> {
  const userId = await getCurrentUserId();
  if (!userId) return 0;
  const row = await queryOne<{ last_position: number | null }>(
    `SELECT p.last_position FROM user_progress p JOIN videos v ON v.id = p.video_id
     WHERE p.user_id = ? AND v.video_ext_id = ?`,
    [userId, videoExtId],
  );
  return row?.last_position ?? 0;
}

/** Saves where the current user is in a video, and that they watched it now. */
export async function saveProgress(
  videoExtId: string,
  position: number,
  duration: number | null,
): Promise<void> {
  const userId = await getCurrentUserId();
  const videoId = userId ? await videoIdFor(videoExtId) : null;
  if (!userId || !videoId) return;
  const now = nowIso();
  await run(
    `INSERT INTO user_progress (id, user_id, video_id, last_position, duration, watched_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id, video_id) DO UPDATE SET
       last_position = excluded.last_position,
       duration = COALESCE(excluded.duration, user_progress.duration),
       watched_at = excluded.watched_at,
       updated_at = excluded.updated_at`,
    [newId(), userId, videoId, position, duration, now, now],
  );
}

/** Sets or clears the current user's "finished" mark on a video (by its id). */
export async function setFinished(videoId: string, finished: boolean): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('No user selected');
  await run(
    `INSERT INTO user_progress (id, user_id, video_id, completed, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (user_id, video_id) DO UPDATE SET
       completed = excluded.completed, updated_at = excluded.updated_at`,
    [newId(), userId, videoId, finished ? 1 : 0, nowIso()],
  );
}
