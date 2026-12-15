import { getTranslations } from 'next-intl/server';
import { WritingTopicsView } from '@/components/writing/writing-topics-view';

/** Writing topics: each is written again and again, one version after another. */
export default async function WritingPage() {
  const t = await getTranslations('writing');
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="mb-1 text-lg font-semibold">{t('title')}</h1>
      <p className="mb-5 text-sm text-muted-foreground">{t('pageHint')}</p>
      <WritingTopicsView />
    </div>
  );
}
