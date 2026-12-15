'use client';

import { useRef } from 'react';
import { useTranslations } from 'next-intl';
import { isRightSpelling, type QuizWord } from '@/lib/quiz/blanks';

/**
 * The example sentence with the expression blanked, to type in. Enter moves to the next empty
 * blank, or checks; once checked, Enter goes on. State is kept by the question.
 */
export function QuizBlanks({
  words,
  typed,
  checked,
  onType,
  onCheck,
  onNext,
}: {
  words: QuizWord[];
  typed: Record<number, string>;
  checked: boolean;
  onType: (index: number, value: string) => void;
  onCheck: () => void;
  onNext: () => void;
}) {
  const t = useTranslations('quiz');
  const blanks = words.flatMap((w, i) => (w.blank ? [i] : []));
  const inputs = useRef(new Map<number, HTMLInputElement>());

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (checked) return onNext();
    const next = blanks[blanks.indexOf(index) + 1];
    if (next !== undefined && !(typed[next] ?? '').trim()) inputs.current.get(next)?.focus();
    else onCheck();
  };

  return (
    <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-3 text-lg leading-9">
      {words.map((w, i) => {
        if (!w.blank) {
          const glued = i > 0 && words[i - 1].blank && /^[^\p{L}\p{N}]+$/u.test(w.text);
          return (
            <span key={i} className={glued ? '-ml-1.5' : undefined}>
              {w.text}
            </span>
          );
        }
        const right = isRightSpelling(typed[i] ?? '', w.answer);
        return (
          <span key={i} className="inline-flex flex-col items-center">
            <input
              ref={(el) => {
                if (el) inputs.current.set(i, el);
                else inputs.current.delete(i);
              }}
              autoFocus={i === blanks[0]}
              value={typed[i] ?? ''}
              onChange={(e) => onType(i, e.target.value)}
              onKeyDown={(e) => onKeyDown(e, i)}
              aria-label={t('blank')}
              autoCapitalize="off"
              autoComplete="off"
              spellCheck={false}
              style={{ width: `${Math.max(4, w.answer.length + 3)}ch` }}
              className={`h-9 rounded-md border bg-background px-1.5 text-center font-mono text-base outline-none focus:ring-2 focus:ring-primary/40 ${
                !checked
                  ? 'border-border'
                  : right
                    ? 'border-emerald-500 text-emerald-700 dark:text-emerald-300'
                    : 'border-red-500 text-red-700 dark:text-red-300'
              }`}
            />
            {checked && !right && (
              <span className="font-mono text-xs text-emerald-700 dark:text-emerald-300">
                {w.answer}
              </span>
            )}
          </span>
        );
      })}
    </p>
  );
}
