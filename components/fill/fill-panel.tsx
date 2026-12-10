'use client';

import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { ScrollText, MousePointerClick, Check } from 'lucide-react';
import { FillSegmentRow, type HintLevel } from './fill-segment-row';
import type { TranscriptSegment } from '@/types/transcript';

// ── Props ─────────────────────────────────────────────────────────────────────

interface FillPanelProps {
  segments: TranscriptSegment[];
  activeSegmentIndex: number;
  onSegmentClick: (time: number) => void;
  isLoading?: boolean;
  errorMessage?: string;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function FillPanel({
  segments,
  activeSegmentIndex,
  onSegmentClick,
  isLoading = false,
  errorMessage,
}: FillPanelProps) {
  const t = useTranslations('studyRoom');
  const tTranscript = useTranslations('transcript');

  const [hintLevel, setHintLevel] = useState<HintLevel>('width');
  // segIdx → (wordIdx → typed value)
  const [answers, setAnswers] = useState<Map<number, Map<number, string>>>(new Map());
  const [checkedSegments, setCheckedSegments] = useState<Set<number>>(new Set());
  const [isAutoScrollEnabled, setIsAutoScrollEnabled] = useState(true);

  const activeRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to active segment
  useEffect(() => {
    if (activeSegmentIndex < 0 || !isAutoScrollEnabled) return;
    activeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [activeSegmentIndex, isAutoScrollEnabled]);

  // ── Answer handlers ──────────────────────────────────────────────────────────

  const handleAnswerChange = (segIdx: number, wordIdx: number, value: string) => {
    setAnswers((prev) => {
      const next = new Map(prev);
      const seg = new Map(next.get(segIdx) ?? []);
      seg.set(wordIdx, value);
      next.set(segIdx, seg);
      return next;
    });
  };

  const handleCheck = (segIdx: number) => {
    setCheckedSegments((prev) => new Set(prev).add(segIdx));
  };

  const handleRetry = (segIdx: number) => {
    setCheckedSegments((prev) => {
      const next = new Set(prev);
      next.delete(segIdx);
      return next;
    });
    setAnswers((prev) => {
      const next = new Map(prev);
      next.delete(segIdx);
      return next;
    });
  };

  // ── Loading state ────────────────────────────────────────────────────────────
  if (isLoading) {
    return (
      <div className="flex h-full flex-col gap-2 rounded-xl border border-border bg-card p-4">
        <div className="flex items-center justify-between mb-2">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-5 w-16" />
        </div>
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-lg" />
        ))}
      </div>
    );
  }

  // ── Empty / error state ──────────────────────────────────────────────────────
  if (errorMessage || segments.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card p-8 text-center">
        <div className="rounded-full bg-muted p-5">
          <ScrollText className="h-10 w-10 text-muted-foreground/40" />
        </div>
        <div className="max-w-[200px]">
          <p className="font-semibold">
            {errorMessage ? tTranscript('fetchFailed') : tTranscript('noSubtitles')}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {errorMessage ?? tTranscript('noSubtitlesDesc')}
          </p>
        </div>
      </div>
    );
  }

  // ── Main panel ────────────────────────────────────────────────────────────────

  const HINT_OPTIONS: { value: HintLevel; label: string }[] = [
    { value: 'none', label: t('fillHintNone') },
    { value: 'width', label: t('fillHintWidth') },
    { value: 'reveal', label: t('fillHintReveal') },
  ];

  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      {/* Header */}
      <div className="flex flex-col border-b border-border bg-muted/30 p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-bold tracking-tight">{t('fillMode')}</span>

            {/* Hint level selector */}
            <div className="flex items-center gap-1 rounded-full border border-border bg-background/60 p-0.5">
              {HINT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setHintLevel(opt.value)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium transition-all ${
                    hintLevel === opt.value
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className={`h-8 w-8 transition-colors ${
                isAutoScrollEnabled
                  ? 'text-primary bg-primary/10 hover:bg-primary/20'
                  : 'text-muted-foreground'
              }`}
              onClick={() => setIsAutoScrollEnabled((v) => !v)}
              title={tTranscript('autoScroll')}
            >
              <MousePointerClick className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Scrollable segment list */}
      <div
        ref={containerRef}
        className="flex-1 overflow-y-auto px-2 py-2 scroll-smooth custom-scrollbar"
      >
        <div className="flex flex-col gap-0.5">
          {segments.map((segment, idx) => (
            <div
              key={`${segment.start_time}-${idx}`}
              ref={idx === activeSegmentIndex ? activeRef : null}
            >
              <FillSegmentRow
                segment={segment}
                isActive={idx === activeSegmentIndex}
                onSeek={onSegmentClick}
                hintLevel={hintLevel}
                answers={answers.get(idx) ?? new Map()}
                onAnswerChange={(wordIdx, value) => handleAnswerChange(idx, wordIdx, value)}
                isChecked={checkedSegments.has(idx)}
                onCheck={() => handleCheck(idx)}
                onRetry={() => handleRetry(idx)}
              />
            </div>
          ))}
        </div>
      </div>

      {/* "Follow progress" floating button */}
      {!isAutoScrollEnabled && activeSegmentIndex >= 0 && (
        <div className="absolute bottom-4 right-4 animate-in fade-in slide-in-from-bottom-2">
          <Button
            size="sm"
            onClick={() => {
              setIsAutoScrollEnabled(true);
              activeRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'center',
              });
            }}
            className="h-9 shadow-lg gap-2 rounded-full"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{tTranscript('followProgress')}</span>
          </Button>
        </div>
      )}
    </div>
  );
}
