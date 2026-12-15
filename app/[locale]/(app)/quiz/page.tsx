import { getTranslations } from 'next-intl/server';
import { QuizPageView } from '@/components/quiz/quiz-page-view';

/** The quiz page: one question after another, the least known first, for as long as you like. */
export default async function QuizPage() {
  const t = await getTranslations('quiz');
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <h1 className="mb-1 text-lg font-semibold">{t('title')}</h1>
      <p className="mb-5 text-sm text-muted-foreground">{t('pageHint')}</p>
      <QuizPageView />
    </div>
  );
}
