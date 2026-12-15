'use client';

import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { QuizSession } from '@/components/quiz/quiz-session';
import type { QuizItem } from '@/types/quiz';

/** The few questions shown on the first play of the day; can be skipped. */
export function DailyQuizDialog({ items, onClose }: { items: QuizItem[]; onClose: () => void }) {
  const t = useTranslations('quiz');
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-quiz-title"
      // Keys typed here are not the video's shortcuts.
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') onClose();
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="max-h-full w-full max-w-xl overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-lg">
        <div className="mb-4 flex items-center gap-2">
          <h2 id="daily-quiz-title" className="text-sm font-semibold">
            {t('dailyTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
            {t('skipAll')}
          </button>
        </div>
        <QuizSession items={items} onClose={onClose} />
      </div>
    </div>
  );
}
