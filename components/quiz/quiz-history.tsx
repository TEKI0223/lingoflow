'use client';

import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { format, isToday, isYesterday } from 'date-fns';
import { Check, X } from 'lucide-react';
import type { QuizAnswer } from '@/types/quiz';

function dayLabel(at: Date, t: ReturnType<typeof useTranslations>, locale: string): string {
  if (isToday(at)) return t('today');
  if (isYesterday(at)) return t('yesterday');
  return format(at, locale === 'en' ? 'MMM d' : 'M/d');
}

/** The quiz answers so far, newest first, by day; a row opens to show what was asked. */
export function QuizHistory({ history }: { history: QuizAnswer[] }) {
  const t = useTranslations('quiz');
  const locale = useLocale();
  const [open, setOpen] = useState<string | null>(null);

  const days: { label: string; answers: QuizAnswer[] }[] = [];
  for (const answer of history) {
    const label = dayLabel(new Date(answer.at), t, locale);
    const last = days.at(-1);
    if (last?.label === label) last.answers.push(answer);
    else days.push({ label, answers: [answer] });
  }

  return (
    <section className="flex min-h-0 flex-col rounded-xl border border-border bg-card">
      <h2 className="border-b border-border/60 px-4 py-3 text-sm font-semibold">
        {t('historyTitle')}
      </h2>
      {history.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">{t('historyEmpty')}</p>
      ) : (
        <div className="max-h-[70vh] overflow-y-auto py-1">
          {days.map((day) => (
            <div key={day.label}>
              <p className="px-4 pb-1 pt-3 text-[11px] font-medium text-muted-foreground">
                {day.label} · {t('dayCount', { count: day.answers.length })}
              </p>
              <ul>
                {day.answers.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => setOpen((id) => (id === a.id ? null : a.id))}
                      aria-expanded={open === a.id}
                      className="flex w-full items-center gap-2 px-4 py-1.5 text-left text-sm hover:bg-muted/60"
                    >
                      {a.remembered ? (
                        <Check
                          className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                          aria-label={t('remembered')}
                        />
                      ) : (
                        <X
                          className="h-3.5 w-3.5 shrink-0 text-amber-600"
                          aria-label={t('forgot')}
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate">{a.expression}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                        {format(new Date(a.at), 'HH:mm')}
                      </span>
                    </button>
                    {open === a.id && (
                      <div className="mx-4 mb-2 flex flex-col gap-1.5 rounded-md bg-muted/50 px-3 py-2 text-xs leading-5">
                        <p>{a.definition}</p>
                        {a.sentence && <p className="text-muted-foreground">{a.sentence}</p>}
                        {a.explanation && <p className="text-muted-foreground">{a.explanation}</p>}
                        {a.videoTitle && (
                          <p className="truncate text-[11px] text-muted-foreground/70">
                            {a.videoTitle}
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
