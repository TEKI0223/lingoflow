import 'server-only';

import type { TranscriptSegment } from '@/types/transcript';
import { getCurrentUserId } from '@/lib/auth/current-user';
import { newId, nowIso, parseJson, queryOne, run, toJson } from '@/lib/db/client';

export interface UserDictation {
  id: string;
  content_html: string | null;
  content_text: string | null;
  segments: TranscriptSegment[];
}

export interface SaveUserDictationInput {
  videoExtId: string;
  language?: string;
  contentHtml: string;
  segments: TranscriptSegment[];
}

export async function getUserDictationByVideoId(
  videoId: string,
  language = 'en',
): Promise<UserDictation | null> {
  const userId = await getCurrentUserId();
  if (!userId) return null;

  try {
    const row = await queryOne<{
      id: string;
      content_html: string | null;
      content_text: string | null;
      segments: string;
    }>(
      `SELECT id, content_html, content_text, segments FROM user_dictations
       WHERE user_id = ? AND video_id = ? AND language = ?`,
      [userId, videoId, language],
    );
    if (!row) return null;
    return { ...row, segments: parseJson<TranscriptSegment[]>(row.segments, []) };
  } catch (err) {
    console.error('[DB: Dictation] Failed to fetch user dictation:', err);
    return null;
  }
}

export async function saveUserDictation(input: SaveUserDictationInput): Promise<void> {
  const userId = await getCurrentUserId();
  if (!userId) {
    console.warn('[DB: Dictation] Skipping save because no user is selected.');
    return;
  }
  const language = input.language ?? 'en';

  try {
    const video = await queryOne<{ id: string; transcript_id: string | null }>(
      `SELECT v.id, (SELECT t.id FROM transcripts t WHERE t.video_id = v.id LIMIT 1) AS transcript_id
       FROM videos v WHERE v.video_ext_id = ? LIMIT 1`,
      [input.videoExtId],
    );
    if (!video) {
      console.error('[DB: Dictation] No video for dictation save:', input.videoExtId);
      return;
    }

    const contentText = input.segments
      .map((segment) => segment.text)
      .join('\n')
      .trim();

    await run(
      `INSERT INTO user_dictations
         (id, user_id, video_id, source_transcript_id, language, content_html, content_text, segments, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, video_id, language) DO UPDATE SET
         source_transcript_id = excluded.source_transcript_id,
         content_html = excluded.content_html,
         content_text = excluded.content_text,
         segments = excluded.segments,
         updated_at = excluded.updated_at`,
      [
        newId(),
        userId,
        video.id,
        video.transcript_id,
        language,
        input.contentHtml,
        contentText,
        toJson(input.segments),
        nowIso(),
      ],
    );
  } catch (err) {
    console.error('[DB: Dictation] Failed to save user dictation:', err);
  }
}
