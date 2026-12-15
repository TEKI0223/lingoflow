'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { Link, useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { createTopic } from '@/lib/api/writing';
import { useWriting } from './writing-context';

/**
 * A new topic from an overview in the learner's own words. The AI gives it an English title, or
 * points to an existing topic that is the same one; the learner can still create it.
 */
export function NewTopicForm() {
  const t = useTranslations('writing');
  const router = useRouter();
  const { refresh } = useWriting();
  const [brief, setBrief] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ id: string; title: string } | null>(null);

  async function submit(notDuplicate: boolean) {
    if (!brief.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await createTopic(brief, notDuplicate);
      if (result.duplicate) {
        setDuplicate(result.duplicate);
        setBusy(false);
        return;
      }
      await refresh();
      router.push(`/writing/${result.topicId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-2 text-sm font-semibold">{t('newTitle')}</h2>
      <textarea
        value={brief}
        onChange={(e) => {
          setBrief(e.target.value);
          setDuplicate(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void submit(false);
        }}
        placeholder={t('briefPlaceholder')}
        rows={4}
        disabled={busy}
        className="w-full resize-y rounded-lg border border-input bg-background px-3 py-2 text-sm leading-6 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      {duplicate && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-500/10 px-3 py-2 text-sm">
          <span className="flex-1">{t('duplicateFound', { title: duplicate.title })}</span>
          <Link
            href={`/writing/${duplicate.id}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {t('goToExisting')}
          </Link>
          <Button variant="outline" size="sm" onClick={() => void submit(true)} disabled={busy}>
            {t('createAnyway')}
          </Button>
        </div>
      )}
      {error && <p className="mt-2 text-sm text-destructive">{t('error', { message: error })}</p>}
      <div className="mt-3 flex justify-end">
        <Button onClick={() => void submit(false)} disabled={!brief.trim() || busy}>
          {busy && <Loader2 className="animate-spin" />}
          {busy ? t('creating') : t('create')}
        </Button>
      </div>
    </section>
  );
}
