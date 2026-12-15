'use client';

import { useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { blankSentence, isRightSpelling } from '@/lib/quiz/blanks';
import type { SelectedToken } from '@/lib/utils/subtitle-tokens';

/** The example sentence with the expression blanked: type it, check, then go on. */
export function QuizBlanks({
  sentence,
  tokens,
  onDone,
}: {
  sentence: string;
  tokens: SelectedToken[];
  onDone: () => void;
}) {
  const t = useTranslations('quiz');
  const words = useMemo(() => blankSentence(sentence, tokens), [sentence, tokens]);
  const blanks = words.flatMap((w, i) => (w.blank ? [i] : []));
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState(false);
  const inputs = useRef(new Map<number, HTMLInputElement>());

  const allRight = blanks.every((i) => {
    const w = words[i];
    return w.blank && isRightSpelling(typed[i] ?? '', w.answer);
  });

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (checked) return onDone();
    const next = blanks[blanks.indexOf(index) + 1];
    if (next !== undefined && !(typed[next] ?? '').trim()) inputs.current.get(next)?.focus();
    else setChecked(true);
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-2 text-base leading-8">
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
                onChange={(e) => {
                  setTyped((prev) => ({ ...prev, [i]: e.target.value }));
                  setChecked(false);
                }}
                onKeyDown={(e) => onKeyDown(e, i)}
                aria-label={t('blank')}
                autoCapitalize="off"
                autoComplete="off"
                spellCheck={false}
                style={{ width: `${Math.max(4, w.answer.length + 3)}ch` }}
                className={`h-8 rounded-md border bg-background px-1.5 text-center font-mono text-sm outline-none focus:ring-2 focus:ring-primary/40 ${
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
      <div className="flex items-center gap-2">
        {!checked ? (
          <button
            type="button"
            onClick={() => setChecked(true)}
            className="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            {t('check')}
          </button>
        ) : (
          <>
            <span
              className={`text-xs font-medium ${allRight ? 'text-emerald-600' : 'text-red-600'}`}
            >
              {allRight ? t('spellingRight') : t('spellingWrong')}
            </span>
            <button
              type="button"
              onClick={onDone}
              className="h-8 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
            >
              {t('next')}
            </button>
          </>
        )}
        {!checked && (
          <button
            type="button"
            onClick={onDone}
            className="h-8 rounded-md px-3 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {t('skipSpelling')}
          </button>
        )}
      </div>
    </div>
  );
}
