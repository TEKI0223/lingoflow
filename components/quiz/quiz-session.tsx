'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { QuizQuestion } from '@/components/quiz/quiz-question';
import { fetchQuizItems, sendQuizAnswer } from '@/lib/api/quiz';
import { requeue } from '@/lib/quiz/blanks';
import type { QuizItem } from '@/types/quiz';

const BATCH = 5;
/** Load more when this few questions are left. */
const REFILL_AT = 2;

type Entry = { item: QuizItem; repeat: boolean };

/**
 * A round of quiz questions. With `items`, just those (the daily pop-up); without, it keeps
 * loading the next ones (the quiz page). A question answered "forgot" comes back once, a few
 * questions later; that second go is practice and is not recorded (the first answer is).
 */
export function QuizSession({
  items,
  large = false,
  onClose,
  onAnswered,
}: {
  items?: QuizItem[];
  large?: boolean;
  onClose?: () => void;
  /** After an answer was saved. */
  onAnswered?: () => void;
}) {
  const t = useTranslations('quiz');
  const endless = !items;
  const [queue, setQueue] = useState<Entry[]>(
    (items ?? []).map((item) => ({ item, repeat: false })),
  );
  const [loading, setLoading] = useState(endless);
  const [exhausted, setExhausted] = useState(!endless);
  const [answered, setAnswered] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const askedRef = useRef(new Set((items ?? []).map((i) => i.senseId)));
  const loadingRef = useRef(false);

  const loadMore = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    try {
      const next = await fetchQuizItems(BATCH, [...askedRef.current]);
      next.forEach((i) => askedRef.current.add(i.senseId));
      if (next.length === 0) setExhausted(true);
      setQueue((prev) => [...prev, ...next.map((item) => ({ item, repeat: false }))]);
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
    const rest = queue.slice(1);
    if (!current.repeat) {
      sendQuizAnswer(current.item, remembered)
        .then(() => onAnswered?.())
        .catch(() => setError(t('saveFailed')));
    }
    const again = !remembered && !current.repeat;
    setQueue(again ? requeue(rest, { item: current.item, repeat: true }) : rest);
    setAnswered((n) => n + 1);
  };

  const skip = () => setQueue((q) => q.slice(1));

  return (
    <div className="flex flex-col gap-4">
      {current ? (
        <QuizQuestion
          key={`${current.item.senseId}-${answered}-${current.repeat}`}
          item={current.item}
          repeat={current.repeat}
          large={large}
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
          <p className="text-sm">{answered > 0 ? t('finished') : t('nothingToAsk')}</p>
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
    </div>
  );
}
