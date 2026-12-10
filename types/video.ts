/**
 * Where a video comes from. Only YouTube for now (Bilibili and local files
 * were removed on 2026-12-10). To add a source, extend this union and follow
 * the compiler: provider (lib/video-providers), URL parsing
 * (lib/utils/url-parser.ts), metadata (lib/utils/video-meta.ts), subtitles
 * (lib/services/subtitle-fetcher.ts), plus a migration widening the
 * videos.source_type CHECK if the new value is not already allowed.
 */
export type VideoSourceType = 'youtube';

export interface VideoSource {
  type: VideoSourceType;
  videoId: string;
  url: string;
}

export type PlayerState = 'unstarted' | 'playing' | 'paused' | 'buffering' | 'ended' | 'cued';

export type PlayerEvent = 'ready' | 'stateChange' | 'timeUpdate' | 'error' | 'playbackRateChange';

export type PlayerEventCallback = (data: unknown) => void;

export interface PlayerOptions {
  autoplay?: boolean;
  startTime?: number;
  playbackRate?: number;
  muted?: boolean;
}

export interface VideoProvider {
  initialize(container: HTMLDivElement, videoId: string, options?: PlayerOptions): Promise<void>;
  destroy(): void;
  play(): void;
  pause(): void;
  seekTo(timeSeconds: number): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): PlayerState;
  setPlaybackRate(rate: number): void;
  setVolume(volume: number): void;
  getVolume(): number;
  on(event: PlayerEvent, callback: PlayerEventCallback): void;
  off(event: PlayerEvent, callback: PlayerEventCallback): void;
}
