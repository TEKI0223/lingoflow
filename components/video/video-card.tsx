'use client';

import { Link } from '@/i18n/navigation';
import { useState } from 'react';
import { CheckCircle2, Clock, Clapperboard, Film, PenLine, Play, Trash2 } from 'lucide-react';
import { formatTime } from '@/lib/utils/format';
import { progressFraction } from '@/lib/utils/playback-progress';
import { formatDistanceToNow } from 'date-fns';
import { zhCN, ja, enUS, type Locale } from 'date-fns/locale';
import { useLocale, useTranslations } from 'next-intl';
import {
  buildVideoModeHref,
  VIDEO_ENTRY_MODES,
  type VideoEntryMode,
} from '@/lib/study-room/study-mode-routing';

export interface VideoCardData {
  id: string;
  video_ext_id: string;
  title: string | null;
  channel_name: string | null;
  thumbnail_url: string | null;
  duration: number | null;
  source_type: string;
  created_at: string;
  /** Where the current user left off (seconds), if they watched it. */
  position: number | null;
  /** The player's duration, for videos imported without one. */
  progress_duration: number | null;
  watched_at: string | null;
  /** The current user marked it finished (0/1). */
  finished: number;
}

const DATE_LOCALES: Record<string, Locale> = {
  zh: zhCN,
  ja: ja,
  en: enUS,
};

interface VideoCardProps {
  video: VideoCardData;
  entryMode?: VideoEntryMode;
  onDelete?: (video: VideoCardData) => void;
  isDeleting?: boolean;
  onToggleFinished?: (video: VideoCardData) => void;
}

const SOURCE_BADGE_STYLES: Record<string, string> = {
  youtube: 'bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-200',
};

/**
 * Reusable video card — links to /video/{video_ext_id}.
 * Displays thumbnail, title, duration badge, and compact metadata.
 */
const ENTRY_MODE_ICONS = {
  watch: Clapperboard,
  fill: PenLine,
};

export function VideoCard({
  video,
  entryMode = 'watch',
  onDelete,
  isDeleting = false,
  onToggleFinished,
}: VideoCardProps) {
  const locale = useLocale();
  const t = useTranslations('dashboard');
  const [imageFailed, setImageFailed] = useState(false);
  const thumbnail =
    !imageFailed && video.thumbnail_url
      ? video.thumbnail_url
      : !imageFailed && video.source_type === 'youtube'
        ? `https://img.youtube.com/vi/${video.video_ext_id}/hqdefault.jpg`
        : null;

  const relativeTime = formatDistanceToNow(new Date(video.watched_at ?? video.created_at), {
    addSuffix: true,
    locale: DATE_LOCALES[locale] ?? enUS,
  });
  const duration = video.duration ?? video.progress_duration;
  const progress = progressFraction(video.position, duration);
  const finished = video.finished === 1;

  const href = buildVideoModeHref(video.video_ext_id, entryMode);

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm transition-all duration-200 hover:shadow-md hover:border-primary/30 hover:-translate-y-0.5">
      {onDelete && (
        <button
          type="button"
          onClick={() => onDelete(video)}
          disabled={isDeleting}
          title={t('deleteVideo')}
          aria-label={t('deleteVideo')}
          className="absolute right-2 top-2 z-10 inline-flex size-8 items-center justify-center rounded-lg bg-background/90 text-muted-foreground opacity-0 shadow-sm ring-1 ring-border backdrop-blur transition-all hover:bg-destructive hover:text-destructive-foreground focus-visible:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 disabled:pointer-events-none disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}

      <Link href={href} className="flex flex-1 flex-col">
        {/* Thumbnail */}
        <div className="relative aspect-video w-full overflow-hidden bg-muted">
          {thumbnail ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={thumbnail}
              alt={video.title ?? 'Video thumbnail'}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              loading="lazy"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-muted text-muted-foreground">
              <Film className="h-10 w-10 opacity-40" />
            </div>
          )}

          {/* How far the user got */}
          {progress !== null && !finished && (
            <div
              className="absolute inset-x-0 bottom-0 h-1 bg-black/40"
              title={t('progressAt', { time: formatTime(video.position ?? 0) })}
            >
              <div className="h-full bg-red-500" style={{ width: `${progress * 100}%` }} />
            </div>
          )}

          {/* Play overlay */}
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 bg-black/30">
            <div className="rounded-full bg-white/90 p-3 shadow-lg">
              <Play className="h-5 w-5 fill-black text-black" />
            </div>
          </div>
        </div>

        {/* Info */}
        <div className="flex flex-1 flex-col gap-2 p-3">
          <p className="text-sm font-semibold leading-snug line-clamp-2 group-hover:text-primary transition-colors">
            {video.title ?? video.video_ext_id}
          </p>
          <div className="mt-auto flex flex-col gap-2">
            <div className="flex min-w-0 items-center gap-2 text-[10px] text-muted-foreground/60">
              <p suppressHydrationWarning className="min-w-0 truncate">
                {video.watched_at
                  ? t('watchedAgo', { time: relativeTime })
                  : t('addedAgo', { time: relativeTime })}
              </p>
              {duration != null && (
                <span className="flex shrink-0 items-center gap-1 font-mono">
                  <Clock className="h-2.5 w-2.5" />
                  {progress !== null && !finished
                    ? `${formatTime(video.position ?? 0)} / ${formatTime(duration)}`
                    : formatTime(duration)}
                </span>
              )}
            </div>

            <div className="flex min-w-0 items-center gap-1.5">
              {video.channel_name && (
                <span className="min-w-0 truncate rounded-full bg-muted px-2 py-1 text-[10px] font-medium text-muted-foreground">
                  {video.channel_name}
                </span>
              )}
              <span
                className={`shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-[10px] font-medium ${
                  SOURCE_BADGE_STYLES[video.source_type] ?? 'bg-muted text-muted-foreground'
                }`}
              >
                {t(`source.${video.source_type}`)}
              </span>
            </div>
          </div>
        </div>
      </Link>
      <div className="flex items-center justify-between gap-2 border-t border-border/60 px-3 py-2">
        <div className="flex items-center rounded-full border border-border bg-muted/30 p-0.5">
          {VIDEO_ENTRY_MODES.map((mode) => {
            const Icon = ENTRY_MODE_ICONS[mode];
            return (
              <Link
                key={mode}
                href={buildVideoModeHref(video.video_ext_id, mode)}
                title={t(`entryMode.${mode}`)}
                aria-label={t(`entryMode.${mode}`)}
                className="flex h-6 w-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
              >
                <Icon className="h-3.5 w-3.5" />
              </Link>
            );
          })}
        </div>
        {onToggleFinished && (
          <button
            type="button"
            onClick={() => onToggleFinished(video)}
            title={finished ? t('unmarkFinishedHint') : t('markFinishedHint')}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition-colors ${
              finished
                ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {finished ? t('finished') : t('markFinished')}
          </button>
        )}
      </div>
    </article>
  );
}
