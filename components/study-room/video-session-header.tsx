'use client';

import type { HTMLAttributes, ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Clapperboard, ChevronLeft, Headphones, PenLine } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import {
  buildVideoModeHref,
  VIDEO_ENTRY_MODES,
  type StudyMode,
  type VideoEntryMode,
} from '@/lib/study-room/study-mode-routing';
import { cn } from '@/lib/utils';

interface VideoSessionHeaderProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  videoId: string;
  title?: string | null;
  activeMode: VideoEntryMode;
  /** In the study room, switching between its own modes happens without a page load. */
  onStudyModeChange?: (mode: StudyMode) => void;
  actions?: ReactNode;
  trailing?: ReactNode;
}

const MODE_ICONS = {
  watch: Clapperboard,
  scribe: Headphones,
  fill: PenLine,
};

export function VideoSessionHeader({
  videoId,
  title,
  activeMode,
  onStudyModeChange,
  actions,
  trailing,
  className,
  ...headerProps
}: VideoSessionHeaderProps) {
  const t = useTranslations('studyRoom');
  const labels = {
    watch: t('watchMode'),
    scribe: t('echoScribeMode'),
    fill: t('fillMode'),
  };

  const renderMode = (mode: VideoEntryMode) => {
    const Icon = MODE_ICONS[mode];
    const content = (
      <>
        <Icon className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{labels[mode]}</span>
      </>
    );
    const itemClass = cn(
      'flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-all',
      activeMode === mode
        ? 'bg-primary text-primary-foreground shadow-sm'
        : 'text-muted-foreground hover:bg-background hover:text-foreground',
    );

    if (mode !== 'watch' && onStudyModeChange) {
      return (
        <button
          key={mode}
          type="button"
          onClick={() => onStudyModeChange(mode)}
          className={itemClass}
        >
          {content}
        </button>
      );
    }
    return (
      <Link key={mode} href={buildVideoModeHref(videoId, mode)} className={itemClass}>
        {content}
      </Link>
    );
  };

  return (
    <header
      {...headerProps}
      className={cn(
        'z-30 flex min-h-12 items-center gap-3 border-b border-border/70 bg-background/85 px-4 py-2 shadow-sm backdrop-blur-md',
        className,
      )}
    >
      <Link
        href="/dashboard"
        className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        {t('back')}
      </Link>

      <span className="hidden text-xs text-muted-foreground sm:inline" aria-hidden>
        ·
      </span>

      <span
        className="min-w-0 max-w-[160px] truncate font-mono text-xs text-muted-foreground sm:max-w-[240px] lg:max-w-md"
        title={title || videoId}
      >
        {title || videoId}
      </span>

      <div className="flex-1" />

      <nav className="flex shrink-0 items-center text-xs" aria-label={t('modeNavLabel')}>
        <div className="flex items-center rounded-full border border-border bg-muted/35 p-0.5">
          {VIDEO_ENTRY_MODES.map(renderMode)}
        </div>
      </nav>

      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      {trailing && <div className="flex shrink-0 items-center gap-1">{trailing}</div>}
    </header>
  );
}
