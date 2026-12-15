'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { QuizBlanks } from '@/components/quiz/quiz-blanks';
import { QuizClip } from '@/components/quiz/quiz-clip';
import type { QuizItem } from '@/types/quiz';

type Step = 'recall' | 'listen' | 'reveal';

/**
 * One question in three steps: recall the expression's meaning on its own; listen to the original
 * sentence and spell the expression; then uncover the English definition and the Chinese
 * explanation, and say whether it was remembered.
 */
export function QuizQuestion({
  item,
  onAnswer,
  onSkip,
}: {
  item: QuizItem;
  onAnswer: (remembered: boolean) => void;
  onSkip: () => void;
}) {
  const t = useTranslations('quiz');
  const [step, setStep] = useState<Step>('recall');
  const [shown, setShown] = useState(0); // 1: English definition, 2: and the Chinese explanation
  const { example } = item;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        <span className={step === 'recall' ? 'text-primary' : undefined}>① {t('stepRecall')}</span>
        <span>·</span>
        <span className={step === 'listen' ? 'text-primary' : undefined}>② {t('stepListen')}</span>
        <span>·</span>
        <span className={step === 'reveal' ? 'text-primary' : undefined}>③ {t('stepReveal')}</span>
        <button
          type="button"
          onClick={onSkip}
          className="ml-auto rounded px-2 py-0.5 normal-case tracking-normal hover:bg-muted hover:text-foreground"
        >
          {t('skipQuestion')}
        </button>
      </div>

      {step !== 'listen' && (
        <div>
          <p className="text-2xl font-semibold tracking-tight">{item.expression}</p>
          {item.partOfSpeech && (
            <p className="text-xs italic text-muted-foreground">{item.partOfSpeech}</p>
          )}
        </div>
      )}

      {step === 'recall' && (
        <div className="flex flex-col items-start gap-3">
          <p className="text-sm text-muted-foreground">{t('recallHint')}</p>
          <button
            type="button"
            autoFocus
            onClick={() => setStep('listen')}
            className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            {t('recalled')}
          </button>
        </div>
      )}

      {step === 'listen' && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t('listenHint')}</p>
          <QuizClip
            videoUrl={example.videoUrl}
            startTime={example.startTime}
            endTime={example.endTime}
          />
          <QuizBlanks
            sentence={example.sentence}
            tokens={example.tokens}
            onDone={() => setStep('reveal')}
          />
        </div>
      )}

      {step === 'reveal' && (
        <div className="flex flex-col gap-3">
          <p className="text-sm leading-6 text-muted-foreground">{example.sentence}</p>
          {shown >= 1 ? (
            <p className="rounded-md bg-muted/60 px-3 py-2 text-sm leading-6">{item.definition}</p>
          ) : (
            <button
              type="button"
              autoFocus
              onClick={() => setShown(1)}
              className="h-9 self-start rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
            >
              {t('showDefinition')}
            </button>
          )}
          {shown >= 2 ? (
            <p className="rounded-md bg-muted/60 px-3 py-2 text-sm leading-6">
              {example.explanation.trim() || (
                <span className="text-muted-foreground">{t('noExplanation')}</span>
              )}
            </p>
          ) : (
            shown === 1 && (
              <button
                type="button"
                autoFocus
                onClick={() => setShown(2)}
                className="h-9 self-start rounded-md border border-border px-4 text-sm font-medium hover:bg-muted"
              >
                {t('showExplanation')}
              </button>
            )
          )}
          {shown >= 1 && (
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => onAnswer(true)}
                className="h-9 rounded-md bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
              >
                {t('remembered')}
              </button>
              <button
                type="button"
                onClick={() => onAnswer(false)}
                className="h-9 rounded-md bg-amber-600 px-4 text-sm font-medium text-white hover:bg-amber-700"
              >
                {t('forgot')}
              </button>
            </div>
          )}
          <p className="truncate text-[11px] text-muted-foreground/70">{example.videoTitle}</p>
        </div>
      )}
    </div>
  );
}
