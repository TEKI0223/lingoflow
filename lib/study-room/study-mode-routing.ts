/** What a video link opens: watch mode, or the fill-in exercise. */
export type VideoEntryMode = 'watch' | 'fill';
/** The two watch-mode layouts: big video with overlaid lines, or video beside the full transcript. */
export type WatchLayout = 'theater' | 'list';

export const VIDEO_ENTRY_MODES: VideoEntryMode[] = ['watch', 'fill'];

/**
 * `?mode=` of a video page, or a saved entry mode. `fill` and the removed `scribe` open the
 * fill-in exercise; anything else (old `cc` / `cinema` too) opens watch mode.
 */
export function parseVideoEntryMode(mode: string | undefined | null): VideoEntryMode {
  return mode === 'fill' || mode === 'scribe' ? 'fill' : 'watch';
}

export function parseWatchLayout(layout: string | undefined | null): WatchLayout {
  return layout === 'list' ? 'list' : 'theater';
}

/** Path of a video page (without the locale prefix). `startTime` only applies to watch mode. */
export function buildVideoModeHref(
  videoId: string,
  mode: VideoEntryMode,
  startTime?: number,
): string {
  const base = `/video/${encodeURIComponent(videoId)}`;
  if (mode !== 'watch') return `${base}?mode=${mode}`;
  return startTime === undefined ? base : `${base}?t=${Math.max(0, Math.floor(startTime))}`;
}
