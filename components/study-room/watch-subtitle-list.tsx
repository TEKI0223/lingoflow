'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Lock, MousePointerClick, Pause, Pencil, Play, Unlock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { formatTime } from '@/lib/utils/format';
import { SubtitleWordLine } from './subtitle-word-line';
import type { TokenPosition } from '@/lib/utils/subtitle-tokens';
import type { WordPointerModifiers } from '@/hooks/use-subtitle-lookup';
import type { TranscriptSource } from '@/lib/pipeline/transcription-pipeline';
import type { WordLookup } from '@/types/lookup';
import type { TranscriptSegment } from '@/types/transcript';

interface WatchSubtitleListProps {
  segments: TranscriptSegment[];
  activeSegmentIndex: number;
  isPlaying: boolean;
  source?: TranscriptSource;
  /** Seek to the line and play; pauses instead when it is the line playing now. */
  onPlayLine: (time: number, isActive: boolean) => void;
  loopIndex: number | null;
  onToggleLoop: () => void;
  selectionKeys: Set<string>;
  activeKeys: Set<string>;
  lookupByPosition: Map<string, WordLookup>;
  onWordPointerDown: (pos: TokenPosition, mods: WordPointerModifiers) => void;
  onWordPointerEnter: (pos: TokenPosition) => void;
  /** The line being edited, shown as `editor` in place of its words. */
  editingIndex: number | null;
  editor: ReactNode;
  onEditLine: (index: number) => void;
}

/** Watch mode's list layout: the whole transcript, following playback, with selectable words. */
export function WatchSubtitleList({
  segments,
  activeSegmentIndex,
  isPlaying,
  source,
  onPlayLine,
  loopIndex,
  onToggleLoop,
  selectionKeys,
  activeKeys,
  lookupByPosition,
  onWordPointerDown,
  onWordPointerEnter,
  editingIndex,
  editor,
  onEditLine,
}: WatchSubtitleListProps) {
  const t = useTranslations('transcript');
  const [follow, setFollow] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const activeRowRef = useRef<HTMLDivElement>(null);

  // Keep the playing line in the middle of the list (only the list scrolls, never the page).
  // Far jumps (opening the list, seeking) land at once; line-to-line moves glide.
  useEffect(() => {
    const box = scrollRef.current;
    const row = activeRowRef.current;
    if (!follow || !box || !row) return;
    const top = row.offsetTop - box.clientHeight / 2 + row.clientHeight / 2;
    const far = Math.abs(top - box.scrollTop) > box.clientHeight;
    box.scrollTo({ top, behavior: far ? 'instant' : 'smooth' });
  }, [activeSegmentIndex, follow]);

  const sourceLabel: Partial<Record<TranscriptSource, string>> = {
    'subtitle-enhanced': t('sourceEnhanced'),
    'subtitle-aligned': t('sourceAligned'),
    'subtitle-raw': t('sourceRaw'),
    'audio-transcribed': t('sourceAudio'),
  };
  const isLooping = loopIndex !== null;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex shrink-0 items-center justify-between border-b border-border bg-muted/30 px-4 py-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold tracking-tight">{t('title')}</h3>
          {source && sourceLabel[source] && (
            <Badge
              variant={source === 'subtitle-enhanced' ? 'default' : 'secondary'}
              className="h-5 px-1.5 text-[10px] font-medium uppercase tracking-wider"
            >
              {sourceLabel[source]}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              'h-8 w-8',
              isLooping
                ? 'bg-amber-500/10 text-amber-600 hover:bg-amber-500/20 dark:text-amber-300'
                : 'text-muted-foreground hover:text-foreground',
            )}
            onClick={onToggleLoop}
            title={`${isLooping ? t('unlockLoop') : t('lockCurrentLine')} (L)`}
            aria-label={isLooping ? t('unlockLoop') : t('lockCurrentLine')}
            aria-pressed={isLooping}
          >
            {isLooping ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              'h-8 w-8',
              follow ? 'bg-primary/10 text-primary hover:bg-primary/20' : 'text-muted-foreground',
            )}
            onClick={() => setFollow((v) => !v)}
            title={t('autoScroll')}
            aria-pressed={follow}
          >
            <MousePointerClick className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="custom-scrollbar relative flex-1 overflow-y-auto px-2 py-2 pb-24"
      >
        {segments.map((segment, index) => {
          const isActive = index === activeSegmentIndex;
          const showPause = isActive && isPlaying;
          const isEditing = index === editingIndex;
          const original = segment.original_text;
          return (
            <div
              key={`${segment.start_time}-${index}`}
              ref={isActive ? activeRowRef : null}
              className={cn(
                'group flex items-start gap-2 rounded-lg border-l-2 px-2 py-1.5 transition-colors',
                isActive ? 'bg-primary/5' : 'border-transparent',
                isActive && (loopIndex === index ? 'border-amber-500' : 'border-primary'),
              )}
            >
              <button
                type="button"
                onClick={() => onPlayLine(segment.start_time, isActive)}
                aria-label={`${showPause ? 'Pause' : 'Play'} ${formatTime(segment.start_time)}`}
                className={cn(
                  'mt-0.5 flex shrink-0 items-center gap-1 rounded px-1 py-0.5 font-mono text-[11px] tabular-nums transition-colors',
                  isActive
                    ? 'text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {formatTime(segment.start_time)}
                {showPause ? (
                  <Pause className="h-3 w-3 fill-current" />
                ) : (
                  <Play className="h-3 w-3 fill-current" />
                )}
              </button>
              {isEditing ? (
                editor
              ) : (
                <>
                  <SubtitleWordLine
                    variant="list"
                    text={segment.text}
                    originalText={segment.original_text}
                    segmentIndex={index}
                    isActive={isActive}
                    selectionKeys={selectionKeys}
                    activeKeys={activeKeys}
                    lookupByPosition={lookupByPosition}
                    onWordPointerDown={onWordPointerDown}
                    onWordPointerEnter={onWordPointerEnter}
                  />
                  {/* Always shown on edited lines (hover: the original text); otherwise on hover. */}
                  <button
                    type="button"
                    onClick={() => onEditLine(index)}
                    title={original ? t('editedLine', { text: original }) : `${t('editLine')} (E)`}
                    aria-label={t('editLine')}
                    className={cn(
                      'ml-auto mt-1 shrink-0 rounded p-1 transition-opacity hover:bg-muted focus-visible:opacity-100',
                      original
                        ? 'text-amber-600 opacity-70 hover:opacity-100 dark:text-amber-300'
                        : 'text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100',
                    )}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
