import { getTranslations } from 'next-intl/server';
import { NewTopicForm } from '@/components/writing/new-topic-form';

/** Writing: a new topic (the topics so far are in the sidebar). */
export default async function WritingPage() {
  const t = await getTranslations('writing');
  return (
    <div className="mx-auto w-full max-w-2xl px-6 py-10">
      <h1 className="mb-1 text-lg font-semibold">{t('title')}</h1>
      <p className="mb-5 text-sm text-muted-foreground">{t('pageHint')}</p>
      <NewTopicForm />
    </div>
  );
}
