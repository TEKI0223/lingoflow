/** Rules for saving and showing where a video was left off. */

/** Positions this close to the start are not worth resuming from. */
export const MIN_RESUME_SECONDS = 3;
/** Positions this close to the end count as the end (start over next time). */
export const END_BUFFER_SECONDS = 5;

/** Where to resume from a saved position: 0 near the start or the end. */
export function resumePosition(position: number, duration: number): number {
  if (!Number.isFinite(position) || position < MIN_RESUME_SECONDS) return 0;
  if (duration > 0 && position >= duration - END_BUFFER_SECONDS) return 0;
  return Math.max(0, position);
}

/** How far into the video, 0–1, or null when it is not known. */
export function progressFraction(position: number | null, duration: number | null): number | null {
  if (!position || !duration || duration <= 0 || position <= 0) return null;
  return Math.min(1, position / duration);
}
