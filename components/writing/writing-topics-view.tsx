'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { format } from 'date-fns';
import { Link } from '@/i18n/navigation';
import { fetchTopics } from '@/lib/api/writing';
import type { WritingTopicSummary } from '@/types/writing';
import { NewTopicForm } from './new-topic-form';

/** The writing page: a new topic, then the topics so far, the most recently changed first. */
export function WritingTopicsView() {
  const t = useTranslations('writing');
  const locale = useLocale();
  const [topics, setTopics] = useState<WritingTopicSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchTopics()
      .then(setTopics)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <NewTopicForm />
      {error && <p className="text-sm text-destructive">{t('error', { message: error })}</p>}
      {topics === null ? (
        !error && <p className="text-sm text-muted-foreground">{t('loading')}</p>
      ) : topics.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('listEmpty')}</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {topics.map((topic) => (
            <li key={topic.id}>
              <Link
                href={`/writing/${topic.id}`}
                className="flex h-full flex-col gap-1.5 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/20 hover:bg-muted/40"
              >
                <span className="font-semibold leading-snug">{topic.title}</span>
                <span className="line-clamp-2 text-sm text-muted-foreground">{topic.brief}</span>
                <span className="mt-auto pt-1 text-xs text-muted-foreground/80">
                  {t('versionCount', { count: topic.versions })} ·{' '}
                  {t('updated', {
                    date: format(new Date(topic.updatedAt), locale === 'en' ? 'MMM d' : 'M/d'),
                  })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
