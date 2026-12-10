/** Modes inside the study room (left video, right exercise panel). */
export type StudyMode = 'scribe' | 'fill';
/** What a video link opens: watch mode, or one of the study-room modes. */
export type VideoEntryMode = 'watch' | StudyMode;
/** The two watch-mode layouts: big video with overlaid lines, or video beside the full transcript. */
export type WatchLayout = 'theater' | 'list';

export const VIDEO_ENTRY_MODES: VideoEntryMode[] = ['watch', 'scribe', 'fill'];

/** `?mode=` of a video page → a study-room mode, or null for watch mode (also old `cc` links). */
export function parseStudyMode(mode: string | undefined | null): StudyMode | null {
  return mode === 'scribe' || mode === 'fill' ? mode : null;
}

/** A saved or submitted entry mode. Old values (`cc`, `cinema`) and anything unknown open watch mode. */
export function parseVideoEntryMode(mode: string | undefined | null): VideoEntryMode {
  return parseStudyMode(mode) ?? 'watch';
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
