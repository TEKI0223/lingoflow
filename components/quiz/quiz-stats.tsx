'use client';

import { useTranslations } from 'next-intl';
import type { QuizOverview } from '@/types/quiz';

/** Overall progress at the top of the quiz page: all answers so far, with today's beside them. */
export function QuizStats({ overview }: { overview: QuizOverview | null }) {
  const t = useTranslations('quiz');
  const o = overview;
  const tiles: { label: string; value: number | undefined; sub: string; dot?: string }[] = [
    {
      label: t('statAnswered'),
      value: o?.total.answered,
      sub: t('statToday', { count: o?.today.answered ?? 0 }),
    },
    {
      label: t('statRemembered'),
      value: o?.total.remembered,
      sub: t('statToday', { count: o?.today.remembered ?? 0 }),
      dot: 'bg-emerald-500',
    },
    {
      label: t('statForgot'),
      value: o?.total.forgot,
      sub: t('statToday', { count: o?.today.forgot ?? 0 }),
      dot: 'bg-amber-500',
    },
    { label: t('statRepeated'), value: o?.total.repeated, sub: t('statRepeatedHint') },
    {
      label: t('statDue'),
      value: o?.senses.due,
      sub: t('statSenses', { count: o?.senses.total ?? 0 }),
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {tiles.map((tile) => (
        <div key={tile.label} className="rounded-xl border border-border bg-card px-4 py-3">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {tile.dot && <span className={`h-2 w-2 rounded-full ${tile.dot}`} />}
            {tile.label}
          </p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{tile.value ?? '–'}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{tile.sub}</p>
        </div>
      ))}
    </div>
  );
}
