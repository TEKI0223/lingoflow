'use client';

import { useCallback, useEffect, useState } from 'react';
import { QuizHistory } from '@/components/quiz/quiz-history';
import { QuizSession } from '@/components/quiz/quiz-session';
import { QuizStats } from '@/components/quiz/quiz-stats';
import { fetchQuizOverview } from '@/lib/api/quiz';
import type { QuizOverview } from '@/types/quiz';

/** The quiz page: overall progress on top, the questions, and the answers so far beside them. */
export function QuizPageView() {
  const [overview, setOverview] = useState<QuizOverview | null>(null);

  const refresh = useCallback(() => {
    fetchQuizOverview()
      .then(setOverview)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <div className="flex flex-col gap-5">
      <QuizStats overview={overview} />
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <QuizSession large onAnswered={refresh} />
        </div>
        <QuizHistory history={overview?.history ?? []} />
      </div>
    </div>
  );
}
