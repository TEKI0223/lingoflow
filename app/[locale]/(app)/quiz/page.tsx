import { getTranslations } from 'next-intl/server';
import { QuizSession } from '@/components/quiz/quiz-session';

/** The quiz page: one question after another, the least known first, for as long as you like. */
export default async function QuizPage() {
  const t = await getTranslations('quiz');
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6">
      <h1 className="mb-1 text-lg font-semibold">{t('title')}</h1>
      <p className="mb-6 text-sm text-muted-foreground">{t('pageHint')}</p>
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <QuizSession />
      </div>
    </div>
  );
}
