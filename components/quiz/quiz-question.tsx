'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { QuizBlanks } from '@/components/quiz/quiz-blanks';
import { QuizClip } from '@/components/quiz/quiz-clip';
import { blankSentence, isRightSpelling } from '@/lib/quiz/blanks';
import type { QuizItem } from '@/types/quiz';

/**
 * Stages of a question: recall the expression on its own; listen to the original sentence and
 * spell it; then uncover the English definition, then the Chinese explanation.
 */
const RECALL = 0;
const LISTEN = 1;
const REVEAL = 2;
const ENGLISH = 3;
const CHINESE = 4;

const primary =
  'inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90';
const secondary =
  'inline-flex h-9 items-center rounded-md border border-border px-4 text-sm font-medium hover:bg-muted';

/** One question. ←/→ go back or on a stage (not while typing in a filled blank). */
export function QuizQuestion({
  item,
  repeat = false,
  large = false,
  onAnswer,
  onSkip,
}: {
  item: QuizItem;
  /** Asked again in this round after "forgot". */
  repeat?: boolean;
  /** The quiz page's bigger layout. */
  large?: boolean;
  onAnswer: (remembered: boolean) => void;
  onSkip: () => void;
}) {
  const t = useTranslations('quiz');
  const { example } = item;
  const [stage, setStage] = useState(RECALL);
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const words = useMemo(
    () => blankSentence(example.sentence, example.tokens),
    [example.sentence, example.tokens],
  );
  const allRight = words.every((w, i) => !w.blank || isRightSpelling(typed[i] ?? '', w.answer));

  const forward = () => setStage((s) => Math.min(CHINESE, s + 1));
  const back = () => setStage((s) => Math.max(RECALL, s - 1));

  // Keep the keys working when the button that had focus goes away (the blank takes it once).
  useEffect(() => {
    if (stage !== LISTEN) rootRef.current?.focus({ preventScroll: true });
  }, [stage]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const target = e.target as HTMLElement;
    if (target instanceof HTMLInputElement && target.value) return;
    e.preventDefault();
    if (e.key === 'ArrowRight') forward();
    else back();
  };

  const steps = [
    [RECALL, t('stepRecall')],
    [LISTEN, t('stepListen')],
    [REVEAL, t('stepReveal')],
  ] as const;

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      className="flex flex-col gap-5 outline-none"
    >
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {steps.map(([at, label], i) => (
          <span key={at} className="flex items-center gap-2">
            {i > 0 && <span className="h-px w-4 bg-border" />}
            <span
              className={
                (at === REVEAL ? stage >= REVEAL : stage === at)
                  ? 'font-medium text-foreground'
                  : undefined
              }
            >
              {i + 1}. {label}
            </span>
          </span>
        ))}
        {repeat && (
          <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-300">
            {t('again')}
          </span>
        )}
        <button
          type="button"
          onClick={onSkip}
          className="ml-auto rounded px-2 py-0.5 hover:bg-muted hover:text-foreground"
        >
          {t('skipQuestion')}
        </button>
      </div>

      <div className={`flex flex-col gap-4 ${large ? 'min-h-72' : 'min-h-40'}`}>
        {stage !== LISTEN && (
          <div className={stage === RECALL ? 'py-6 text-center' : undefined}>
            <p
              className={`font-semibold tracking-tight ${
                stage === RECALL ? (large ? 'text-5xl' : 'text-4xl') : 'text-2xl'
              }`}
            >
              {item.expression}
            </p>
            {item.partOfSpeech && (
              <p className="mt-1 text-sm italic text-muted-foreground">{item.partOfSpeech}</p>
            )}
          </div>
        )}

        {/* Kept once shown, so going back keeps the player and what was typed. */}
        {stage >= LISTEN && (
          <div className={stage === LISTEN ? 'flex flex-col gap-4' : 'hidden'}>
            <p className="text-sm text-muted-foreground">{t('listenHint')}</p>
            <div className={`mx-auto w-full ${large ? 'max-w-xl' : 'max-w-md'}`}>
              <QuizClip
                videoUrl={example.videoUrl}
                startTime={example.startTime}
                endTime={example.endTime}
                active={stage === LISTEN}
              />
            </div>
            <QuizBlanks
              words={words}
              typed={typed}
              checked={checked}
              onType={(i, value) => {
                setTyped((prev) => ({ ...prev, [i]: value }));
                setChecked(false);
              }}
              onCheck={() => setChecked(true)}
              onNext={forward}
            />
          </div>
        )}

        {stage >= REVEAL && (
          <div className="flex flex-col gap-3">
            <p className="text-base leading-7 text-muted-foreground">
              {words.map((w, i) => (
                <span key={i}>
                  {i > 0 && !(words[i - 1].blank && /^[^\p{L}\p{N}]+$/u.test(w.text)) && ' '}
                  {w.blank ? (
                    <strong className="font-semibold text-foreground">{w.text}</strong>
                  ) : (
                    w.text
                  )}
                </span>
              ))}
            </p>
            {stage >= ENGLISH && (
              <p className="rounded-md bg-muted/60 px-3 py-2 text-base leading-7">
                {item.definition}
              </p>
            )}
            {stage >= CHINESE && (
              <p className="rounded-md bg-muted/60 px-3 py-2 text-sm leading-6">
                {example.explanation.trim() || (
                  <span className="text-muted-foreground">{t('noExplanation')}</span>
                )}
              </p>
            )}
            <p className="truncate text-[11px] text-muted-foreground/70">{example.videoTitle}</p>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 border-t border-border/60 pt-4">
        <span className="hidden items-center gap-1 text-[11px] text-muted-foreground sm:flex">
          <ArrowLeft className="h-3 w-3" />
          <ArrowRight className="h-3 w-3" />
          {t('arrowsHint')}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {stage === RECALL && (
            <button type="button" autoFocus onClick={forward} className={primary}>
              {t('recalled')}
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          {stage === LISTEN &&
            (checked ? (
              <>
                <span
                  className={`text-xs font-medium ${allRight ? 'text-emerald-600' : 'text-red-600'}`}
                >
                  {allRight ? t('spellingRight') : t('spellingWrong')}
                </span>
                <button type="button" onClick={forward} className={primary}>
                  {t('next')}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            ) : (
              <>
                <button type="button" onClick={forward} className={secondary}>
                  {t('skipSpelling')}
                </button>
                <button type="button" onClick={() => setChecked(true)} className={primary}>
                  {t('check')}
                </button>
              </>
            ))}
          {stage === REVEAL && (
            <button type="button" onClick={forward} className={primary}>
              {t('showDefinition')}
            </button>
          )}
          {stage === ENGLISH && (
            <button type="button" onClick={forward} className={secondary}>
              {t('showExplanation')}
            </button>
          )}
          {stage >= ENGLISH && (
            <>
              <button
                type="button"
                onClick={() => onAnswer(false)}
                className="h-9 rounded-md bg-amber-600 px-4 text-sm font-medium text-white hover:bg-amber-700"
              >
                {t('forgot')}
              </button>
              <button
                type="button"
                onClick={() => onAnswer(true)}
                className="h-9 rounded-md bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
              >
                {t('remembered')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
