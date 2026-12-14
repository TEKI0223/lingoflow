'use server';

import { revalidatePath } from 'next/cache';
import { setFinished } from '@/lib/db/progress';
import { deleteVideoById } from '@/lib/db/videos';

/** Server Action: sets or clears the current user's "finished" mark on a video. */
export async function setVideoFinished(videoId: string, finished: boolean): Promise<void> {
  await setFinished(videoId, finished);
  revalidatePath('/[locale]/dashboard', 'page');
}

export interface DeleteVideoResult {
  ok: boolean;
  error?: string;
}

/**
 * Server Action: delete a dashboard video and its dependent records.
 */
export async function deleteVideo(videoId: string): Promise<DeleteVideoResult> {
  if (!videoId) {
    return {
      ok: false,
      error: 'Missing video id',
    };
  }

  try {
    await deleteVideoById(videoId);
    revalidatePath('/[locale]/dashboard', 'page');
    return { ok: true };
  } catch (error) {
    console.error('[Videos] Failed to delete video:', error);
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Failed to delete video',
    };
  }
}
