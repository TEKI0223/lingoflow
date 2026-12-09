'use server';

import { redirect } from 'next/navigation';
import { parseVideoUrl } from '@/lib/utils/url-parser';
import { fetchVideoMeta } from '@/lib/utils/video-meta';
import { runTranscriptionPipeline } from '@/lib/pipeline/transcription-pipeline';
import { getVideoByExtId, insertVideo } from '@/lib/db/videos';
import { upsertTranscript } from '@/lib/db/transcripts';
import { buildVideoModeHref, parseVideoEntryMode } from '@/lib/study-room/study-mode-routing';

export interface ImportVideoState {
  error?: string; // i18n key, e.g. "invalidUrl" — mapped to t() in the form
  field?: 'url';
}

/**
 * Server Action: import a video by URL.
 *
 * Flow:
 *  1. Validate URL → extract source + videoId
 *  2. Check videos table — already imported? → redirect immediately
 *  3. Fetch metadata (oEmbed) + run transcription pipeline in parallel
 *  4. No subtitles → return error (don't persist)
 *  5. Persist video + transcript → redirect to /video/{videoExtId}
 */
export async function importVideo(
  locale: string,
  _prevState: ImportVideoState,
  formData: FormData,
): Promise<ImportVideoState> {
  const url = formData.get('url')?.toString().trim() ?? '';
  const entryMode = parseVideoEntryMode(formData.get('mode')?.toString());

  // ── 1. Validate URL ────────────────────────────────────────────────────────
  const parsed = parseVideoUrl(url);
  if (!parsed) {
    return { error: 'invalidUrl', field: 'url' };
  }

  const { videoId, source } = parsed;

  // ── 2. Already imported? ───────────────────────────────────────────────────
  const existing = await getVideoByExtId(videoId);

  if (existing) {
    redirect(`/${locale}${buildVideoModeHref(videoId, entryMode)}`);
  }

  // ── 3. Fetch metadata + subtitles in parallel ──────────────────────────────
  const [meta, transcriptResult] = await Promise.all([
    fetchVideoMeta(source, videoId),
    runTranscriptionPipeline(source, videoId, 'en'),
  ]);

  // ── 4. No subtitles → keep YouTube behavior, but allow Bilibili manual upload ──
  if (transcriptResult.source === 'failed' || transcriptResult.segments.length === 0) {
    if (source !== 'bilibili') {
      return { error: 'noSubtitles', field: 'url' };
    }
  }

  // ── 5. Persist video ───────────────────────────────────────────────────────
  try {
    await insertVideo({
      url: parsed.url,
      source_type: source,
      video_ext_id: videoId,
      title: meta.title || null,
      channel_name: meta.channelName || null,
      thumbnail_url: meta.thumbnailUrl || null,
      duration: meta.duration ?? null,
      language: 'en',
    });
  } catch {
    return { error: 'saveFailed' };
  }

  // ── 5b. Persist transcript if available. Bilibili videos without CC can be
  // completed later via manual subtitle upload from the study page.
  if (transcriptResult.source !== 'failed' && transcriptResult.segments.length > 0) {
    await upsertTranscript(
      videoId,
      'en',
      transcriptResult.source,
      transcriptResult.segments,
      undefined,
      transcriptResult.words,
    );
  }

  // ── 6. Redirect to study page ─────────────────────────────────────────────
  redirect(`/${locale}${buildVideoModeHref(videoId, entryMode)}`);
}
