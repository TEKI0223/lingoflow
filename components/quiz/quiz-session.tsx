'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { QuizQuestion } from '@/components/quiz/quiz-question';
import { fetchQuizItems } from '@/lib/api/quiz';
import { recordSenseEvent } from '@/lib/api/senses';
import { requeue } from '@/lib/quiz/blanks';
import type { QuizItem } from '@/types/quiz';

const BATCH = 5;
/** Load more when this few questions are left. */
const REFILL_AT = 2;

/**
 * A round of quiz questions. With `items`, just those (the daily pop-up); without, it keeps
 * loading the next ones (the quiz page). A question answered "forgot" comes back a few questions
 * later, once. Every answer is recorded as a familiarity event.
 */
export function QuizSession({ items, onClose }: { items?: QuizItem[]; onClose?: () => void }) {
  const t = useTranslations('quiz');
  const endless = !items;
  const [queue, setQueue] = useState<QuizItem[]>(items ?? []);
  const [loading, setLoading] = useState(endless);
  const [exhausted, setExhausted] = useState(!endless);
  const [done, setDone] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const askedRef = useRef(new Set((items ?? []).map((i) => i.senseId)));
  const repeatedRef = useRef(new Set<string>());
  const loadingRef = useRef(false);

  const loadMore = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const next = await fetchQuizItems(BATCH, [...askedRef.current]);
      next.forEach((i) => askedRef.current.add(i.senseId));
      if (next.length === 0) setExhausted(true);
      setQueue((prev) => [...prev, ...next]);
    } catch {
      setError(t('loadFailed'));
      setExhausted(true);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (endless && !exhausted && queue.length <= REFILL_AT) void loadMore();
  }, [endless, exhausted, loadMore, queue.length]);

  const current = queue[0];

  const answer = (remembered: boolean) => {
    if (!current) return;
    const { example } = current;
    recordSenseEvent(current.senseId, remembered ? 'remembered' : 'forgot', {
      videoId: example.videoExtId,
      positions: example.tokens,
    }).catch(() => setError(t('saveFailed')));
    const rest = queue.slice(1);
    const again = !remembered && !repeatedRef.current.has(current.senseId);
    if (again) repeatedRef.current.add(current.senseId);
    setQueue(again ? requeue(rest, current) : rest);
    setDone((n) => n + 1);
  };

  const skip = () => setQueue((q) => q.slice(1));

  return (
    <div className="flex flex-col gap-4">
      {current ? (
        <QuizQuestion
          key={`${current.senseId}-${done}`}
          item={current}
          onAnswer={answer}
          onSkip={skip}
        />
      ) : loading ? (
        <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          {t('loading')}
        </div>
      ) : (
        <div className="flex flex-col items-start gap-3 py-6">
          <p className="text-sm">{done > 0 ? t('finished', { count: done }) : t('nothingToAsk')}</p>
          <div className="flex gap-2">
            {!endless && (
              <Link
                href="/quiz"
                className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
              >
                {t('keepGoing')}
              </Link>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="h-9 rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
              >
                {t('backToVideo')}
              </button>
            )}
          </div>
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      {current && (
        <p className="text-[11px] text-muted-foreground">
          {endless ? t('doneCount', { count: done }) : t('leftCount', { count: queue.length })}
        </p>
      )}
    </div>
  );
}
